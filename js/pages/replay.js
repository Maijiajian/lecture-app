import { icon } from '../icons.js';
import { state } from '../store.js';
import { esc, toast, copyText, openLink } from '../utils.js';
import { SCHOOL_LINKS, REPLAY_URL } from '../school-links.js';
import { isNativeApp } from '../updater.js';

function linkRow(item, { primary = false } = {}) {
  return `<div class="replay-link ${primary ? 'is-primary' : ''}">
    <div class="replay-link-main">
      <strong>${esc(item.name)}</strong>
      <span class="muted small">${esc(item.desc || item.url)}</span>
    </div>
    <div class="form-actions">
      <button type="button" class="btn btn-sm ${primary ? 'btn-primary' : ''}" data-open-link="${esc(item.url)}" data-link-title="${esc(item.name)}">${icon('external', 14)} 打开</button>
      <button type="button" class="btn btn-sm" data-open-browser="${esc(item.url)}" data-link-title="${esc(item.name)}">${icon('globe', 14)} 浏览器</button>
    </div>
  </div>`;
}

export function render(root, ctx) {
  void ctx;
  const page = document.createElement('div');
  page.className = 'page replay-page';

  const replayPlatform = state.platforms.find((p) => p.id === 'p-replay');
  const replayUrl = String(replayPlatform?.url || '').trim() || REPLAY_URL;
  const others = [
    { ...SCHOOL_LINKS.ecourse, desc: '课程资料、作业与通知（ecourse）' },
    { ...SCHOOL_LINKS.jw, desc: '课表查询、考试安排（WebVPN）' },
    { ...SCHOOL_LINKS.webvpn, desc: '校外访问校内系统的统一入口' },
  ];

  page.innerHTML = `
    <section class="card info-banner">
      <div class="info-banner-icon">${icon('video', 22)}</div>
      <div>
        <h3>上课回放</h3>
        <p class="muted small">学校课堂录像回放中心。需要先用统一身份认证（WebVPN）登录，登录状态保存在你的手机上，本应用不会保存任何账号密码。</p>
      </div>
    </section>

    <section class="card replay-hero">
      <div class="replay-hero-main">
        <h3>${icon('video', 16)} 课程录像回放</h3>
        <p class="muted small">按课程列出每节课的录制视频，缺课、没听懂或者复习时可以回看。</p>
        <div class="replay-host">${icon('link', 13)}<span>${esc(replayUrl)}</span></div>
      </div>
      <div class="replay-hero-actions">
        <button type="button" class="btn btn-primary" data-open-link="${esc(replayUrl)}" data-link-title="上课回放">${icon('external', 15)} 打开回放</button>
        ${isNativeApp() ? `<button type="button" class="btn" data-open-browser="${esc(replayUrl)}" data-link-title="上课回放">${icon('globe', 15)} 用浏览器打开</button>` : ''}
        <button type="button" class="btn" data-copy-link="${esc(replayUrl)}">${icon('copy', 15)} 复制链接</button>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <h3>${icon('globe', 16)} 其它学习入口</h3>
        <a class="link" href="#/campus">校园系统 ${icon('chevronRight', 14)}</a>
      </div>
      <div class="replay-links">${others.map((o) => linkRow(o)).join('')}</div>
    </section>

    <section class="card">
      <div class="card-head"><h3>${icon('info', 16)} 使用提示</h3></div>
      <ul class="replay-tips">
        <li>第一次打开会跳到学校统一身份认证页面，用你的学号和密码登录即可（只在学校的页面里输入）。</li>
        <li>APK 内会直接在本应用的网页窗口里打开，登录状态会保留；如果页面显示异常，点「用浏览器打开」。</li>
        <li>回放地址可以在「校园系统 → 上课回放 → 编辑」里改成任意其它入口。</li>
      </ul>
    </section>
  `;

  page.addEventListener('click', async (e) => {
    const open = e.target.closest('[data-open-link]');
    if (open) {
      openLink(open.dataset.openLink, open.dataset.linkTitle || '');
      return;
    }
    const browser = e.target.closest('[data-open-browser]');
    if (browser) {
      openLink(browser.dataset.openBrowser, browser.dataset.linkTitle || '', { browser: true });
      return;
    }
    const copy = e.target.closest('[data-copy-link]');
    if (copy) {
      const ok = await copyText(copy.dataset.copyLink);
      toast(ok ? '回放链接已复制' : '复制失败，请手动复制', ok ? 'success' : 'error');
    }
  });

  root.replaceChildren(page);
}
