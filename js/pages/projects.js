import { icon } from '../icons.js';
import { state, createProject, updateProject, deleteProject } from '../store.js';
import { esc, openModal, confirmDialog, toast, deadlineMeta, uid, truncate } from '../utils.js';

const PROJECT_TYPES = ['比赛', '科研', '课程', '其他'];
const PROJECT_STATUSES = ['规划中', '进行中', '已完成', '暂停'];

const filterState = { status: 'all', type: 'all' };

function projectCard(p) {
  const dl = deadlineMeta(p.deadline, p.status === '已完成');
  return `<article class="project-card card" data-project-id="${esc(p.id)}">
    <header class="project-head">
      <span class="type-badge type-${esc(p.type)}">${esc(p.type)}</span>
      <span class="status-pill status-${esc(p.status)}">${esc(p.status)}</span>
      <span class="grow"></span>
      <button type="button" class="icon-btn icon-btn-sm" data-project-edit="${esc(p.id)}" title="编辑项目" aria-label="编辑项目">${icon('edit', 15)}</button>
      <button type="button" class="icon-btn icon-btn-sm" data-project-delete="${esc(p.id)}" title="删除项目" aria-label="删除项目">${icon('trash', 15)}</button>
    </header>
    <h3 class="project-name">${esc(p.name)}</h3>
    ${p.description ? `<p class="project-desc">${esc(p.description)}</p>` : ''}
    <div class="progress-row"><div class="bar"><i style="width:${p.progress}%"></i></div><span class="progress-num">${p.progress}%</span></div>
    <div class="milestones">
      ${
        p.milestones.length
          ? p.milestones
              .map(
                (m) => `<label class="ms-item ${m.done ? 'done' : ''}">
                  <input type="checkbox" data-ms-toggle="${esc(m.id)}" data-project="${esc(p.id)}" ${m.done ? 'checked' : ''}>
                  <span>${esc(m.title)}</span>
                </label>`
              )
              .join('')
          : `<div class="muted small">暂无里程碑，可在下方添加，用来拆解阶段目标。</div>`
      }
    </div>
    <form class="ms-add" data-ms-add="${esc(p.id)}" autocomplete="off">
      <input type="text" name="title" placeholder="添加里程碑…" maxlength="60">
      <button class="btn btn-xs" type="submit">${icon('plus', 13)} 添加</button>
    </form>
    <footer class="project-foot">
      <span class="due-pill tone-${dl.tone}">${icon('clock', 12)} ${esc(dl.text)}${p.deadline ? ` · ${esc(p.deadline)}` : ''}</span>
      ${p.link ? `<a class="btn btn-xs" href="${esc(p.link)}" target="_blank" rel="noopener">${icon('external', 12)} 项目链接</a>` : ''}
    </footer>
  </article>`;
}

function filteredProjects() {
  return state.projects.filter((p) => {
    if (filterState.status !== 'all' && p.status !== filterState.status) return false;
    if (filterState.type !== 'all' && p.type !== filterState.type) return false;
    return true;
  });
}

export function render(root, ctx) {
  const page = document.createElement('div');
  page.className = 'page projects-page';

  const statusChip = (status, label) =>
    `<button type="button" class="overview-chip ${filterState.status === status ? 'active' : ''}" data-proj-status="${status}"><span>${label}</span><b>${status === 'all' ? state.projects.length : state.projects.filter((p) => p.status === status).length}</b></button>`;

  page.innerHTML = `
    <div class="card projects-toolbar">
      <div class="task-overview">
        ${statusChip('all', '全部')}
        ${PROJECT_STATUSES.map((s) => statusChip(s, s)).join('')}
      </div>
      <span class="grow"></span>
      <select id="proj-type-filter" aria-label="按类型筛选">
        <option value="all" ${filterState.type === 'all' ? 'selected' : ''}>全部类型</option>
        ${PROJECT_TYPES.map((t) => `<option value="${t}" ${filterState.type === t ? 'selected' : ''}>${t}</option>`).join('')}
      </select>
      <button type="button" class="btn btn-primary btn-sm" id="new-project-btn">${icon('plus', 15)} 新建项目</button>
    </div>
    <div class="projects-grid" id="projects-grid"></div>
  `;

  const grid = page.querySelector('#projects-grid');
  const paint = () => {
    const list = filteredProjects();
    grid.innerHTML = list.length
      ? list.map(projectCard).join('')
      : `<div class="card" style="grid-column: 1 / -1"><div class="empty-block">${icon('rocket', 28)}<strong>${state.projects.length ? '没有符合筛选条件的项目' : '还没有项目'}</strong><span>记录比赛、科研或课程项目的进度与里程碑</span><button type="button" class="btn btn-sm btn-primary-soft" id="empty-new-project">${icon('plus', 14)} 新建项目</button></div></div>`;
  };
  paint();

  page.addEventListener('click', async (e) => {
    const statusBtn = e.target.closest('[data-proj-status]');
    if (statusBtn) {
      filterState.status = statusBtn.dataset.projStatus;
      page.querySelectorAll('[data-proj-status]').forEach((b) => b.classList.toggle('active', b.dataset.projStatus === filterState.status));
      paint();
      return;
    }
    if (e.target.closest('#new-project-btn') || e.target.closest('#empty-new-project')) {
      openProjectModal(null, () => ctx.refresh());
      return;
    }
    const editBtn = e.target.closest('[data-project-edit]');
    if (editBtn) {
      const p = state.projects.find((x) => x.id === editBtn.dataset.projectEdit);
      if (p) openProjectModal(p, () => ctx.refresh());
      return;
    }
    const delBtn = e.target.closest('[data-project-delete]');
    if (delBtn) {
      const p = state.projects.find((x) => x.id === delBtn.dataset.projectDelete);
      if (!p) return;
      const ok = await confirmDialog({
        title: '删除项目',
        message: `确定删除项目「${esc(p.name)}」吗？此操作不可恢复。`,
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      deleteProject(p.id);
      toast('项目已删除', 'success');
      ctx.refresh();
    }
  });

  page.addEventListener('change', (e) => {
    const cb = e.target.closest('[data-ms-toggle]');
    if (!cb) return;
    const p = state.projects.find((x) => x.id === cb.dataset.project);
    if (!p) return;
    const milestones = p.milestones.map((m) => (m.id === cb.dataset.msToggle ? { ...m, done: cb.checked } : m));
    updateProject(p.id, { milestones });
    if (cb.checked) toast('里程碑已完成，项目进度已更新', 'success');
    ctx.refresh();
  });

  page.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-ms-add]');
    if (!form) return;
    e.preventDefault();
    const input = form.querySelector('input[name=title]');
    const title = input.value.trim();
    if (!title) return;
    const p = state.projects.find((x) => x.id === form.dataset.msAdd);
    if (!p) return;
    updateProject(p.id, { milestones: [...p.milestones, { id: uid('ms'), title, done: false }] });
    toast('已添加里程碑', 'success');
    ctx.refresh();
  });

  const typeSel = page.querySelector('#proj-type-filter');
  typeSel.addEventListener('change', () => {
    filterState.type = typeSel.value;
    paint();
  });

  root.replaceChildren(page);
}

function openProjectModal(project, onSaved) {
  const data = project || {
    name: '',
    type: '比赛',
    status: '规划中',
    description: '',
    link: '',
    deadline: '',
    milestones: [],
  };
  const milestones = (data.milestones || []).map((m) => ({ ...m }));

  const body = `
    <form id="project-form" class="form-grid" autocomplete="off">
      <label class="field span-2"><span>项目名称 <i>*</i></span><input name="name" value="${esc(data.name)}" required maxlength="80" placeholder="如：全国大学生数学建模竞赛"></label>
      <label class="field"><span>类型</span><select name="type">${PROJECT_TYPES.map((t) => `<option value="${t}" ${data.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="field"><span>状态</span><select name="status">${PROJECT_STATUSES.map((s) => `<option value="${s}" ${data.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <label class="field"><span>截止日期</span><input type="date" name="deadline" value="${esc(data.deadline || '')}"></label>
      <label class="field"><span>项目链接</span><input type="url" name="link" value="${esc(data.link || '')}" placeholder="https://…（选填）"></label>
      <label class="field span-2"><span>项目描述</span><textarea name="description" rows="2" placeholder="目标、分工、备注…">${esc(data.description || '')}</textarea></label>
      <div class="field span-2">
        <span>里程碑 <small class="muted">（有里程碑时，进度按已完成比例自动计算）</small></span>
        <div class="ms-editor" id="ms-editor"></div>
        <button type="button" class="btn btn-sm" id="ms-add-btn" style="align-self:flex-start">${icon('plus', 14)} 添加里程碑</button>
      </div>
    </form>`;

  openModal({
    title: project ? '编辑项目' : '新建项目',
    body,
    size: 'lg',
    footer: `${project ? `<button class="btn btn-ghost-soft" id="project-delete">${icon('trash', 15)} 删除</button>` : ''}<span class="grow"></span><button class="btn" data-modal-close>取消</button><button class="btn btn-primary" id="project-save">${icon('check', 15)} 保存项目</button>`,
    onMount(wrap, close) {
      const editor = wrap.querySelector('#ms-editor');
      const renderMs = () => {
        editor.innerHTML = milestones.length
          ? milestones
              .map(
                (m, i) => `<div class="ms-edit-row">
                  <input type="text" value="${esc(m.title)}" data-ms-title="${i}" placeholder="里程碑内容" maxlength="60">
                  <button type="button" class="icon-btn icon-btn-sm" data-ms-remove="${i}" title="移除里程碑" aria-label="移除里程碑">${icon('close', 14)}</button>
                </div>`
              )
              .join('')
          : `<div class="muted small">暂无里程碑</div>`;
      };
      renderMs();

      editor.addEventListener('input', (e) => {
        const input = e.target.closest('[data-ms-title]');
        if (input) milestones[Number(input.dataset.msTitle)].title = input.value;
      });
      editor.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-ms-remove]');
        if (!btn) return;
        milestones.splice(Number(btn.dataset.msRemove), 1);
        renderMs();
      });
      wrap.querySelector('#ms-add-btn').addEventListener('click', () => {
        milestones.push({ id: uid('ms'), title: '', done: false });
        renderMs();
        const inputs = editor.querySelectorAll('[data-ms-title]');
        const last = inputs[inputs.length - 1];
        if (last) last.focus();
      });

      const form = wrap.querySelector('#project-form');
      const submit = () => {
        if (!form.reportValidity()) return;
        const fd = new FormData(form);
        const cleanMs = milestones
          .map((m) => ({ ...m, title: String(m.title || '').trim() }))
          .filter((m) => m.title);
        const payload = {
          name: String(fd.get('name') || '').trim(),
          type: String(fd.get('type') || '其他'),
          status: String(fd.get('status') || '规划中'),
          deadline: String(fd.get('deadline') || ''),
          link: String(fd.get('link') || '').trim(),
          description: String(fd.get('description') || '').trim(),
          milestones: cleanMs,
          progress: cleanMs.length ? undefined : project?.progress ?? 0,
        };
        if (project) {
          updateProject(project.id, payload);
          toast('项目已更新', 'success');
        } else {
          createProject(payload);
          toast('项目已创建', 'success');
        }
        close();
        if (onSaved) onSaved();
      };
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submit();
      });
      wrap.querySelector('#project-save').addEventListener('click', submit);
      const delBtn = wrap.querySelector('#project-delete');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: '删除项目',
            message: `确定删除项目「${esc(project.name)}」吗？此操作不可恢复。`,
            confirmText: '删除',
            danger: true,
          });
          if (!ok) return;
          deleteProject(project.id);
          toast('项目已删除', 'success');
          close();
          if (onSaved) onSaved();
        });
      }
    },
  });
}
