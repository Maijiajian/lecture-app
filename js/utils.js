import { icon } from './icons.js';
import { WEEKDAY_FULL, parseLocalDateTime, diffDays, startOfDay } from './schedule-logic.js';

export function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function debounce(fn, ms = 300) {
  let timer = null;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, ms);
  };
  wrapped.flush = (...args) => {
    clearTimeout(timer);
    timer = null;
    fn(...args);
  };
  wrapped.cancel = () => clearTimeout(timer);
  return wrapped;
}

export function truncate(str, n = 100) {
  const s = String(str ?? '');
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function hhmm(d = new Date()) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function toast(message, type = 'info', duration = 3200) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  const icoName = type === 'success' ? 'check' : type === 'error' ? 'alert' : type === 'warning' ? 'clock' : 'sparkles';
  el.innerHTML = `${icon(icoName, 16)}<span>${esc(message)}</span>`;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 260);
  }, duration);
}

export function openModal({ title, body = '', footer = '', size = 'md', onMount, onClose } = {}) {
  const root = document.getElementById('modal-root');
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal modal-${size}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h3>${esc(title || '')}</h3>
        <button type="button" class="icon-btn" data-modal-close aria-label="关闭">${icon('close', 18)}</button>
      </div>
      <div class="modal-body" data-modal-body></div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  const bodyEl = wrap.querySelector('[data-modal-body]');
  if (body instanceof Node) bodyEl.appendChild(body);
  else bodyEl.innerHTML = body;
  root.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));

  let closed = false;
  const onKey = (e) => {
    if (e.key === 'Escape' && root.lastElementChild === wrap) close();
  };
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    wrap.classList.remove('open');
    setTimeout(() => wrap.remove(), 180);
    if (onClose) onClose();
  }
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('mousedown', (e) => {
    if (e.target === wrap) close();
  });
  wrap.addEventListener('click', (e) => {
    if (e.target.closest('[data-modal-close]')) close();
  });
  if (onMount) onMount(wrap, close);
  const first = wrap.querySelector(
    '.modal-body input:not([type=hidden]):not([type=checkbox]):not([type=radio]), .modal-body textarea, .modal-body select'
  );
  if (first) setTimeout(() => first.focus(), 80);
  return { el: wrap, close };
}

export function confirmDialog({ title = '请确认', message = '', confirmText = '确定', cancelText = '取消', danger = false } = {}) {
  return new Promise((resolve) => {
    let result = false;
    openModal({
      title,
      size: 'sm',
      body: `<p class="modal-text">${message}</p>`,
      footer: `<button class="btn" data-modal-close>${esc(cancelText)}</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm>${esc(confirmText)}</button>`,
      onMount(wrap, close) {
        wrap.querySelector('[data-confirm]').addEventListener('click', () => {
          result = true;
          close();
        });
      },
      onClose() {
        resolve(result);
      },
    });
  });
}

function fallbackCopy(value) {
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function copyText(text) {
  const value = String(text ?? '');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(value).then(() => true).catch(() => fallbackCopy(value));
  }
  return Promise.resolve(fallbackCopy(value));
}

export function downloadFile(filename, content, mime = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function dueMeta(dueAt, done = false) {
  if (done) return { text: '已完成', tone: 'success' };
  if (!dueAt) return { text: '无截止时间', tone: 'neutral' };
  const d = parseLocalDateTime(dueAt);
  if (!d) return { text: '时间无效', tone: 'neutral' };
  const now = new Date();
  const diffMs = d.getTime() - now.getTime();
  if (diffMs < 0) {
    const hours = Math.floor(-diffMs / 3600000);
    if (hours < 1) return { text: '刚刚逾期', tone: 'danger' };
    if (hours < 24) return { text: `已逾期 ${hours} 小时`, tone: 'danger' };
    return { text: `已逾期 ${Math.floor(hours / 24)} 天`, tone: 'danger' };
  }
  const dayDiff = diffDays(startOfDay(now), startOfDay(d));
  const hours = diffMs / 3600000;
  if (dayDiff === 0) {
    if (hours < 1) return { text: `今天截止 · 剩 ${Math.max(1, Math.round(diffMs / 60000))} 分钟`, tone: 'warning' };
    return { text: `今天截止 · 剩 ${Math.round(hours)} 小时`, tone: 'warning' };
  }
  if (dayDiff === 1) return { text: '明天截止', tone: hours <= 24 ? 'warning' : 'neutral' };
  return { text: `${dayDiff} 天后截止`, tone: dayDiff <= 3 ? 'warning' : 'neutral' };
}

export function isOverdue(task) {
  if (!task || task.status === 'done' || !task.dueAt) return false;
  const d = parseLocalDateTime(task.dueAt);
  return !!d && d.getTime() < Date.now();
}

export function taskDueValue(task) {
  const d = parseLocalDateTime(task?.dueAt);
  return d ? d.getTime() : Number.MAX_SAFE_INTEGER;
}

export function priorityWeight(p) {
  return p === 'high' ? 3 : p === 'low' ? 1 : 2;
}

export function fmtDueText(dueAt) {
  const d = parseLocalDateTime(dueAt);
  if (!d) return '未设置';
  return `${d.getMonth() + 1}月${d.getDate()}日 ${WEEKDAY_FULL[d.getDay()]} ${hhmm(d)}`;
}

export function fmtTimestamp(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${hhmm(d)}`;
}

export function fmtDateCN(d) {
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${WEEKDAY_FULL[d.getDay()]}`;
}

export function deadlineMeta(dateStr, done = false) {
  if (done) return { text: '已完成', tone: 'success' };
  const d = parseLocalDateTime(dateStr);
  if (!d) return { text: '未设置截止日期', tone: 'neutral' };
  const diff = diffDays(startOfDay(new Date()), startOfDay(d));
  if (diff < 0) return { text: `已截止 ${-diff} 天`, tone: 'danger' };
  if (diff === 0) return { text: '今天截止', tone: 'warning' };
  return { text: `距截止 ${diff} 天`, tone: diff <= 7 ? 'warning' : 'neutral' };
}

export function getGreeting(hour = new Date().getHours()) {
  if (hour < 6) return '夜深了';
  if (hour < 12) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

export function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

// 打开站外链接：APK 内优先用应用内网页打开（登录状态可以保留），网页版直接新标签页打开
export function openLink(url, title = '', { browser = false } = {}) {
  const target = String(url || '').trim();
  if (!target) return;
  const bridge = typeof window !== 'undefined' && window.AndroidApp ? window.AndroidApp : null;
  if (bridge && typeof bridge.openInApp === 'function' && !browser) {
    bridge.openInApp(target, String(title || ''));
    return;
  }
  if (bridge && typeof bridge.openExternal === 'function') {
    bridge.openExternal(target);
    return;
  }
  window.open(target, '_blank', 'noopener');
}
