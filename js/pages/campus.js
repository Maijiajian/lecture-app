import { icon } from '../icons.js';
import { state, savePlatform, deletePlatform } from '../store.js';
import { esc, openModal, confirmDialog, toast, copyText, hostOf } from '../utils.js';
import { getAdapters, isAdapterConfigured } from '../adapters.js';
import { openJwImportModal } from '../jw-import.js';

const PLATFORM_CATS = ['WebVPN', '教务', '作业', '课程', '其他'];
const PLATFORM_COLORS = ['blue', 'cyan', 'violet', 'amber', 'green', 'rose'];
const LOGO_BG = {
  blue: 'linear-gradient(135deg, #4f8ef7, #2f6fe4)',
  cyan: 'linear-gradient(135deg, #22d3ee, #0e8fb0)',
  violet: 'linear-gradient(135deg, #9b7bf7, #7a5cf0)',
  amber: 'linear-gradient(135deg, #e0b56d, #c9974a)',
  green: 'linear-gradient(135deg, #34d399, #0f9f7a)',
  rose: 'linear-gradient(135deg, #f0648a, #d6456c)',
};

function platformCard(p) {
  const configured = !!String(p.url || '').trim();
  const host = hostOf(p.url);
  const letter = (p.name || '?').trim().charAt(0) || '?';
  return `<article class="platform-card card" data-platform-id="${esc(p.id)}">
    <div class="platform-top">
      <div class="platform-logo logo-${esc(p.color || 'blue')}">${esc(letter)}</div>
      <div class="platform-title">
        <h3>${esc(p.name)}</h3>
        <div class="platform-sub">
          <span class="type-badge">${esc(p.category || '其他')}</span>
          <span class="pill ${configured ? 'pill-success' : 'pill-muted'}">${configured ? '入口已配置' : '待配置地址'}</span>
        </div>
      </div>
    </div>
    <p class="platform-desc">${esc(p.description || '暂无描述')}</p>
    <div class="platform-url" title="${esc(p.url)}">
      ${configured ? `${icon('link', 13)}<span>${esc(host || p.url)}</span>` : `${icon('alert', 13)}<span>未填写入口地址，点击编辑补充</span>`}
    </div>
    <div class="platform-actions">
      ${
        configured
          ? `<a class="btn btn-primary btn-sm" href="${esc(p.url)}" target="_blank" rel="noopener">${icon('external', 14)} 打开入口</a>
             <button type="button" class="btn btn-sm" data-copy-url="${esc(p.id)}">${icon('copy', 14)} 复制链接</button>`
          : ''
      }
      ${p.id === 'p-jw' || p.category === '教务' ? `<button type="button" class="btn btn-sm btn-primary-soft" data-jw-import>${icon('upload', 14)} 导入课表</button>` : ''}
      <span class="grow"></span>
      <button type="button" class="icon-btn icon-btn-sm" data-platform-edit="${esc(p.id)}" title="编辑平台" aria-label="编辑平台">${icon('edit', 15)}</button>
      <button type="button" class="icon-btn icon-btn-sm" data-platform-delete="${esc(p.id)}" title="删除平台" aria-label="删除平台">${icon('trash', 15)}</button>
    </div>
  </article>`;
}

export function render(root, ctx) {
  const page = document.createElement('div');
  page.className = 'page campus-page';
  const adapters = getAdapters();

  page.innerHTML = `
    <section class="card info-banner">
      <div class="info-banner-icon">${icon('shield', 22)}</div>
      <div>
        <h3>校园平台统一入口</h3>
        <p class="muted small">课表与记事保存在浏览器本地，离线也能查看；最新作业需要联网并登录对应平台获取。账号密码只在你访问官方平台时输入，本网站不会保存任何登录凭据，也不会替你自动提交论文或作业。</p>
      </div>
    </section>

    <div class="card-head" style="margin-bottom: -6px">
      <h3>${icon('globe', 16)} 平台入口管理</h3>
      <button type="button" class="btn btn-primary btn-sm" id="add-platform-btn">${icon('plus', 15)} 添加平台</button>
    </div>

    <div class="platforms-grid">
      ${state.platforms.map(platformCard).join('')}
    </div>

    <section class="card">
      <div class="card-head">
        <h3>${icon('sync', 16)} 自动同步能力</h3>
        <a class="link" href="#/settings">配置接口与扩展 ${icon('chevronRight', 14)}</a>
      </div>
      <div class="adapter-list">
        ${adapters
          .map(
            (a) => `<div class="adapter-row">
              <div>
                <strong>${esc(a.name)}</strong>
                <div class="chip-row">${(a.capabilities || []).map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div>
              </div>
              <span class="pill ${isAdapterConfigured(a.id) ? 'pill-success' : 'pill-muted'}">${isAdapterConfigured(a.id) ? '接口已配置' : '接口预留'}</span>
            </div>`
          )
          .join('')}
      </div>
    </section>
  `;

  page.addEventListener('click', async (e) => {
    if (e.target.closest('#add-platform-btn')) {
      openPlatformModal(null, () => ctx.refresh());
      return;
    }
    if (e.target.closest('[data-jw-import]')) {
      openJwImportModal({ onDone: () => ctx.navigate('#/schedule') });
      return;
    }
    const copyBtn = e.target.closest('[data-copy-url]');
    if (copyBtn) {
      const p = state.platforms.find((x) => x.id === copyBtn.dataset.copyUrl);
      if (p) {
        const ok = await copyText(p.url);
        toast(ok ? '链接已复制到剪贴板' : '复制失败，请手动复制', ok ? 'success' : 'error');
      }
      return;
    }
    const editBtn = e.target.closest('[data-platform-edit]');
    if (editBtn) {
      const p = state.platforms.find((x) => x.id === editBtn.dataset.platformEdit);
      if (p) openPlatformModal(p, () => ctx.refresh());
      return;
    }
    const delBtn = e.target.closest('[data-platform-delete]');
    if (delBtn) {
      const p = state.platforms.find((x) => x.id === delBtn.dataset.platformDelete);
      if (!p) return;
      const ok = await confirmDialog({
        title: '删除平台入口',
        message: `确定删除「${esc(p.name)}」入口吗？只删除本地保存的链接，不影响官方平台。`,
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      deletePlatform(p.id);
      toast('平台入口已删除', 'success');
      ctx.refresh();
    }
  });

  root.replaceChildren(page);
}

function openPlatformModal(platform, onSaved) {
  const data = platform || {
    id: null,
    name: '',
    category: '教务',
    color: 'blue',
    url: '',
    description: '',
  };
  const body = `
    <form id="platform-form" class="form-grid" autocomplete="off">
      <label class="field span-2"><span>平台名称 <i>*</i></span><input name="name" value="${esc(data.name)}" required maxlength="40" placeholder="如：教务管理系统"></label>
      <label class="field"><span>分类</span><select name="category">${PLATFORM_CATS.map((c) => `<option value="${c}" ${data.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <div class="field">
        <span>图标颜色</span>
        <div class="swatches">
          ${PLATFORM_COLORS.map(
            (c) => `<label class="swatch" title="${c}"><input type="radio" name="color" value="${c}" ${data.color === c ? 'checked' : ''}><span style="--sw:${LOGO_BG[c]}"></span></label>`
          ).join('')}
        </div>
      </div>
      <label class="field span-2"><span>入口地址</span><input type="url" name="url" value="${esc(data.url)}" placeholder="https://…（可稍后补充）"></label>
      <label class="field span-2"><span>描述</span><textarea name="description" rows="2" placeholder="这个平台用来做什么">${esc(data.description)}</textarea></label>
      <div class="span-2 muted small">提示：请只填写官方平台地址；登录与提交在你点击「打开入口」后的官方页面中完成。</div>
    </form>`;

  openModal({
    title: platform ? '编辑平台入口' : '添加平台入口',
    body,
    size: 'md',
    footer: `${platform ? `<button class="btn btn-ghost-soft" id="platform-delete">${icon('trash', 15)} 删除</button>` : ''}<span class="grow"></span><button class="btn" data-modal-close>取消</button><button class="btn btn-primary" id="platform-save">${icon('check', 15)} 保存</button>`,
    onMount(wrap, close) {
      const form = wrap.querySelector('#platform-form');
      const submit = () => {
        if (!form.reportValidity()) return;
        const fd = new FormData(form);
        const payload = {
          id: platform?.id,
          name: String(fd.get('name') || '').trim(),
          category: String(fd.get('category') || '其他'),
          color: String(fd.get('color') || 'blue'),
          url: String(fd.get('url') || '').trim(),
          description: String(fd.get('description') || '').trim(),
        };
        savePlatform(payload);
        toast(platform ? '平台入口已更新' : '平台入口已添加', 'success');
        close();
        if (onSaved) onSaved();
      };
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submit();
      });
      wrap.querySelector('#platform-save').addEventListener('click', submit);
      const delBtn = wrap.querySelector('#platform-delete');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: '删除平台入口',
            message: `确定删除「${esc(platform.name)}」入口吗？`,
            confirmText: '删除',
            danger: true,
          });
          if (!ok) return;
          deletePlatform(platform.id);
          toast('平台入口已删除', 'success');
          close();
          if (onSaved) onSaved();
        });
      }
    },
  });
}
