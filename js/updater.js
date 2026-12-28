// 应用更新：读取 GitHub Releases 的最新版本，APK 内直接下载并拉起安装
import { APP_VERSION, UPDATE_REPO, APP_LABEL } from './app-version.js';
import { esc, toast, confirmDialog, openModal } from './utils.js';
import { icon } from './icons.js';

const AUTO_CHECK_KEY = 'study-cockpit-update-check';
const AUTO_CHECK_INTERVAL = 6 * 60 * 60 * 1000;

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

export function parseRelease(data) {
  if (!data || typeof data !== 'object') return null;
  const version = String(data.tag_name || data.name || '').replace(/^v/i, '').trim();
  if (!version) return null;
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const apk = assets.find((a) => a && /\.apk$/i.test(String(a.name || '')));
  return {
    version,
    notes: String(data.body || '').trim(),
    htmlUrl: String(data.html_url || ''),
    publishedAt: String(data.published_at || ''),
    apkUrl: apk ? String(apk.browser_download_url || '') : '',
    apkName: apk ? String(apk.name || '') : '',
    apkSize: apk ? Number(apk.size) || 0 : 0,
  };
}

export async function fetchLatestRelease() {
  const res = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
  });
  if (res.status === 404) throw new Error('还没有发布任何版本（GitHub Releases 为空）');
  if (!res.ok) throw new Error(`查询更新失败（HTTP ${res.status}）`);
  const release = parseRelease(await res.json());
  if (!release) throw new Error('最新版本的版本号无法识别');
  return release;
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

export function startApkUpdate(url, name = '') {
  if (!url) {
    toast('没有可下载的安装包', 'error');
    return false;
  }
  const bridge = nativeBridge();
  if (bridge && typeof bridge.downloadAndInstall === 'function') {
    bridge.downloadAndInstall(url, name || 'study-cockpit.apk');
    return true;
  }
  window.open(url, '_blank', 'noopener');
  return true;
}

function formatSize(bytes) {
  const n = Number(bytes) || 0;
  if (!n) return '';
  return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${Math.round(n / 1024)} KB`;
}

export function openUpdateModal(result) {
  const { release, current } = result;
  const size = formatSize(release.apkSize);
  const canInstallApk = isNativeApp() && !!release.apkUrl;
  const body = `
    <div class="update-box">
      <div class="update-head">
        <strong>${esc(APP_LABEL)} v${esc(release.version)}</strong>
        <span class="pill pill-success">发现新版本</span>
      </div>
      <p class="muted small">当前版本 v${esc(current)}${size ? ` · 安装包 ${esc(size)}` : ''}${release.publishedAt ? ` · 发布于 ${esc(release.publishedAt.slice(0, 10))}` : ''}</p>
      ${release.notes ? `<pre class="update-notes">${esc(release.notes)}</pre>` : ''}
      ${
        canInstallApk
          ? '<p class="muted small">点击下方按钮会在应用内下载 APK，下载完成后自动打开系统安装界面（需要在系统里允许本应用「安装未知应用」）。</p>'
          : '<p class="muted small">网页版无需安装；如需安装 Android 应用，请下载 APK 后手动安装。</p>'
      }
    </div>`;
  const footer = canInstallApk
    ? `<span class="grow"></span><button type="button" class="btn" data-modal-close>稍后再说</button><button type="button" class="btn btn-primary" id="update-install">${icon('download', 15)} 立即更新</button>`
    : `<span class="grow"></span><button type="button" class="btn" data-modal-close>关闭</button>${
        release.apkUrl
          ? `<a class="btn btn-primary" href="${esc(release.apkUrl)}" target="_blank" rel="noopener">${icon('download', 15)} 下载 APK</a>`
          : ''
      }${release.htmlUrl ? `<a class="btn" href="${esc(release.htmlUrl)}" target="_blank" rel="noopener">${icon('external', 15)} 查看更新说明</a>` : ''}`;
  openModal({
    title: '发现新版本',
    body,
    footer,
    onMount(wrap, close) {
      const btn = wrap.querySelector('#update-install');
      if (btn) {
        btn.addEventListener('click', () => {
          startApkUpdate(release.apkUrl, release.apkName);
          close();
        });
      }
    },
  });
}

// APK 内启动时静默检查一次（同一天只提示一次同一版本）
export async function autoCheckForUpdate() {
  if (!isNativeApp()) return;
  let last = null;
  try {
    last = JSON.parse(localStorage.getItem(AUTO_CHECK_KEY) || 'null');
  } catch {
    last = null;
  }
  if (last && Date.now() - Number(last.at || 0) < AUTO_CHECK_INTERVAL) return;
  try {
    const result = await checkForUpdate();
    localStorage.setItem(AUTO_CHECK_KEY, JSON.stringify({ at: Date.now(), latest: result.latest, dismissed: last?.dismissed || '' }));
    if (!result.updateAvailable) return;
    if (last && last.dismissed === result.latest) return;
    const ok = await confirmDialog({
      title: '发现新版本',
      message: `新版本 v${result.latest} 已发布（当前 v${result.current}），是否立即更新？`,
      confirmText: '立即更新',
      cancelText: '稍后再说',
    });
    if (ok) openUpdateModal(result);
    else localStorage.setItem(AUTO_CHECK_KEY, JSON.stringify({ at: Date.now(), latest: result.latest, dismissed: result.latest }));
  } catch {
    /* 静默检查失败不打扰用户 */
  }
}
