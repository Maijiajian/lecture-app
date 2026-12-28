import { icon } from '../icons.js';
import {
  state,
  save,
  commit,
  clone,
  DEFAULT_PERIODS,
  exportPayload,
  importData,
  resetDemoData,
  clearAllData,
  storageSize,
  exportCounts,
  APP_VERSION,
} from '../store.js';
import { esc, confirmDialog, toast, downloadFile, copyText, fmtTimestamp } from '../utils.js';
import { getAdapters, isAdapterConfigured, runAdapterSync } from '../adapters.js';
import { UPDATE_REPO, apkMirrorUrls } from '../app-version.js';
import { semesterName } from '../store.js';
import {
  checkForUpdate,
  currentVersion,
  isNativeApp,
  openUpdateModal,
  startApkUpdate,
  autoUpdateEnabled,
  setAutoUpdateEnabled,
  formatSize,
} from '../updater.js';
import { buildAllNotesMarkdown, contentNoteDates } from '../notebook-export.js';
import { getWeekInfo, clampWeek, getWeekDates, parityLabel, fmtMD, fmtYMD, parseYMD, getWeekday } from '../schedule-logic.js';

const ADAPTER_SAMPLE = `window.StudyCockpit.registerAdapter({
  id: 'my-platform',
  platform: 'custom',
  name: '自定义平台',
  capabilities: ['作业'],
  configFields: [{ key: 'endpoint', label: '接口地址' }],
  async sync({ config, state }) {
    const res = await fetch(config.endpoint, {
      headers: { Authorization: 'Bearer ' + (config.token || '') }
    });
    const list = await res.json();
    return {
      tasks: list.map((x) => ({
        title: x.title,
        course: x.course,
        dueAt: x.dueAt,
        source: 'my-platform',
        sourceUrl: x.url
      }))
    };
  }
});`;

function semesterPreview(startStr, totalWeeks) {
  const start = parseYMD(startStr);
  if (!start) return '请填写有效的开学日期';
  const total = Math.max(1, Math.min(60, Number(totalWeeks) || 18));
  const info = getWeekInfo(new Date(), fmtYMD(start), total);
  const week = clampWeek(info.week, total);
  const dates = getWeekDates(fmtYMD(start), week);
  const stateText = info.inSemester ? `第 ${week} 周 · ${parityLabel(week)}` : info.beforeSemester ? `尚未开学（第 ${info.week} 周）` : `已过本学期（第 ${info.week} 周）`;
  return `${stateText} · ${fmtMD(dates[0])} – ${fmtMD(dates[6])}`;
}

function notifyStatusText() {
  if (!('Notification' in window)) return '当前浏览器不支持桌面通知';
  if (Notification.permission === 'granted') return '桌面通知已开启';
  if (Notification.permission === 'denied') return '桌面通知已被浏览器拒绝，可在站点设置中重新允许';
  return '未开启桌面通知（可选）';
}

export function render(root, ctx) {
  const settings = state.settings;
  const adapters = getAdapters();
  const counts = exportCounts();
  const configuredPlatforms = state.platforms.filter((p) => p.url).length;
  const startDay = parseYMD(settings.semesterStart);

  const page = document.createElement('div');
  page.className = 'page settings-page';

  page.innerHTML = `
    <section class="card settings-card" data-card="semester">
      <div class="card-head">
        <h3>${icon('calendar', 16)} 当前学期设置</h3>
        <a class="link" href="#/semesters">${esc(semesterName())} · 学期管理 ${icon('chevronRight', 14)}</a>
      </div>
      <p class="muted small">这里修改的是当前学期（${esc(semesterName())}）的作息与教学周；新建 / 切换 / 归档其它学期，或设置节假日调休，请到「学期管理」。</p>
      <form id="semester-form" class="form-grid" autocomplete="off">
        <label class="field">
          <span>开学第一周 周一 <i>*</i></span>
          <input type="date" name="semesterStart" value="${esc(settings.semesterStart)}" required>
          <small class="field-hint">第 1 周的周一日期，周次与单双周由此自动推算</small>
        </label>
        <label class="field">
          <span>学期总周数</span>
          <input type="number" name="totalWeeks" min="1" max="60" value="${settings.totalWeeks}" required>
          <small class="field-hint">用于周次切换范围与周次校验</small>
        </label>
        <label class="field">
          <span>校区</span>
          <input type="text" name="campus" value="${esc(settings.campus)}" maxlength="30" placeholder="如：大学城校区">
        </label>
        <div class="field">
          <span>当前周（自动计算）</span>
          <div class="static-value" id="current-week-preview">${esc(semesterPreview(settings.semesterStart, settings.totalWeeks))}</div>
        </div>
        <div class="span-2 form-actions">
          <button type="button" class="btn btn-primary" id="semester-save">${icon('check', 15)} 保存学期设置</button>
          ${startDay && getWeekday(startDay) !== 1 ? `<span class="text-warning small">提示：所选日期不是周一</span>` : ''}
        </div>
      </form>
    </section>

    <section class="card settings-card" data-card="periods">
      <div class="card-head">
        <h3>${icon('clock', 16)} 上课时间</h3>
        <div class="card-actions">
          <span class="save-hint" id="period-status"></span>
          <button type="button" class="btn btn-sm" id="period-add">${icon('plus', 14)} 添加节次</button>
          <button type="button" class="btn btn-sm" id="period-reset">恢复默认</button>
        </div>
      </div>
      <p class="muted small">修改后自动保存，课表、驾驶舱与统计中的时间显示会同步更新。</p>
      <div class="period-table">
        ${settings.periods
          .map(
            (p, i) => `<div class="period-row" data-period-row="${i}">
              <span class="period-no">第 ${i + 1} 节</span>
              <input type="time" value="${esc(p.start)}" data-period-start="${i}" aria-label="第${i + 1}节开始时间">
              <span class="muted">至</span>
              <input type="time" value="${esc(p.end)}" data-period-end="${i}" aria-label="第${i + 1}节结束时间">
              <button type="button" class="icon-btn icon-btn-sm" data-period-remove="${i}" title="删除该节次" aria-label="删除第${i + 1}节" ${settings.periods.length <= 1 ? 'disabled' : ''}>${icon('trash', 14)}</button>
            </div>`
          )
          .join('')}
      </div>
    </section>

    <section class="card settings-card" data-card="platforms">
      <div class="card-head">
        <h3>${icon('globe', 16)} 校园平台管理</h3>
        <a class="link" href="#/campus">前往校园系统 ${icon('chevronRight', 14)}</a>
      </div>
      <p class="muted small">已保存 ${state.platforms.length} 个平台入口，其中 ${configuredPlatforms} 个已填写地址。可在「校园系统」中添加、编辑或删除平台入口。</p>
    </section>

    <section class="card settings-card" data-card="adapters">
      <div class="card-head"><h3>${icon('sync', 16)} 接口与配置（扩展模块）</h3></div>
      <p class="muted small">平台同步需要学校 / 平台官方接口与授权。下面为各平台预留适配器配置项，配置仅保存在本机浏览器；学校未提供接口时，请使用官方入口或手动创建任务。</p>
      ${adapters
        .map((a) => {
          const cfg = (settings.adapterConfig && settings.adapterConfig[a.id]) || {};
          const configured = isAdapterConfigured(a.id);
          return `<div class="adapter-config" data-adapter="${esc(a.id)}">
            <div class="adapter-config-head">
              <div>
                <strong>${esc(a.name)}</strong>
                <div class="chip-row">${(a.capabilities || []).map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div>
              </div>
              <span class="pill ${configured ? 'pill-success' : 'pill-muted'}" data-adapter-status="${esc(a.id)}">${configured ? '已配置接口地址' : '未配置 · 预留接口'}</span>
            </div>
            <p class="muted small">${esc(a.description || '')}</p>
            <div class="form-grid">
              ${(a.configFields || [])
                .map(
                  (f) => `<label class="field">
                    <span>${esc(f.label)}</span>
                    <input type="${esc(f.type || 'text')}" data-adapter-field="${esc(a.id)}" data-key="${esc(f.key)}" value="${esc(cfg[f.key] || '')}" placeholder="${esc(f.placeholder || '')}" autocomplete="off">
                  </label>`
                )
                .join('')}
            </div>
            <div class="form-actions">
              <button type="button" class="btn btn-sm" data-adapter-test="${esc(a.id)}">${icon('sync', 14)} 测试同步</button>
              <span class="muted small">适配器 ID：${esc(a.id)}${a.builtin ? ' · 内置骨架' : ' · 扩展注册'}</span>
            </div>
          </div>`;
        })
        .join('')}
      <div class="code-block">
        <div class="code-head">
          <span>扩展适配器示例：在 index.html 中额外引入脚本，通过 window.StudyCockpit.registerAdapter 注册</span>
          <button type="button" class="btn btn-xs" id="copy-adapter-sample">${icon('copy', 12)} 复制</button>
        </div>
        <pre><code>${esc(ADAPTER_SAMPLE)}</code></pre>
      </div>
    </section>

    <section class="card settings-card" data-card="reminders">
      <div class="card-head"><h3>${icon('bell', 16)} 截止提醒</h3></div>
      <p class="muted small">开启后，页面打开期间会每分钟检查一次，任务在 1 小时内截止时弹出提示。</p>
      <label class="check-inline"><input type="checkbox" id="reminders-toggle" ${settings.reminders ? 'checked' : ''}> 开启任务截止提醒</label>
      <div class="form-actions" style="margin-top: 12px">
        <button type="button" class="btn btn-sm" id="notify-btn">${icon('bell', 14)} 开启桌面通知</button>
        <span class="muted small" id="notify-status">${esc(notifyStatusText())}</span>
      </div>
    </section>

    <section class="card settings-card" data-card="data">
      <div class="card-head"><h3>${icon('database', 16)} 数据导入与导出</h3></div>
      <p class="muted small">所有数据保存在当前浏览器的 localStorage 中（当前约 ${(storageSize() / 1024).toFixed(1)} KB：${counts.courses} 门课程、${counts.tasks} 个任务、${counts.notes} 天记事、${counts.projects} 个项目、${counts.platforms} 个平台入口）。更换设备或清理浏览器前，请先导出备份。</p>
      <div class="data-actions">
        <button type="button" class="btn btn-primary" id="export-btn">${icon('download', 15)} 导出全部数据</button>
        <button type="button" class="btn" id="export-notes-btn">${icon('notebook', 15)} 导出记事与学习收获（Markdown）</button>
        <button type="button" class="btn" id="import-btn">${icon('upload', 15)} 导入备份</button>
        <input type="file" id="import-file" accept="application/json,.json" hidden>
        <button type="button" class="btn" id="reset-demo-btn">恢复示例数据</button>
        <button type="button" class="btn btn-danger" id="clear-btn">${icon('trash', 15)} 清空所有数据</button>
      </div>
    </section>

    <section class="card settings-card" data-card="update">
      <div class="card-head"><h3>${icon('sync', 16)} 应用与更新</h3><span class="pill pill-muted" id="update-current">v${esc(currentVersion())}</span></div>
      <p class="muted small">${isNativeApp() ? 'APK 版启动时会自动检查并下载新版本（可在下面关掉自动下载），也可以随时手动检查。' : '网页版始终是最新的；如果想让手机上有独立 App，可下载 APK 安装。'}新版本通过 GitHub Releases + 仓库内的 <code>version.json</code> 清单推送，四个更新源与三个下载镜像会自动挑选可用的那个。</p>
      <label class="switch-row" for="update-auto-toggle">
        <input type="checkbox" id="update-auto-toggle" ${autoUpdateEnabled() ? 'checked' : ''} ${isNativeApp() ? '' : 'disabled'} />
        <span>自动下载更新${isNativeApp() ? '' : '（仅 APK 版可用）'}</span>
      </label>
      <div class="data-actions">
        <button type="button" class="btn btn-primary" id="update-check-btn">${icon('sync', 15)} 检查更新</button>
        <a class="btn" id="update-release-link" href="https://github.com/${esc(UPDATE_REPO)}/releases/latest" target="_blank" rel="noopener">${icon('external', 15)} 查看发布页</a>
        <a class="btn" href="${esc(apkMirrorUrls()[0])}" target="_blank" rel="noopener">${icon('download', 15)} 备用下载 APK</a>
      </div>
      <p class="muted small" id="update-status">尚未检查</p>
      <div id="update-result"></div>
    </section>

    <section class="card settings-card about-card" data-card="about">
      <div class="card-head"><h3>${icon('info', 16)} 关于</h3></div>
      <p class="muted small">学习驾驶舱 v${esc(currentVersion())} · 纯静态网站，可直接部署到 GitHub Pages；数据只保存在本机浏览器，不上传任何服务器。</p>
      <p class="muted small">说明：学校平台（教务、维普、课程管理）需要各平台官方接口与授权才能自动同步。当前版本提供官方入口、手动任务管理与扩展适配器接口，不会保存校园账号密码，也不会替你自动提交作业。最后保存：${esc(fmtTimestamp(state.settings.lastSavedAt) || '—')}</p>
    </section>
  `;

  /* ------ 学期设置 ------ */
  const semesterForm = page.querySelector('#semester-form');
  const previewEl = page.querySelector('#current-week-preview');
  const updatePreview = () => {
    previewEl.textContent = semesterPreview(
      semesterForm.querySelector('[name=semesterStart]').value,
      semesterForm.querySelector('[name=totalWeeks]').value
    );
  };
  semesterForm.querySelector('[name=semesterStart]').addEventListener('input', updatePreview);
  semesterForm.querySelector('[name=totalWeeks]').addEventListener('input', updatePreview);
  page.querySelector('#semester-save').addEventListener('click', () => {
    if (!semesterForm.reportValidity()) return;
    const fd = new FormData(semesterForm);
    const startStr = String(fd.get('semesterStart') || '');
    const startDate = parseYMD(startStr);
    if (!startDate) {
      toast('请填写有效的开学日期', 'error');
      return;
    }
    const totalWeeks = Math.max(1, Math.min(60, Number(fd.get('totalWeeks')) || 18));
    state.settings.semesterStart = startStr;
    state.settings.totalWeeks = totalWeeks;
    state.settings.campus = String(fd.get('campus') || '').trim();
    commit();
    const notMonday = getWeekday(startDate) !== 1;
    toast(notMonday ? '已保存。提示：所选日期不是周一，周次仍按 7 天一段计算' : '学期设置已保存，周次与单双周已更新', notMonday ? 'warning' : 'success', 4200);
    ctx.refresh();
  });

  /* ------ 上课时间 ------ */
  const periodStatus = page.querySelector('#period-status');
  const markPeriodSaved = () => {
    if (!periodStatus) return;
    periodStatus.textContent = `已自动保存 · ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`;
  };
  page.querySelectorAll('[data-period-start], [data-period-end]').forEach((input) => {
    input.addEventListener('change', () => {
      const idx = Number(input.dataset.periodStart ?? input.dataset.periodEnd);
      const p = state.settings.periods[idx];
      if (!p) return;
      const isStart = input.dataset.periodStart !== undefined;
      const value = input.value;
      if (!/^\d{2}:\d{2}$/.test(value)) return;
      const prev = p[isStart ? 'start' : 'end'];
      p[isStart ? 'start' : 'end'] = value;
      const startM = p.start.split(':').reduce((n, v) => n * 60 + Number(v), 0);
      const endM = p.end.split(':').reduce((n, v) => n * 60 + Number(v), 0);
      if (startM >= endM) {
        p[isStart ? 'start' : 'end'] = prev;
        input.value = prev;
        toast(`第 ${idx + 1} 节的结束时间必须晚于开始时间`, 'error');
        return;
      }
      save();
      markPeriodSaved();
      toast(`第 ${idx + 1} 节时间已更新为 ${p.start}–${p.end}`, 'success', 1800);
    });
  });
  page.querySelector('#period-add').addEventListener('click', () => {
    const periods = state.settings.periods;
    const last = periods[periods.length - 1];
    const toMin = (t) => t.split(':').reduce((n, v) => n * 60 + Number(v), 0);
    const toHM = (m) => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    let start = last ? toMin(last.end) + 10 : 8 * 60;
    if (start + 45 >= 24 * 60) start = 8 * 60;
    periods.push({ start: toHM(start), end: toHM(start + 45) });
    commit();
    toast(`已添加第 ${periods.length} 节`, 'success');
    ctx.refresh();
  });
  page.querySelectorAll('[data-period-remove]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.periodRemove);
      const periods = state.settings.periods;
      if (periods.length <= 1) return;
      const newCount = periods.length - 1;
      const affected = state.courses.filter((c) => c.startPeriod > newCount || c.endPeriod > newCount);
      const ok = await confirmDialog({
        title: '删除节次',
        message: affected.length
          ? `删除第 ${idx + 1} 节后，有 ${affected.length} 门课程引用了超出的节次（将在课表中被截断），仍要删除吗？`
          : `确定删除第 ${idx + 1} 节（${esc(periods[idx].start)}–${esc(periods[idx].end)}）吗？`,
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      periods.splice(idx, 1);
      state.courses.forEach((c) => {
        c.startPeriod = Math.min(c.startPeriod, periods.length);
        c.endPeriod = Math.min(Math.max(c.endPeriod, c.startPeriod), periods.length);
      });
      commit();
      toast('节次已删除', 'success');
      ctx.refresh();
    });
  });
  page.querySelector('#period-reset').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '恢复默认上课时间',
      message: '将把节次时间恢复为初始的作息安排（08:50 开始等），已添加的额外节次也会被移除。',
      confirmText: '恢复默认',
    });
    if (!ok) return;
    state.settings.periods = clone(DEFAULT_PERIODS);
    state.courses.forEach((c) => {
      c.startPeriod = Math.min(c.startPeriod, state.settings.periods.length);
      c.endPeriod = Math.min(Math.max(c.endPeriod, c.startPeriod), state.settings.periods.length);
    });
    commit();
    toast('已恢复默认上课时间', 'success');
    ctx.refresh();
  });

  /* ------ 适配器配置 ------ */
  page.querySelectorAll('[data-adapter-field]').forEach((input) => {
    input.addEventListener('change', () => {
      const adapterId = input.dataset.adapterField;
      const key = input.dataset.key;
      if (!state.settings.adapterConfig[adapterId]) state.settings.adapterConfig[adapterId] = {};
      state.settings.adapterConfig[adapterId][key] = input.value.trim();
      save();
      const statusEl = page.querySelector(`[data-adapter-status="${adapterId}"]`);
      if (statusEl) {
        const configured = isAdapterConfigured(adapterId);
        statusEl.textContent = configured ? '已配置接口地址' : '未配置 · 预留接口';
        statusEl.className = `pill ${configured ? 'pill-success' : 'pill-muted'}`;
      }
    });
  });
  page.querySelectorAll('[data-adapter-test]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.adapterTest;
      btn.disabled = true;
      const orig = btn.innerHTML;
      btn.innerHTML = `${icon('sync', 14)} 测试中…`;
      try {
        const result = await runAdapterSync(id);
        toast(`同步成功：新增 ${result.tasksAdded} 个任务，更新 ${result.tasksUpdated} 个任务`, 'success');
      } catch (err) {
        toast(err?.message || String(err), 'error', 5200);
      } finally {
        btn.disabled = false;
        btn.innerHTML = orig;
      }
    });
  });
  page.querySelector('#copy-adapter-sample').addEventListener('click', async () => {
    const ok = await copyText(ADAPTER_SAMPLE);
    toast(ok ? '示例代码已复制' : '复制失败', ok ? 'success' : 'error');
  });

  /* ------ 提醒 ------ */
  page.querySelector('#reminders-toggle').addEventListener('change', (e) => {
    state.settings.reminders = e.target.checked;
    save();
    toast(e.target.checked ? '已开启任务截止提醒' : '已关闭任务截止提醒', 'info');
  });
  page.querySelector('#notify-btn').addEventListener('click', async () => {
    const statusEl = page.querySelector('#notify-status');
    if (!('Notification' in window)) {
      toast('当前浏览器不支持桌面通知', 'warning');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      statusEl.textContent = notifyStatusText();
      if (permission === 'granted') {
        toast('桌面通知已开启', 'success');
        new Notification('学习驾驶舱', { body: '桌面通知已开启，任务即将截止时会在这里提醒你。' });
      } else {
        toast('未获得通知权限', 'warning');
      }
    } catch {
      toast('申请通知权限失败', 'error');
    }
  });

  /* ------ 应用更新 ------ */
  const updateBtn = page.querySelector('#update-check-btn');
  const updateStatus = page.querySelector('#update-status');
  const updateResult = page.querySelector('#update-result');
  const autoToggle = page.querySelector('#update-auto-toggle');
  if (autoToggle) {
    autoToggle.addEventListener('change', () => {
      setAutoUpdateEnabled(autoToggle.checked);
      toast(autoToggle.checked ? '已开启自动下载更新' : '已关闭自动下载更新，发现新版本时会先询问', 'info');
    });
  }
  updateBtn.addEventListener('click', async () => {
    updateBtn.disabled = true;
    updateStatus.textContent = '正在检查更新（GitHub Pages / Releases API / raw / jsDelivr）…';
    updateResult.innerHTML = '';
    try {
      const result = await checkForUpdate();
      const sourceNote = result.release.sourceLabel ? `（来自 ${result.release.sourceLabel}）` : '';
      if (!result.updateAvailable) {
        updateStatus.textContent = `已是最新版本（v${result.current}）${sourceNote}`;
        toast('已是最新版本', 'success');
        return;
      }
      updateStatus.textContent = `发现新版本 v${result.latest}（当前 v${result.current}）${sourceNote}`;
      const urls = result.release.apkUrls || [];
      const canInstall = isNativeApp() && urls.length > 0;
      const size = formatSize(result.release.apkSize);
      updateResult.innerHTML = `
        <div class="update-inline">
          <div>
            <strong>v${esc(result.latest)}</strong>
            <span class="muted small">${result.release.publishedAt ? ` · ${esc(String(result.release.publishedAt).slice(0, 10))}` : ''}${size ? ` · ${esc(size)}` : ''}</span>
          </div>
          <div class="form-actions">
            ${
              canInstall
                ? `<button type="button" class="btn btn-primary btn-sm" id="update-install-inline">${icon('download', 14)} 下载并安装</button>`
                : urls.length
                  ? `<a class="btn btn-primary btn-sm" href="${esc(urls[0])}" target="_blank" rel="noopener">${icon('download', 14)} 下载 APK</a>`
                  : ''
            }
            <button type="button" class="btn btn-sm" id="update-detail">更新说明</button>
          </div>
        </div>
        ${
          urls.length > 1
            ? `<p class="muted small update-mirrors">备用下载源：${urls
                .map((u, i) => `<a class="link" href="${esc(u)}" target="_blank" rel="noopener">源 ${i + 1}</a>`)
                .join(' · ')}</p>`
            : ''
        }`;
      const inline = updateResult.querySelector('#update-install-inline');
      if (inline) {
        inline.addEventListener('click', () => startApkUpdate(result.release, result.release.apkName));
      }
      updateResult.querySelector('#update-detail').addEventListener('click', () => openUpdateModal(result));
      toast(`发现新版本 v${result.latest}`, 'info');
    } catch (err) {
      updateStatus.textContent = '';
      const details = Array.isArray(err?.details) ? err.details : [];
      updateResult.innerHTML = `<p class="text-danger small">${esc(err?.message || String(err))}：可以点「查看发布页」或「备用下载 APK」手动安装。</p>
        ${
          details.length
            ? `<ul class="update-source-errors muted small">${details
                .map((d) => `<li>${esc(d.source)}：${esc(d.message)}</li>`)
                .join('')}</ul>`
            : ''
        }`;
    } finally {
      updateBtn.disabled = false;
    }
  });

  /* ------ 数据管理 ------ */
  page.querySelector('#export-btn').addEventListener('click', () => {
    const payload = exportPayload();
    downloadFile(`学习驾驶舱-备份-${fmtYMD(new Date())}.json`, JSON.stringify(payload, null, 2));
    toast('已导出全部数据，请妥善保存备份文件', 'success');
  });
  page.querySelector('#export-notes-btn').addEventListener('click', () => {
    if (!contentNoteDates().length) {
      toast('还没有记事内容可导出', 'warning');
      return;
    }
    downloadFile(`学习记事-全部-${fmtYMD(new Date())}.md`, buildAllNotesMarkdown(), 'text/markdown;charset=utf-8');
    toast('已导出全部记事与学习收获（Markdown）', 'success');
  });
  const importInput = page.querySelector('#import-file');
  page.querySelector('#import-btn').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async () => {
    const file = importInput.files && importInput.files[0];
    importInput.value = '';
    if (!file) return;
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      toast('无法解析文件：不是有效的 JSON 备份', 'error');
      return;
    }
    let countsPreview = '';
    try {
      const raw = parsed.app === 'study-cockpit' && parsed.data ? parsed.data : parsed;
      const c = {
        courses: Array.isArray(raw.courses) ? raw.courses.length : 0,
        tasks: Array.isArray(raw.tasks) ? raw.tasks.length : 0,
        notes: raw.notes ? Object.keys(raw.notes).length : 0,
        projects: Array.isArray(raw.projects) ? raw.projects.length : 0,
        platforms: Array.isArray(raw.platforms) ? raw.platforms.length : 0,
      };
      countsPreview = `包含 ${c.courses} 门课程、${c.tasks} 个任务、${c.notes} 天记事、${c.projects} 个项目、${c.platforms} 个平台入口。`;
    } catch {
      countsPreview = '';
    }
    const ok = await confirmDialog({
      title: '导入备份数据',
      message: `导入将<strong>覆盖当前浏览器中的全部数据</strong>。${countsPreview}确定继续吗？`,
      confirmText: '覆盖并导入',
      danger: true,
    });
    if (!ok) return;
    try {
      importData(parsed);
      toast('备份数据已导入', 'success');
      ctx.navigate('#/dashboard');
    } catch (err) {
      toast(err?.message || '导入失败', 'error', 4200);
    }
  });
  page.querySelector('#reset-demo-btn').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '恢复示例数据',
      message: '将恢复为初始示例课表、示例任务与示例项目，<strong>当前所有数据会被覆盖</strong>。确定继续吗？',
      confirmText: '恢复示例数据',
      danger: true,
    });
    if (!ok) return;
    resetDemoData();
    toast('已恢复示例数据', 'success');
    ctx.navigate('#/dashboard');
  });
  page.querySelector('#clear-btn').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '清空所有数据',
      message: '将清空课程、任务、记事本与项目数据（保留默认设置与平台入口），此操作不可恢复。建议先导出备份。',
      confirmText: '清空数据',
      danger: true,
    });
    if (!ok) return;
    clearAllData();
    toast('数据已清空', 'success');
    ctx.navigate('#/dashboard');
  });

  root.replaceChildren(page);
}
