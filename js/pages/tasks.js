import { icon } from '../icons.js';
import { state, createTask, updateTask, deleteTask, toggleTaskDone } from '../store.js';
import {
  esc,
  openModal,
  confirmDialog,
  toast,
  dueMeta,
  isOverdue,
  fmtDueText,
  fmtTimestamp,
  formatBytes,
  truncate,
  uid,
  taskDueValue,
  priorityWeight,
} from '../utils.js';
import { getAdapters, runAdapterSync } from '../adapters.js';

const PRIORITY = {
  high: { label: '高优先级' },
  medium: { label: '中优先级' },
  low: { label: '低优先级' },
};

const STATUS_OPTIONS = [
  { value: 'todo', label: '待办' },
  { value: 'in_progress', label: '进行中' },
  { value: 'done', label: '已完成' },
];

const SOURCE_LABELS = { manual: '手动创建', jw: '教务系统', vip: '维普', course: '课程管理' };

const PLATFORM_BY_ADAPTER = { jw: 'p-jw', vip: 'p-vip', course: 'p-course' };

const filterState = { status: 'all', priority: 'all', query: '' };

function sourceLabel(t) {
  return SOURCE_LABELS[t.source] || t.source || '手动创建';
}

function taskCard(t) {
  const overdue = isOverdue(t);
  const isDone = t.status === 'done';
  const due = dueMeta(t.dueAt, isDone);
  const pr = PRIORITY[t.priority] || PRIORITY.medium;
  const dateText = t.dueAt ? fmtDueText(t.dueAt) : '未设置截止时间';
  const attCount = (t.attachments || []).length;
  return `<article class="task-card prio-${esc(t.priority)} ${overdue ? 'overdue' : ''} ${isDone ? 'done' : ''}" data-task-id="${esc(t.id)}">
    <button class="task-check" data-task-toggle="${esc(t.id)}" aria-label="${isDone ? '恢复为待办' : '标记完成'}" title="${isDone ? '恢复为待办' : '标记完成'}">${icon('check', 14)}</button>
    <div class="task-main" data-task-open="${esc(t.id)}">
      <div class="task-title-row">
        <h4 class="task-title">${esc(t.title)}</h4>
        <span class="prio-badge prio-${esc(t.priority)}">${pr.label}</span>
        <span class="source-badge src-${esc(t.source)}">${esc(sourceLabel(t))}</span>
        ${t.status === 'in_progress' ? '<span class="status-badge in-progress">进行中</span>' : ''}
      </div>
      <div class="task-meta">
        ${t.course ? `<span class="meta-item">${icon('book', 13)} ${esc(t.course)}</span>` : ''}
        <span class="meta-item">${icon('clock', 13)} ${esc(dateText)}</span>
        ${attCount ? `<span class="meta-item">${icon('paperclip', 13)} ${attCount} 个附件</span>` : ''}
        ${t.sourceUrl ? `<span class="meta-item">${icon('link', 13)} 已填写提交入口</span>` : ''}
      </div>
      ${t.description ? `<p class="task-desc">${esc(truncate(t.description, 120))}</p>` : ''}
      ${t.progress > 0 && !isDone ? `<div class="progress-row"><div class="bar"><i style="width:${t.progress}%"></i></div><span class="progress-num">${t.progress}%</span></div>` : ''}
      ${isDone && t.completedAt ? `<div class="task-done-time">${icon('check', 12)} 完成于 ${esc(fmtTimestamp(t.completedAt))} · 已关联至当日记事本</div>` : ''}
    </div>
    <div class="task-side">
      <span class="due-pill tone-${due.tone}">${esc(due.text)}</span>
      ${t.sourceUrl ? `<a class="icon-btn" href="${esc(t.sourceUrl)}" target="_blank" rel="noopener" title="打开提交入口" aria-label="打开提交入口">${icon('external', 15)}</a>` : ''}
      <button class="icon-btn" data-task-edit="${esc(t.id)}" title="编辑任务" aria-label="编辑任务">${icon('edit', 15)}</button>
    </div>
  </article>`;
}

function filterTasks() {
  const q = filterState.query.trim().toLowerCase();
  return state.tasks
    .filter((t) => {
      if (filterState.status === 'pending' && t.status === 'done') return false;
      if (filterState.status === 'in_progress' && t.status !== 'in_progress') return false;
      if (filterState.status === 'done' && t.status !== 'done') return false;
      if (filterState.status === 'overdue' && !isOverdue(t)) return false;
      if (filterState.priority !== 'all' && t.priority !== filterState.priority) return false;
      if (q && !`${t.title} ${t.course} ${t.description} ${t.notes}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => {
      const ad = a.status === 'done' ? 1 : 0;
      const bd = b.status === 'done' ? 1 : 0;
      if (ad !== bd) return ad - bd;
      if (a.status === 'done') return String(b.completedAt || '').localeCompare(String(a.completedAt || ''));
      return taskDueValue(a) - taskDueValue(b) || priorityWeight(b.priority) - priorityWeight(a.priority);
    });
}

export function render(root, ctx) {
  const pending = state.tasks.filter((t) => t.status !== 'done');
  const overdue = pending.filter(isOverdue);
  const inProgress = pending.filter((t) => t.status === 'in_progress');
  const done = state.tasks.filter((t) => t.status === 'done');
  const adapters = getAdapters();

  const page = document.createElement('div');
  page.className = 'page tasks-page';

  const overviewChip = (status, label, count, ico, tone = '') => {
    const active = filterState.status === status;
    return `<button class="overview-chip ${active ? 'active' : ''} ${tone ? `tone-${tone}` : ''}" data-filter-status="${status}">${ico}<span>${label}</span><b>${count}</b></button>`;
  };

  page.innerHTML = `
    <section class="card sync-card">
      <div class="sync-info">
        <div class="card-head"><h3>${icon('sync', 16)} 平台作业同步</h3><span class="pill pill-muted">接口预留 · 可扩展</span></div>
        <p class="muted small">手动创建的任务保存在本机浏览器；平台同步需要学校或平台提供接口与授权。点击下方平台按钮尝试同步，未接入时会给出接入指引，不会替你自动提交作业。</p>
      </div>
      <div class="sync-actions">
        ${adapters.map((a) => `<button class="btn btn-sm" data-sync="${esc(a.id)}">${icon('download', 14)} ${esc(a.name)}</button>`).join('')}
      </div>
    </section>

    <div class="task-overview" id="task-overview">
      ${overviewChip('all', '全部', state.tasks.length, icon('layers', 14))}
      ${overviewChip('pending', '待办', pending.length, icon('tasks', 14))}
      ${overviewChip('in_progress', '进行中', inProgress.length, icon('clock', 14))}
      ${overviewChip('overdue', '已逾期', overdue.length, icon('alert', 14), overdue.length ? 'danger' : '')}
      ${overviewChip('done', '已完成', done.length, icon('check', 14), 'success')}
    </div>

    <div class="card filter-bar">
      <div class="search-box">${icon('search', 15)}<input id="task-search" type="search" placeholder="搜索任务名称 / 课程 / 要求…" value="${esc(filterState.query)}"></div>
      <select id="task-priority" aria-label="按优先级筛选">
        <option value="all" ${filterState.priority === 'all' ? 'selected' : ''}>全部优先级</option>
        <option value="high" ${filterState.priority === 'high' ? 'selected' : ''}>高优先级</option>
        <option value="medium" ${filterState.priority === 'medium' ? 'selected' : ''}>中优先级</option>
        <option value="low" ${filterState.priority === 'low' ? 'selected' : ''}>低优先级</option>
      </select>
      <span class="grow"></span>
      <button class="btn btn-primary" id="new-task-btn">${icon('plus', 16)} 新建任务</button>
    </div>

    <div id="task-list"></div>
  `;

  const listEl = page.querySelector('#task-list');

  const paintList = () => {
    const list = filterTasks();
    if (!list.length) {
      const emptyText =
        state.tasks.length === 0
          ? '还没有任务，点击「新建任务」创建第一项作业或计划'
          : '没有符合当前筛选条件的任务';
      listEl.innerHTML = `<div class="card"><div class="empty-block">${icon('tasks', 28)}<strong>${emptyText}</strong><button class="btn btn-sm btn-primary-soft" data-empty-new>${icon('plus', 14)} 新建任务</button></div></div>`;
      return;
    }
    let html = '';
    let doneHeaderShown = false;
    for (const t of list) {
      if (t.status === 'done' && !doneHeaderShown) {
        html += `<div class="list-divider"><span>已完成 · ${list.filter((x) => x.status === 'done').length}</span></div>`;
        doneHeaderShown = true;
      }
      html += taskCard(t);
    }
    listEl.innerHTML = html;
  };

  paintList();

  const refreshChips = () => {
    page.querySelectorAll('[data-filter-status]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.filterStatus === filterState.status);
    });
  };

  page.addEventListener('click', async (e) => {
    const filterBtn = e.target.closest('[data-filter-status]');
    if (filterBtn) {
      filterState.status = filterBtn.dataset.filterStatus;
      refreshChips();
      paintList();
      return;
    }
    if (e.target.closest('[data-empty-new]')) {
      openTaskModal(null, {}, () => ctx.refresh());
      return;
    }
    const toggle = e.target.closest('[data-task-toggle]');
    if (toggle) {
      e.stopPropagation();
      const res = toggleTaskDone(toggle.dataset.taskToggle);
      if (res) toast(res.done ? `已完成「${res.task.title}」，已同步到今日记事本` : '已恢复为待办', res.done ? 'success' : 'info');
      ctx.refresh();
      return;
    }
    const editBtn = e.target.closest('[data-task-edit]');
    if (editBtn) {
      e.stopPropagation();
      const task = state.tasks.find((t) => t.id === editBtn.dataset.taskEdit);
      if (task) openTaskModal(task, {}, () => ctx.refresh());
      return;
    }
    const open = e.target.closest('[data-task-open]');
    if (open) {
      const task = state.tasks.find((t) => t.id === open.dataset.taskOpen);
      if (task) openTaskModal(task, {}, () => ctx.refresh());
      return;
    }
    const syncBtn = e.target.closest('[data-sync]');
    if (syncBtn) {
      await handleSync(syncBtn.dataset.sync, page, ctx);
    }
  });

  page.querySelector('#task-search').addEventListener('input', (e) => {
    filterState.query = e.target.value;
    paintList();
  });
  page.querySelector('#task-priority').addEventListener('change', (e) => {
    filterState.priority = e.target.value;
    paintList();
  });
  page.querySelector('#new-task-btn').addEventListener('click', () => {
    openTaskModal(null, {}, () => ctx.refresh());
  });

  root.replaceChildren(page);
}

async function handleSync(adapterId, page, ctx) {
  const btn = page.querySelector(`[data-sync="${adapterId}"]`);
  const origHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `${icon('sync', 14)} 同步中…`;
  }
  const adapter = getAdapters().find((a) => a.id === adapterId);
  try {
    const result = await runAdapterSync(adapterId);
    const parts = [];
    if (result.tasksAdded) parts.push(`新增 ${result.tasksAdded} 个任务`);
    if (result.tasksUpdated) parts.push(`更新 ${result.tasksUpdated} 个任务`);
    if (result.coursesAdded) parts.push(`新增 ${result.coursesAdded} 门课程`);
    toast(`${adapter?.name || '平台'} 同步完成${parts.length ? `：${parts.join('，')}` : ''}`, 'success');
    ctx.refresh();
  } catch (err) {
    const platform = state.platforms.find((p) => p.id === PLATFORM_BY_ADAPTER[adapterId] || p.id === adapterId);
    openModal({
      title: `${adapter?.name || '平台'}同步暂不可用`,
      size: 'md',
      body: `<p class="modal-text">${esc(err?.message || String(err))}</p>
        <p class="modal-text muted small">当前版本支持手动创建任务与官方入口跳转；你可以在「系统设置 → 接口与配置」中填写接口地址，并参考扩展适配器示例接入自动同步。</p>`,
      footer: `<button class="btn" data-modal-close>知道了</button>${platform?.url ? `<a class="btn" href="${esc(platform.url)}" target="_blank" rel="noopener">${icon('external', 14)} 打开官方入口</a>` : ''}<button class="btn btn-primary" id="go-settings">${icon('settings', 14)} 前往设置</button>`,
      onMount(wrap, close) {
        wrap.querySelector('#go-settings').addEventListener('click', () => {
          close();
          ctx.navigate('#/settings');
        });
      },
    });
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  }
}

export function openTaskModal(task = null, defaults = {}, onSaved) {
  const data = task || {
    title: '',
    course: '',
    description: '',
    dueAt: defaults.dueAt || '',
    priority: 'medium',
    status: 'todo',
    progress: 0,
    source: 'manual',
    sourceUrl: '',
    attachments: [],
    notes: '',
  };
  const attachments = (data.attachments || []).map((a) => ({ ...a }));
  const courseOptions = [...new Set([...state.courses.map((c) => c.name), data.course].filter(Boolean))];

  const body = `
    <form id="task-form" class="form-grid" autocomplete="off">
      <label class="field span-2"><span>任务名称 <i>*</i></span><input name="title" value="${esc(data.title)}" required maxlength="80" placeholder="如：复变函数第 17 周作业"></label>
      <label class="field"><span>课程名称</span><input name="course" list="task-course-list" value="${esc(data.course)}" maxlength="60" placeholder="选填，可从课表选择">
        <datalist id="task-course-list">${courseOptions.map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      </label>
      <label class="field"><span>截止时间</span><input type="datetime-local" name="dueAt" value="${esc(data.dueAt || '')}"></label>
      <label class="field"><span>优先级</span><select name="priority">${Object.entries(PRIORITY).map(([k, v]) => `<option value="${k}" ${data.priority === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      <label class="field"><span>状态</span><select name="status">${STATUS_OPTIONS.map((s) => `<option value="${s.value}" ${data.status === s.value ? 'selected' : ''}>${s.label}</option>`).join('')}</select></label>
      <label class="field span-2"><span>完成进度 <b id="progress-val">${Number(data.progress) || 0}%</b></span><input type="range" name="progress" min="0" max="100" step="5" value="${Number(data.progress) || 0}"></label>
      <label class="field span-2"><span>提交入口</span><input type="url" name="sourceUrl" value="${esc(data.sourceUrl)}" placeholder="https://… 平台提交链接（选填）"></label>
      <label class="field span-2"><span>详细要求</span><textarea name="description" rows="3" placeholder="作业内容、提交格式、注意事项…">${esc(data.description)}</textarea></label>
      <label class="field span-2"><span>个人备注</span><textarea name="notes" rows="2" placeholder="选填">${esc(data.notes)}</textarea></label>
      <div class="field span-2">
        <span>附件 <small class="muted">（≤ 300KB 的文件随数据保存在本机，更大的文件仅记录名称）</small></span>
        <div class="attach-list" id="attach-list"></div>
        <label class="btn btn-sm attach-pick">${icon('paperclip', 14)} 选择附件<input type="file" id="attach-input" multiple hidden></label>
      </div>
      ${task ? `<div class="span-2 muted small">来源：${esc(sourceLabel(task))}${task.createdAt ? ` · 创建于 ${esc(fmtTimestamp(task.createdAt))}` : ''}</div>` : ''}
    </form>`;

  const footer = `${task ? `<button class="btn btn-ghost-soft" id="task-delete">${icon('trash', 15)} 删除</button>` : ''}<span class="grow"></span><button class="btn" data-modal-close>取消</button><button class="btn btn-primary" id="task-save">${icon('check', 15)} 保存任务</button>`;

  openModal({
    title: task ? '编辑任务' : '新建任务',
    body,
    footer,
    size: 'lg',
    onMount(wrap, close) {
      const form = wrap.querySelector('#task-form');
      const listEl = wrap.querySelector('#attach-list');

      const renderAtt = () => {
        listEl.innerHTML = attachments.length
          ? attachments
              .map(
                (a, i) => `<div class="attach-item">
                  ${icon('paperclip', 13)}
                  ${a.dataUrl ? `<a href="${a.dataUrl}" download="${esc(a.name)}" title="下载附件">${esc(a.name)}</a>` : `<span title="仅记录文件名">${esc(a.name)}</span>`}
                  <small>${formatBytes(a.size)}${a.dataUrl ? '' : ' · 仅记录名称'}</small>
                  <button type="button" class="icon-btn icon-btn-xs" data-att-remove="${i}" title="移除附件" aria-label="移除附件">${icon('close', 12)}</button>
                </div>`
              )
              .join('')
          : `<div class="muted small">暂无附件</div>`;
      };
      renderAtt();

      wrap.querySelector('#attach-input').addEventListener('change', (e) => {
        const files = [...e.target.files];
        if (!files.length) return;
        let pending = files.length;
        files.forEach((file) => {
          const finish = (dataUrl) => {
            attachments.push({ id: uid('a'), name: file.name, size: file.size, type: file.type, dataUrl: dataUrl || '' });
            pending--;
            if (pending === 0) {
              renderAtt();
              e.target.value = '';
            }
          };
          if (file.size <= 300 * 1024) {
            const reader = new FileReader();
            reader.onload = () => finish(String(reader.result || ''));
            reader.onerror = () => finish('');
            reader.readAsDataURL(file);
          } else {
            finish('');
          }
        });
      });

      listEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-att-remove]');
        if (!btn) return;
        attachments.splice(Number(btn.dataset.attRemove), 1);
        renderAtt();
      });

      const progressInput = form.querySelector('[name=progress]');
      const progressVal = wrap.querySelector('#progress-val');
      progressInput.addEventListener('input', () => {
        progressVal.textContent = `${progressInput.value}%`;
      });
      const statusSel = form.querySelector('[name=status]');
      statusSel.addEventListener('change', () => {
        if (statusSel.value === 'done') {
          progressInput.value = 100;
          progressVal.textContent = '100%';
        }
      });

      const submit = () => {
        if (!form.reportValidity()) return;
        const fd = new FormData(form);
        const status = String(fd.get('status') || 'todo');
        let progress = Math.max(0, Math.min(100, Number(fd.get('progress')) || 0));
        if (status === 'done') progress = 100;
        const payload = {
          title: String(fd.get('title') || '').trim(),
          course: String(fd.get('course') || '').trim(),
          dueAt: String(fd.get('dueAt') || ''),
          priority: String(fd.get('priority') || 'medium'),
          status,
          progress,
          description: String(fd.get('description') || '').trim(),
          notes: String(fd.get('notes') || '').trim(),
          sourceUrl: String(fd.get('sourceUrl') || '').trim(),
          attachments: attachments.map((a) => ({ ...a })),
        };
        if (task) {
          const becameDone = status === 'done' && task.status !== 'done';
          updateTask(task.id, payload);
          toast(becameDone ? '任务已完成，并已同步到今日记事本' : '任务已更新', 'success');
        } else {
          createTask(payload);
          toast(status === 'done' ? '任务已创建并完成，已同步到今日记事本' : '任务已创建', 'success');
        }
        close();
        if (onSaved) onSaved();
      };
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submit();
      });
      wrap.querySelector('#task-save').addEventListener('click', submit);
      const delBtn = wrap.querySelector('#task-delete');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: '删除任务',
            message: `确定删除任务「${esc(task.title)}」吗？此操作不可恢复。`,
            confirmText: '删除',
            danger: true,
          });
          if (!ok) return;
          deleteTask(task.id);
          toast('任务已删除', 'success');
          close();
          if (onSaved) onSaved();
        });
      }
    },
  });
}
