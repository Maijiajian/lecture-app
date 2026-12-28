// 应用更新：多源读取最新版本清单（GitHub Pages / Releases API / raw / jsDelivr），
// APK 内直接下载并拉起系统安装界面，下载失败会自动切换备用下载源
import {
  APP_VERSION,
  APP_VERSION_CODE,
  UPDATE_REPO,
  UPDATE_BRANCH,
  UPDATE_PAGES_BASE,
  APP_LABEL,
  apkMirrorUrls,
} from './app-version.js';
import { esc, toast, confirmDialog, openModal } from './utils.js';
import { icon } from './icons.js';

const AUTO_CHECK_KEY = 'study-cockpit-update-check';
const AUTO_UPDATE_KEY = 'study-cockpit-auto-update';
const AUTO_CHECK_INTERVAL = 30 * 60 * 1000;
const SOURCE_TIMEOUT = 9000;
const SOURCE_GRACE = 1800;

export function nativeBridge() {
  return typeof window !== 'undefined' && window.AndroidApp ? window.AndroidApp : null;
}

export function isNativeApp() {
  const bridge = nativeBridge();
  return !!(bridge && typeof bridge.getVersionName === 'function');
}

export function currentVersion() {
  const bridge = nativeBridge();
  if (bridge && typeof bridge.getVersionName === 'function') {
    const v = String(bridge.getVersionName() || '').trim();
    if (v) return v;
  }
  return APP_VERSION;
}

export function compareVersions(a, b) {
  const parse = (v) =>
    String(v || '')
      .replace(/^v/i, '')
      .split(/[.\-+]/)
      .map((x) => Number.parseInt(x, 10))
      .map((n) => (Number.isFinite(n) ? n : 0));
  const x = parse(a);
  const y = parse(b);
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

function uniqueUrls(list) {
  const out = [];
  for (const raw of list) {
    const url = String(raw || '').trim();
    if (url && !out.includes(url)) out.push(url);
  }
  return out;
}

// 仓库里保存的「最新版 APK」副本（version.json 里的版本就是它对应的版本）
function mirrorApkUrls(version) {
  if (version && compareVersions(version, APP_VERSION) < 0) return [];
  return apkMirrorUrls();
}

export function parseRelease(data) {
  if (!data || typeof data !== 'object') return null;
  const version = String(data.tag_name || data.name || '').replace(/^v/i, '').trim();
  if (!version) return null;
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const apk = assets.find((a) => a && /\.apk$/i.test(String(a.name || '')));
  const apkUrls = uniqueUrls([apk ? apk.browser_download_url : '', ...mirrorApkUrls(version)]);
  return {
    version,
    notes: String(data.body || '').trim(),
    htmlUrl: String(data.html_url || `https://github.com/${UPDATE_REPO}/releases/tag/v${version}`),
    publishedAt: String(data.published_at || ''),
    apkName: apk ? String(apk.name || '') : `study-cockpit-v${version}.apk`,
    apkSize: apk ? Number(apk.size) || 0 : 0,
    apkUrl: apkUrls[0] || '',
    apkUrls,
  };
}

// version.json（仓库内清单）或 GitHub Releases API 返回的 JSON 都能解析
export function parseManifest(data) {
  if (!data || typeof data !== 'object') return null;
  if (data.tag_name || Array.isArray(data.assets)) return parseRelease(data);
  const version = String(data.version || '').replace(/^v/i, '').trim();
  if (!version) return null;
  const urls = uniqueUrls([...(Array.isArray(data.apkUrls) ? data.apkUrls : []), data.apkUrl]);
  const apkUrls = uniqueUrls([...urls, ...mirrorApkUrls(version)]);
  return {
    version,
    notes: String(data.notes || data.body || '').trim(),
    htmlUrl: String(data.htmlUrl || `https://github.com/${UPDATE_REPO}/releases/tag/v${version}`),
    publishedAt: String(data.publishedAt || data.published_at || ''),
    apkName: String(data.apkName || `study-cockpit-v${version}.apk`),
    apkSize: Number(data.apkSize) || 0,
    apkUrl: apkUrls[0] || '',
    apkUrls,
  };
}

// 更新源：只要有一个能连通就能拿到最新版本号
export function manifestSources(ts = Date.now()) {
  return [
    {
      id: 'pages',
      label: 'GitHub Pages 清单',
      url: `${UPDATE_PAGES_BASE}/version.json?t=${ts}`,
    },
    {
      id: 'api',
      label: 'GitHub Releases API',
      url: `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`,
      headers: { Accept: 'application/vnd.github+json' },
    },
    {
      id: 'raw',
      label: 'raw.githubusercontent.com',
      url: `https://raw.githubusercontent.com/${UPDATE_REPO}/${UPDATE_BRANCH}/version.json?t=${ts}`,
    },
    {
      id: 'jsdelivr',
      label: 'jsDelivr 镜像',
      url: `https://cdn.jsdelivr.net/gh/${UPDATE_REPO}@${UPDATE_BRANCH}/version.json?t=${ts}`,
    },
  ];
}

async function fetchJson(url, headers, timeout) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeout) : null;
  try {
    const res = await fetch(url, {
      headers: headers || undefined,
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// 同时查询多个更新源，取其中版本号最高的结果（镜像可能滞后，所以不只看第一个成功的）
export async function fetchLatestRelease(options = {}) {
  const timeout = Number(options.timeout) || SOURCE_TIMEOUT;
  const grace = Number(options.grace) || SOURCE_GRACE;
  const sources = manifestSources(options.ts);
  const collected = [];
  const errors = [];
  let gateResolve;
  const gate = new Promise((resolve) => {
    gateResolve = resolve;
  });
  let firstResolved = false;

  const settle = () => {
    if (collected.length + errors.length >= sources.length) gateResolve();
  };

  sources.forEach((source) => {
    fetchJson(source.url, source.headers, timeout)
      .then((data) => {
        const release = parseManifest(data);
        if (!release) throw new Error('清单格式无法识别');
        collected.push({ source, release });
        if (!firstResolved) {
          firstResolved = true;
          setTimeout(gateResolve, grace);
        }
      })
      .catch((err) => {
        errors.push({ source: source.label, message: err?.message || String(err) });
      })
      .finally(settle);
  });

  await Promise.race([gate, new Promise((resolve) => setTimeout(resolve, timeout + 500))]);

  if (!collected.length) {
    const err = new Error('连接不上更新服务器（已尝试 GitHub Pages / Releases API / raw / jsDelivr）');
    err.details = errors;
    throw err;
  }
  collected.sort((a, b) => compareVersions(b.release.version, a.release.version));
  const best = collected[0];
  return {
    ...best.release,
    source: best.source.id,
    sourceLabel: best.source.label,
    sourcesTried: sources.map((s) => s.label),
    sourceErrors: errors,
  };
}

export async function checkForUpdate() {
  const current = currentVersion();
  const release = await fetchLatestRelease();
  return {
    current,
    latest: release.version,
    updateAvailable: compareVersions(release.version, current) > 0,
    release,
    native: isNativeApp(),
  };
}

/* ---------------- 更新进度面板 ---------------- */

function ensureUpdatePanel() {
  if (typeof document === 'undefined') return null;
  let el = document.getElementById('update-panel');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'update-panel';
  el.className = 'update-panel';
  el.hidden = true;
  el.innerHTML = `
    <div class="update-panel-head">
      <span class="update-panel-title"></span>
      <button type="button" class="icon-btn icon-btn-sm" data-panel-close aria-label="关闭">${icon('close', 15)}</button>
    </div>
    <div class="update-panel-bar"><i></i></div>
    <div class="update-panel-msg"></div>`;
  document.body.appendChild(el);
  el.querySelector('[data-panel-close]').addEventListener('click', () => {
    el.hidden = true;
  });
  return el;
}

export function showUpdatePanel({ title = '应用更新', message = '', percent = null, tone = 'info' } = {}) {
  const el = ensureUpdatePanel();
  if (!el) return null;
  el.hidden = false;
  el.dataset.tone = tone;
  el.querySelector('.update-panel-title').textContent = title;
  el.querySelector('.update-panel-msg').textContent = message;
  const bar = el.querySelector('.update-panel-bar');
  bar.hidden = percent === null || percent === undefined;
  if (!bar.hidden) bar.querySelector('i').style.width = `${Math.max(0, Math.min(100, Number(percent) || 0))}%`;
  return el;
}

export function hideUpdatePanel() {
  const el = typeof document !== 'undefined' ? document.getElementById('update-panel') : null;
  if (el) el.hidden = true;
}

// APK 原生层下载进度回调（MainActivity.notifyUpdate 会调用 window.onAppUpdate）
export function handleNativeUpdate(payload) {
  const status = String(payload?.status || '');
  const message = String(payload?.message || '');
  const progress = Number(payload?.progress) || 0;
  if (status === 'start') return showUpdatePanel({ title: '正在下载新版本', message, percent: 0 });
  if (status === 'downloading') return showUpdatePanel({ title: '正在下载新版本', message, percent: progress });
  if (status === 'retry') return showUpdatePanel({ title: '正在切换下载源', message, percent: 0, tone: 'warn' });
  if (status === 'downloaded') {
    showUpdatePanel({ title: '下载完成', message, percent: 100, tone: 'success' });
    setTimeout(hideUpdatePanel, 4000);
    return null;
  }
  if (status === 'permission') {
    showUpdatePanel({ title: '需要安装权限', message, percent: null, tone: 'warn' });
    return null;
  }
  if (status === 'error') {
    showUpdatePanel({ title: '更新失败', message, percent: null, tone: 'error' });
    return null;
  }
  return null;
}

if (typeof window !== 'undefined') {
  window.onAppUpdate = handleNativeUpdate;
}

export function candidateApkUrls(releaseOrUrl) {
  if (!releaseOrUrl) return [];
  if (typeof releaseOrUrl === 'string') return uniqueUrls([releaseOrUrl]);
  const list = Array.isArray(releaseOrUrl?.apkUrls) ? releaseOrUrl.apkUrls : [];
  return uniqueUrls([...list, ...mirrorApkUrls(releaseOrUrl?.version)]);
}

export function startApkUpdate(target, name = '') {
  const urls = candidateApkUrls(target);
  if (!urls.length) {
    toast('没有可下载的安装包', 'error');
    return false;
  }
  const bridge = nativeBridge();
  const canNative = bridge && typeof bridge.downloadAndInstall === 'function';
  if (canNative) {
    showUpdatePanel({ title: '正在下载新版本', message: '正在连接下载源…', percent: 0 });
    // 新版桥接支持一次传多个下载地址，失败时原生层自动换下一个
    const supportsList = typeof bridge.getBridgeVersion === 'function' && Number(bridge.getBridgeVersion()) >= 2;
    bridge.downloadAndInstall(supportsList ? JSON.stringify(urls) : urls[0], name || 'study-cockpit.apk');
    return true;
  }
  window.open(urls[0], '_blank', 'noopener');
  return true;
}

export function formatSize(bytes) {
  const n = Number(bytes) || 0;
  if (!n) return '';
  return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${Math.round(n / 1024)} KB`;
}

export function openUpdateModal(result) {
  const { release, current } = result;
  const size = formatSize(release.apkSize);
  const urls = candidateApkUrls(release);
  const canInstallApk = isNativeApp() && urls.length > 0;
  const body = `
    <div class="update-box">
      <div class="update-head">
        <strong>${esc(APP_LABEL)} v${esc(release.version)}</strong>
        <span class="pill pill-success">发现新版本</span>
      </div>
      <p class="muted small">当前版本 v${esc(current)}${size ? ` · 安装包 ${esc(size)}` : ''}${release.publishedAt ? ` · 发布于 ${esc(String(release.publishedAt).slice(0, 10))}` : ''}</p>
      ${release.notes ? `<pre class="update-notes">${esc(release.notes)}</pre>` : ''}
      ${
        canInstallApk
          ? '<p class="muted small">点击下方按钮会在应用内下载 APK（某个下载源不可用时会自动换下一个），下载完成后自动打开系统安装界面；首次安装需要在系统里允许本应用「安装未知应用」。</p>'
          : '<p class="muted small">网页版无需安装；如需安装 Android 应用，请下载 APK 后手动安装。</p>'
      }
    </div>`;
  const footer = canInstallApk
    ? `<span class="grow"></span><button type="button" class="btn" data-modal-close>稍后再说</button><button type="button" class="btn btn-primary" id="update-install">${icon('download', 15)} 立即更新</button>`
    : `<span class="grow"></span><button type="button" class="btn" data-modal-close>关闭</button>${
        urls.length ? `<a class="btn btn-primary" href="${esc(urls[0])}" target="_blank" rel="noopener">${icon('download', 15)} 下载 APK</a>` : ''
      }${release.htmlUrl ? `<a class="btn" href="${esc(release.htmlUrl)}" target="_blank" rel="noopener">${icon('external', 15)} 查看更新说明</a>` : ''}`;
  openModal({
    title: '发现新版本',
    body,
    footer,
    onMount(wrap, close) {
      const btn = wrap.querySelector('#update-install');
      if (btn) {
        btn.addEventListener('click', () => {
          startApkUpdate(release, release.apkName);
          close();
        });
      }
    },
  });
}

/* ---------------- 自动检查 / 自动更新 ---------------- */

function readAutoState() {
  try {
    return JSON.parse(localStorage.getItem(AUTO_CHECK_KEY) || 'null') || {};
  } catch {
    return {};
  }
}

function writeAutoState(patch) {
  try {
    localStorage.setItem(AUTO_CHECK_KEY, JSON.stringify({ ...readAutoState(), ...patch }));
  } catch {
    /* 隐私模式下写入失败不影响更新流程 */
  }
}

export function autoUpdateEnabled() {
  try {
    return localStorage.getItem(AUTO_UPDATE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setAutoUpdateEnabled(on) {
  try {
    localStorage.setItem(AUTO_UPDATE_KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
}

// APK 内自动检查：发现新版本时默认自动下载并拉起安装（可在设置里关掉「自动下载更新」）
export async function autoCheckForUpdate({ force = false } = {}) {
  if (!isNativeApp()) return null;
  const last = readAutoState();
  if (!force && last.at && Date.now() - Number(last.at) < AUTO_CHECK_INTERVAL) return null;
  try {
    const result = await checkForUpdate();
    writeAutoState({ at: Date.now(), latest: result.latest, dismissed: last.dismissed || '' });
    if (!result.updateAvailable) return result;
    if (!force && last.dismissed === result.latest) return result;
    if (autoUpdateEnabled()) {
      toast(`发现新版本 v${result.latest}，正在自动下载…`, 'info', 4000);
      startApkUpdate(result.release, result.release.apkName);
      return result;
    }
    const ok = await confirmDialog({
      title: '发现新版本',
      message: `新版本 v${result.latest} 已发布（当前 v${result.current}），是否立即更新？`,
      confirmText: '立即更新',
      cancelText: '稍后再说',
    });
    if (ok) openUpdateModal(result);
    else writeAutoState({ dismissed: result.latest });
    return result;
  } catch (err) {
    // 静默检查失败不打扰用户，下次启动 / 回到应用时再试
    console.warn('[updater] 检查更新失败：', err?.message || err);
    return null;
  }
}

export { APP_VERSION_CODE };
