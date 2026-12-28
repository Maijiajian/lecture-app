import { icon } from '../icons.js';
import { state, save, emit, getNote, noteHasContent, createTask } from '../store.js';
import { getSessionsForDate } from '../semester-logic.js';
import { esc, toast, debounce, hhmm, fmtDateCN, fmtTimestamp, truncate, openModal, downloadFile, copyText } from '../utils.js';
import {
  fmtYMD,
  parseYMD,
  addDays,
  getWeekInfo,
  clampWeek,
  getWeekday,
  getWeekDates,
  fmtMD,
  WEEKDAY_NAMES,
  getCoursesForDay,
  parityLabel,
} from '../schedule-logic.js';
import {
  buildDayMarkdown,
  buildWeekMarkdown,
  buildAllNotesMarkdown,
  contentNoteDates,
  weekHasContent,
} from '../notebook-export.js';

let selectedDate = null;
let calCursor = null; // 'YYYY-MM'

const NOTE_SECTIONS = [
  { field: 'done', label: '今日完成了什么', ico: 'check', placeholder: '写下今天完成的事情，给一天一个交代…', rows: 4 },
  { field: 'study', label: '今日学习了什么', ico: 'book', placeholder: '知识点、方法、收获…', rows: 4 },
  { field: 'problem', label: '遇到了什么问题', ico: 'alert', placeholder: '卡住的地方，明天如何解决…', rows: 3 },
  { field: 'plan', label: '明天准备做什么', ico: 'flag', placeholder: '每行写一条计划，可一键转为待办任务…', rows: 3 },
  { field: 'progress', label: '项目进度', ico: 'chart', placeholder: '比赛 / 科研项目推进到哪一步了…', rows: 3 },
  { field: 'misc', label: '随手记录', ico: 'edit', placeholder: '灵感、心情、杂事…', rows: 3 },
];

function monthKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function resolveSelected(query) {
  const today = fmtYMD(new Date());
  const q = query.get('date');
  const next = q && parseYMD(q) ? q : selectedDate || today;
  if (next !== selectedDate) {
    selectedDate = next;
    calCursor = monthKey(parseYMD(next));
  }
  if (!calCursor) calCursor = monthKey(parseYMD(selectedDate));
  return selectedDate;
}

function buildCalendar() {
  const [y, m] = calCursor.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const daysInMonth = new Date(y, m, 0).getDate();
  const prevDays = new Date(y, m - 1, 0).getDate();
  const leading = getWeekday(first) - 1;
  const totalCells = Math.ceil((leading + daysInMonth) / 7) * 7;
  const todayStr = fmtYMD(new Date());
  const cells = [];
  for (let i = 0; i < totalCells; i++) {
    let date;
    let other = false;
    if (i < leading) {
      date = new Date(y, m - 2, prevDays - leading + i + 1);
      other = true;
    } else if (i < leading + daysInMonth) {
      date = new Date(y, m - 1, i - leading + 1);
    } else {
      date = new Date(y, m, i - leading - daysInMonth + 1);
      other = true;
    }
    const dateStr = fmtYMD(date);
    const note = getNote(dateStr);
    const hasTask = state.tasks.some((t) => t.status !== 'done' && t.dueAt && t.dueAt.slice(0, 10) === dateStr);
    cells.push({
      dateStr,
      dayNum: date.getDate(),
      other,
      isToday: dateStr === todayStr,
      selected: dateStr === selectedDate,
      hasNote: noteHasContent(note),
      hasTask,
    });
  }
  const html = cells
    .map(
      (c) => `<button type="button" class="cal-day ${c.other ? 'other' : ''} ${c.isToday ? 'today' : ''} ${c.selected ? 'selected' : ''}" data-cal-date="${c.dateStr}" title="${c.dateStr}" aria-label="${c.dateStr}">
        <span>${c.dayNum}</span>
        ${c.hasNote ? '<i class="dot-note"></i>' : ''}
        ${c.hasTask ? '<i class="dot-task"></i>' : ''}
      </button>`
    )
    .join('');
  return `
    <div class="cal-head">
      <button type="button" class="icon-btn icon-btn-sm" data-cal-nav="-1" aria-label="上个月">${icon('chevronLeft', 16)}</button>
      <strong>${y} 年 ${m} 月</strong>
      <button type="button" class="icon-btn icon-btn-sm" data-cal-nav="1" aria-label="下个月">${icon('chevronRight', 16)}</button>
    </div>
    <div class="cal-grid">
      ${WEEKDAY_NAMES.map((n) => `<span class="cal-wd">${n[1]}</span>`).join('')}
      ${html}
    </div>
    <div class="cal-legend">
      <span><i class="dot-note"></i>有记事</span>
      <span><i class="dot-task"></i>有任务截止</span>
    </div>
    <button type="button" class="btn btn-sm btn-block" data-cal-today>${icon('today', 14)} 回到今天</button>`;
}

function buildHtml() {
  const settings = state.settings;
  const d = parseYMD(selectedDate);
  const now = new Date();
  const todayStr = fmtYMD(now);
  const info = getWeekInfo(d, settings.semesterStart, settings.totalWeeks);
  const week = clampWeek(info.week, settings.totalWeeks);
  const note = getNote(selectedDate);
  const courses = getSessionsForDate({
    courses: state.courses,
    week,
    dateStr: selectedDate,
    holidays: state.holidays,
    includeInactive: false,
  });
  const tasksDue = state.tasks.filter((t) => t.dueAt && t.dueAt.slice(0, 10) === selectedDate);
  const completedTasks = state.tasks.filter((t) => {
    if (!t.completedAt) return false;
    const cd = new Date(t.completedAt);
    return !Number.isNaN(cd.getTime()) && fmtYMD(cd) === selectedDate;
  });
  const parityText = info.inSemester ? `第 ${week} 周 · ${parityLabel(week)}` : info.beforeSemester ? '开学前' : '假期中';

  const sectionHtml = (s) => `
    <div class="note-section" data-section="${s.field}">
      <div class="note-section-head"><span class="ico">${icon(s.ico, 15)}</span>${s.label}</div>
      <textarea data-note-field="${s.field}" rows="${s.rows}" placeholder="${s.placeholder}">${esc(note?.[s.field] || '')}</textarea>
    </div>`;

  return `
    <div class="note-toolbar">
      <div class="date-nav">
        <button type="button" class="btn btn-sm" data-date-step="-1">${icon('chevronLeft', 14)} 前一天</button>
        <input type="date" id="note-date-input" value="${selectedDate}" aria-label="选择日期">
        <button type="button" class="btn btn-sm" data-date-step="1">后一天 ${icon('chevronRight', 14)}</button>
        ${selectedDate !== todayStr ? `<button type="button" class="btn btn-sm btn-primary-soft" data-go-today>今天</button>` : `<span class="chip chip-accent">${icon('today', 13)} 今天</span>`}
      </div>
      <div class="date-nav">
        <span class="save-indicator" id="save-indicator">${note?.updatedAt ? `上次保存 ${fmtTimestamp(note.updatedAt).slice(11)}` : '自动保存已开启'}</span>
        <button type="button" class="btn btn-sm btn-primary-soft" id="export-note-btn">${icon('download', 14)} 导出记事</button>
      </div>
    </div>

    <div class="notebook-layout">
      <aside class="card calendar-card" id="calendar-card">${buildCalendar()}</aside>
      <section class="card note-editor">
        <header class="note-head">
          <div>
            <h3>${esc(fmtDateCN(d))}</h3>
            <div class="muted small">${parityText} · ${esc(settings.campus || '校区未设置')}</div>
          </div>
        </header>
        ${
          courses.length || tasksDue.length
            ? `<div class="note-context">
                ${courses.length ? `<div class="ctx-row"><span class="ctx-label">当日课程</span><div class="chip-row">${courses.map((c) => `<span class="chip">${esc(c.name)} · 第${c.startPeriod}${c.endPeriod > c.startPeriod ? `-${c.endPeriod}` : ''}节</span>`).join('')}</div></div>` : ''}
                ${tasksDue.length ? `<div class="ctx-row"><span class="ctx-label">当日截止</span><div class="chip-row">${tasksDue.map((t) => `<a class="chip ${t.status === 'done' ? 'chip-done' : ''}" href="#/tasks">${esc(truncate(t.title, 24))}</a>`).join('')}</div></div>` : ''}
              </div>`
            : ''
        }
        <div class="note-sections">
          ${sectionHtml(NOTE_SECTIONS[0])}
          ${sectionHtml(NOTE_SECTIONS[1])}
          ${sectionHtml(NOTE_SECTIONS[2])}
          ${sectionHtml(NOTE_SECTIONS[3])}
          <div id="plan-lines" class="plan-lines"></div>
          ${sectionHtml(NOTE_SECTIONS[4])}
          ${sectionHtml(NOTE_SECTIONS[5])}
        </div>
        ${
          completedTasks.length
            ? `<div class="note-links"><div class="ctx-row"><span class="ctx-label">${icon('check', 13)} 当日完成</span><div class="chip-row">${completedTasks.map((t) => `<span class="chip chip-success">${esc(truncate(t.title, 26))}</span>`).join('')}</div></div></div>`
            : ''
        }
      </section>
    </div>`;
}

function autoGrow(ta) {
  ta.style.height = 'auto';
  ta.style.height = `${Math.max(66, ta.scrollHeight + 2)}px`;
}

function renderPlanLines(wrap) {
  const planTa = wrap.querySelector('[data-note-field="plan"]');
  const el = wrap.querySelector('#plan-lines');
  if (!planTa || !el) return;
  const lines = planTa.value
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!lines.length) {
    el.innerHTML = `<div class="muted small plan-hint">在上方每行写一条计划，即可一键转为待办任务（截止时间为次日 23:59）。</div>`;
    return;
  }
  const note = getNote(selectedDate);
  el.innerHTML = lines
    .map((line, i) => {
      const converted = (note?.convertedLines || []).find(
        (c) => c.text === line && state.tasks.some((t) => t.id === c.taskId)
      );
      return `<div class="plan-line">
        <span class="plan-text">${esc(line)}</span>
        ${
          converted
            ? `<span class="pill pill-success">${icon('check', 12)} 已转为待办</span>`
            : `<button type="button" class="btn btn-xs" data-convert-line="${i}">${icon('plus', 12)} 转为待办</button>`
        }
      </div>`;
    })
    .join('');
}

export function render(root, ctx) {
  resolveSelected(ctx.query);
  const page = document.createElement('div');
  page.className = 'page notebook-page';
  root.replaceChildren(page);

  const paint = () => {
    const wrap = document.createElement('div');
    wrap.className = 'page-inner';
    wrap.style.display = 'flex';
    wrap.style.flexDirection = 'column';
    wrap.style.gap = '18px';
    wrap.innerHTML = buildHtml();
    page.replaceChildren(wrap);
    bind(wrap);
  };

  const goDate = (dateStr) => {
    if (!dateStr) return;
    const valid = parseYMD(dateStr);
    if (!valid) return;
    ctx.navigate(`#/notebook?date=${fmtYMD(valid)}`);
  };

  const bind = (wrap) => {
    const saveIndicator = wrap.querySelector('#save-indicator');

    const persist = debounce(() => {
      save();
      if (saveIndicator) {
        saveIndicator.classList.remove('saving');
        saveIndicator.textContent = `已自动保存 · ${hhmm()}`;
      }
    }, 450);

    wrap.querySelectorAll('[data-note-field]').forEach((ta) => {
      autoGrow(ta);
      ta.addEventListener('input', () => {
        const note = getNote(selectedDate, true);
        note[ta.dataset.noteField] = ta.value;
        note.updatedAt = new Date().toISOString();
        if (saveIndicator) {
          saveIndicator.textContent = '正在保存…';
          saveIndicator.classList.add('saving');
        }
        autoGrow(ta);
        if (ta.dataset.noteField === 'plan') renderPlanLines(wrap);
        persist();
        emit();
      });
    });
    renderPlanLines(wrap);

    wrap.addEventListener('click', (e) => {
      const step = e.target.closest('[data-date-step]');
      if (step) {
        persist.flush();
        const base = parseYMD(selectedDate) || new Date();
        goDate(fmtYMD(addDays(base, Number(step.dataset.dateStep))));
        return;
      }
      if (e.target.closest('[data-go-today]')) {
        persist.flush();
        goDate(fmtYMD(new Date()));
        return;
      }
      const calDate = e.target.closest('[data-cal-date]');
      if (calDate) {
        persist.flush();
        goDate(calDate.dataset.calDate);
        return;
      }
      const calNav = e.target.closest('[data-cal-nav]');
      if (calNav) {
        persist.flush();
        const [y, m] = calCursor.split('-').map(Number);
        const next = new Date(y, m - 1 + Number(calNav.dataset.calNav), 1);
        calCursor = monthKey(next);
        paint();
        return;
      }
      if (e.target.closest('[data-cal-today]')) {
        persist.flush();
        goDate(fmtYMD(new Date()));
        return;
      }
      if (e.target.closest('#export-note-btn')) {
        persist.flush();
        openExportModal(selectedDate);
        return;
      }
      const convertBtn = e.target.closest('[data-convert-line]');
      if (convertBtn) {
        persist.flush();
        const lines = wrap
          .querySelector('[data-note-field="plan"]')
          .value.split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
        const text = lines[Number(convertBtn.dataset.convertLine)];
        if (!text) return;
        const note = getNote(selectedDate, true);
        const tomorrow = addDays(parseYMD(selectedDate) || new Date(), 1);
        const task = createTask({
          title: text,
          dueAt: `${fmtYMD(tomorrow)}T23:59`,
          priority: 'medium',
          description: `来自 ${selectedDate} 每日记事本「明天准备做什么」`,
        });
        note.convertedLines.push({ text, taskId: task.id, createdAt: new Date().toISOString() });
        note.updatedAt = new Date().toISOString();
        save();
        emit();
        renderPlanLines(wrap);
        toast('已创建待办任务，截止明天 23:59', 'success');
        return;
      }
    });

    wrap.querySelector('#note-date-input').addEventListener('change', (e) => {
      persist.flush();
      goDate(e.target.value);
    });
  };

  paint();
}

function openExportModal(dateStr) {
  const settings = state.settings;
  const d = parseYMD(dateStr);
  const info = getWeekInfo(d, settings.semesterStart, settings.totalWeeks);
  const week = clampWeek(info.week, settings.totalWeeks);
  const weekDates = getWeekDates(settings.semesterStart, week);
  const weekRange = `${fmtMD(weekDates[0])} – ${fmtMD(weekDates[6])}`;
  const noteDays = contentNoteDates().length;
  const todayStr = fmtYMD(new Date());

  const body = `
    <div class="export-options">
      <button type="button" class="export-option" data-export="day">
        ${icon('notebook', 18)}
        <span><strong>当日记事 · ${esc(fmtDateCN(d))}</strong><small>Markdown，含当日课程与完成的任务</small></span>
      </button>
      <button type="button" class="export-option" data-export="week">
        ${icon('calendar', 18)}
        <span><strong>本周学习总结 · 第 ${week} 周（${weekRange}）</strong><small>含本周学习收获汇总、完成任务与每日详情</small></span>
      </button>
      <button type="button" class="export-option" data-export="all">
        ${icon('database', 18)}
        <span><strong>全部记事 · 共 ${noteDays} 天</strong><small>按日期归档的完整 Markdown，可保存到 Obsidian / Notion / Word</small></span>
      </button>
      <button type="button" class="export-option" data-export="copy">
        ${icon('copy', 18)}
        <span><strong>复制当日内容</strong><small>以 Markdown 文本复制到剪贴板</small></span>
      </button>
    </div>
    <p class="modal-text muted small" style="margin-top: 12px">导出文件为 UTF-8 编码的 .md 文本，可直接用记事本、Typora、Obsidian、Notion 等打开。</p>`;

  openModal({
    title: '导出记事与学习收获',
    body,
    size: 'md',
    onMount(wrap, close) {
      wrap.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-export]');
        if (!btn) return;
        const kind = btn.dataset.export;
        if (kind === 'day') {
          if (!noteHasContent(getNote(dateStr))) {
            toast('当日还没有记事内容', 'warning');
            return;
          }
          downloadFile(`学习记事-${dateStr}.md`, buildDayMarkdown(dateStr), 'text/markdown;charset=utf-8');
          toast('已导出当日记事（Markdown）', 'success');
          close();
        } else if (kind === 'week') {
          if (!weekHasContent(week)) {
            toast('本周还没有记事内容', 'warning');
            return;
          }
          downloadFile(`学习记事-第${week}周-${fmtYMD(weekDates[0])}.md`, buildWeekMarkdown(week), 'text/markdown;charset=utf-8');
          toast(`已导出第 ${week} 周学习总结（Markdown）`, 'success');
          close();
        } else if (kind === 'all') {
          if (!contentNoteDates().length) {
            toast('还没有记事内容可导出', 'warning');
            return;
          }
          downloadFile(`学习记事-全部-${todayStr}.md`, buildAllNotesMarkdown(), 'text/markdown;charset=utf-8');
          toast('已导出全部记事（Markdown）', 'success');
          close();
        } else if (kind === 'copy') {
          if (!noteHasContent(getNote(dateStr))) {
            toast('当日还没有记事内容', 'warning');
            return;
          }
          const ok = await copyText(buildDayMarkdown(dateStr));
          toast(ok ? '当日记事已复制到剪贴板' : '复制失败，请改用导出文件', ok ? 'success' : 'error');
        }
      });
    },
  });
}
