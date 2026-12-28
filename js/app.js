import { icon } from './icons.js';
import { state, save, subscribe, APP_VERSION } from './store.js';
import { autoCheckForUpdate, currentVersion } from './updater.js';
import { esc, toast, isOverdue, fmtDueText } from './utils.js';
import { getWeekInfo, clampWeek, parityLabel, parseLocalDateTime, WEEKDAY_NAMES } from './schedule-logic.js';
import { initBuiltinAdapters, registerAdapter, getAdapters } from './adapters.js';
import * as dashboard from './pages/dashboard.js';
import * as schedule from './pages/schedule.js';
import * as semesters from './pages/semesters.js';
import * as tasks from './pages/tasks.js';
import * as notebook from './pages/notebook.js';
import * as projects from './pages/projects.js';
import * as campus from './pages/campus.js';
import * as replay from './pages/replay.js';
import * as stats from './pages/stats.js';
import * as settings from './pages/settings.js';

const ROUTES = [
  { id: 'dashboard', title: '学习驾驶舱', short: '驾驶舱', subtitle: '今日概览', icon: 'dashboard', render: dashboard.render },
  { id: 'schedule', title: '智能课表', short: '课表', subtitle: '单双周识别', icon: 'calendar', render: schedule.render },
  { id: 'semesters', title: '学期管理', short: '学期', subtitle: '多学期 · 教学周', icon: 'layers', render: semesters.render },
  { id: 'tasks', title: '作业与任务', short: '作业', subtitle: '手动 / 自动同步', icon: 'tasks', render: tasks.render },
  { id: 'notebook', title: '每日记事本', short: '记事', subtitle: '记录与复盘', icon: 'notebook', render: notebook.render },
  { id: 'projects', title: '项目管理', short: '项目', subtitle: '比赛与科研', icon: 'rocket', render: projects.render },
  { id: 'campus', title: '校园系统', short: '校园', subtitle: 'WebVPN 入口', icon: 'globe', render: campus.render },
  { id: 'replay', title: '上课回放', short: '回放', subtitle: '课程录像 · WebVPN', icon: 'video', render: replay.render, sideOnly: true },
  { id: 'stats', title: '学习统计', short: '统计', subtitle: '学习进度', icon: 'chart', render: stats.render },
  { id: 'settings', title: '系统设置', short: '设置', subtitle: '接口与配置', icon: 'settings', render: settings.render },
];

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  const id = ROUTES.some((r) => r.id === path) ? path : 'dashboard';
  return { id, query: new URLSearchParams(qs) };
}

function buildCtx(route, query) {
  return {
    route,
    query,
    navigate(hash) {
      const next = hash.startsWith('#') ? hash : `#/${hash}`;
      if (location.hash === next) renderRoute();
      else location.hash = next;
    },
    setQuery(params = {}) {
      const usp = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null && v !== '') usp.set(k, String(v));
      }
      const qs = usp.toString();
      const next = `#/${route.id}${qs ? `?${qs}` : ''}`;
      if (location.hash === next) renderRoute();
      else location.hash = next;
    },
    refresh() {
      renderRoute();
    },
  };
}

function updateWeekChip() {
  const el = document.getElementById('week-chip');
  if (!el) return;
  const now = new Date();
  const info = getWeekInfo(now, state.settings.semesterStart, state.settings.totalWeeks);
  const week = clampWeek(info.week, state.settings.totalWeeks);
  const weekText = info.inSemester ? `第 ${week} 周 · ${parityLabel(week)}` : info.beforeSemester ? '未开学' : '假期中';
  el.innerHTML = `${icon('calendar', 14)} <span>${weekText} · ${WEEKDAY_NAMES[info.weekday - 1]}</span>`;
}

function updateBadges() {
  const pending = state.tasks.filter((t) => t.status !== 'done');
  const hasOverdue = pending.some(isOverdue);
  document.querySelectorAll('[data-badge="tasks"]').forEach((el) => {
    el.textContent = pending.length ? String(pending.length) : '';
    el.classList.toggle('show', pending.length > 0);
    el.classList.toggle('danger', hasOverdue);
  });
}

function updateChrome(route) {
  const titleEl = document.getElementById('page-title');
  const subEl = document.getElementById('page-subtitle');
  if (titleEl) titleEl.textContent = route.title;
  if (subEl) subEl.textContent = route.subtitle;
  document.title = route.id === 'dashboard' ? '学习驾驶舱 · 智能课表与作业管理' : `${route.title} · 学习驾驶舱`;
  document.querySelectorAll('[data-route]').forEach((a) => {
    const active = a.dataset.route === route.id;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  updateWeekChip();
}

function closeDrawer() {
  document.body.classList.remove('drawer-open');
}

function renderRoute() {
  save();
  const { id, query } = parseHash();
  const route = ROUTES.find((r) => r.id === id) || ROUTES[0];
  const view = document.getElementById('view');
  if (!view) return;
  try {
    route.render(view, buildCtx(route, query));
  } catch (err) {
    console.error(err);
    view.innerHTML = `<div class="card"><div class="empty-block">${icon('alert', 26)}<strong>页面加载出错</strong><span>${esc(err?.message || String(err))}</span><button class="btn btn-sm" onclick="location.hash='#/dashboard'">返回学习驾驶舱</button></div></div>`;
  }
  updateChrome(route);
  updateBadges();
  closeDrawer();
  window.scrollTo({ top: 0 });
}

const notifiedKeys = new Set();

function checkReminders() {
  if (!state.settings.reminders) return;
  const now = Date.now();
  for (const t of state.tasks) {
    if (t.status === 'done' || !t.dueAt) continue;
    const d = parseLocalDateTime(t.dueAt);
    if (!d) continue;
    const diff = d.getTime() - now;
    const key = `${t.id}|${t.dueAt}`;
    if (diff >= 0 && diff <= 60 * 60 * 1000 && !notifiedKeys.has(key)) {
      notifiedKeys.add(key);
      toast(`任务即将截止：${t.title}（${fmtDueText(t.dueAt)}）`, 'warning', 5000);
      if ('Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification('学习驾驶舱 · 任务即将截止', { body: `${t.title} · ${fmtDueText(t.dueAt)}` });
        } catch {
          /* ignore */
        }
      }
    }
  }
}

function navHtml() {
  return ROUTES.map(
    (r) => `<a class="nav-item" href="#/${r.id}" data-route="${r.id}">
      <span class="nav-ico">${icon(r.icon, 18)}</span>
      <span class="nav-text"><span>${r.title}</span><small>${r.subtitle}</small></span>
      ${r.id === 'tasks' ? '<span class="nav-badge" data-badge="tasks"></span>' : ''}
    </a>`
  ).join('');
}

function bottomNavHtml() {
  return ROUTES.filter((r) => !r.sideOnly)
    .map(
      (r) => `<a class="bn-item" href="#/${r.id}" data-route="${r.id}">
      <span class="bn-ico">${icon(r.icon, 19)}</span>
      <span class="bn-label">${r.short}</span>
      ${r.id === 'tasks' ? '<span class="nav-badge bn-badge" data-badge="tasks"></span>' : ''}
    </a>`
    ).join('');
}

function init() {
  initBuiltinAdapters();
  const sidebarNav = document.getElementById('sidebar-nav');
  const bottomNav = document.getElementById('bottom-nav');
  if (sidebarNav) sidebarNav.innerHTML = navHtml();
  if (bottomNav) bottomNav.innerHTML = bottomNavHtml();
  const versionEl = document.getElementById('app-version');
  if (versionEl) versionEl.textContent = currentVersion();

  subscribe(() => {
    updateBadges();
  });

  window.addEventListener('hashchange', renderRoute);
  window.addEventListener('beforeunload', () => save());

  const menuBtn = document.getElementById('menu-btn');
  if (menuBtn) {
    menuBtn.addEventListener('click', () => document.body.classList.toggle('drawer-open'));
  }
  const scrim = document.getElementById('sidebar-scrim');
  if (scrim) scrim.addEventListener('click', closeDrawer);
  const weekChip = document.getElementById('week-chip');
  if (weekChip) {
    weekChip.addEventListener('click', () => {
      if (location.hash.startsWith('#/schedule')) renderRoute();
      else location.hash = '#/schedule';
    });
  }
  const quickAdd = document.getElementById('quick-add');
  if (quickAdd) {
    quickAdd.addEventListener('click', () => tasks.openTaskModal(null, {}, renderRoute));
  }

  // 对外暴露扩展接口：自定义脚本可注册平台适配器、读写数据
  window.StudyCockpit = {
    version: APP_VERSION,
    getState: () => state,
    registerAdapter,
    getAdapters,
    save,
    refresh: renderRoute,
  };

  renderRoute();
  setTimeout(checkReminders, 1200);
  setInterval(checkReminders, 60000);
  // APK 内自动检查更新：启动时 + 每次切回应用时（网页版始终最新，不需要检查）
  setTimeout(() => autoCheckForUpdate(), 2500);
  window.onAppResume = () => autoCheckForUpdate();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) autoCheckForUpdate();
  });
  setInterval(() => autoCheckForUpdate(), 15 * 60 * 1000);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
