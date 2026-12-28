import { icon } from '../icons.js';
import { courseColor } from '../course-colors.js';
import { state, toggleTaskDone, getNote, noteHasContent, noteStreak, semesterName, listSemesters } from '../store.js';
import { getSessionsForDate, holidayLabel, resolveHoliday, semesterProgress } from '../semester-logic.js';
import {
  esc,
  getGreeting,
  dueMeta,
  isOverdue,
  fmtDateCN,
  fmtDueText,
  fmtTimestamp,
  taskDueValue,
  priorityWeight,
  truncate,
  toast,
} from '../utils.js';
import {
  getWeekInfo,
  clampWeek,
  getCoursesForDay,
  getPeriodRange,
  parityLabel,
  fmtMD,
  fmtYMD,
  getWeekDates,
  timeToMinutes,
  WEEKDAY_NAMES,
} from '../schedule-logic.js';
import { openTaskModal } from './tasks.js';

const NOTE_FIELD_LABELS = [
  ['done', '今日完成'],
  ['study', '今日学习'],
  ['problem', '遇到的问题'],
  ['plan', '明天计划'],
  ['progress', '项目进度'],
  ['misc', '随手记录'],
];

function statCard(ico, label, value, sub, tone = 'accent') {
  return `<div class="stat-card ${tone}">
    <div class="stat-ico">${icon(ico, 20)}</div>
    <div class="stat-body">
      <div class="stat-value">${esc(value)}</div>
      <div class="stat-label">${esc(label)}</div>
      <div class="stat-sub">${esc(sub)}</div>
    </div>
  </div>`;
}

function courseState(course, periods, now) {
  const range = getPeriodRange(periods, course.startPeriod, course.endPeriod);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const s = timeToMinutes(range.start);
  const e = timeToMinutes(range.end);
  if (nowMin >= s && nowMin <= e) return 'now';
  if (nowMin < s) return 'next';
  return 'past';
}

export function render(root, ctx) {
  const now = new Date();
  const settings = state.settings;
  const info = getWeekInfo(now, settings.semesterStart, settings.totalWeeks);
  const week = clampWeek(info.week, settings.totalWeeks);
  const todayStr = fmtYMD(now);
  const weekDates = getWeekDates(settings.semesterStart, week);
  const todayHoliday = resolveHoliday(todayStr, state.holidays);
  const todayCourses = getSessionsForDate({
    courses: state.courses,
    week,
    dateStr: todayStr,
    holidays: state.holidays,
    includeInactive: false,
  }).filter((c) => c.status === 'active');
  const pending = state.tasks.filter((t) => t.status !== 'done');
  const overdueCount = pending.filter(isOverdue).length;
  const soonCount = pending.filter((t) => {
    if (isOverdue(t)) return false;
    const meta = dueMeta(t.dueAt);
    return meta.tone === 'warning' || meta.tone === 'danger';
  }).length;
  const streak = noteStreak();
  const sortedPending = [...pending].sort(
    (a, b) => taskDueValue(a) - taskDueValue(b) || priorityWeight(b.priority) - priorityWeight(a.priority)
  );
  const nextCourseId = (() => {
    for (const c of todayCourses) {
      const st = courseState(c, settings.periods, now);
      if (st === 'now' || st === 'next') return c.id;
    }
    return null;
  })();

  const todayNote = getNote(todayStr);
  const recentNoteDate =
    todayNote && noteHasContent(todayNote)
      ? todayStr
      : Object.keys(state.notes)
          .filter((d) => noteHasContent(state.notes[d]))
          .sort()
          .reverse()[0] || null;
  const recentNote = recentNoteDate ? getNote(recentNoteDate) : null;

  const weekProgress = Math.round((info.weekday / 7) * 100);
  const semProgress = semesterProgress(state.semester, now);
  const nextSemester = listSemesters()
    .filter((s) => s.id !== state.semester.id && semesterProgress(s, now).before)
    .map((s) => ({ id: s.id, title: s.academicYear.replace(/^\d{4}-/, '') + ' ' + (s.term === 2 ? '第二学期' : '第一学期') }))[0];
  const todayPeriods = todayCourses.reduce((n, c) => n + Math.max(1, c.endPeriod - c.startPeriod + 1), 0);

  const greeting = getGreeting(now.getHours());
  const page = document.createElement('div');
  page.className = 'page dashboard-page';

  const todayCourseHtml = todayCourses.length
    ? todayCourses
        .map((c) => {
          const color = courseColor(c.color);
          const range = getPeriodRange(settings.periods, c.startPeriod, c.endPeriod);
          const st = courseState(c, settings.periods, now);
          const isNext = c.id === nextCourseId && st !== 'past';
          const tag =
            isNext && st === 'now'
              ? '<span class="tag-live">正在上课</span>'
              : isNext && st === 'next'
                ? '<span class="tag-next">下一节</span>'
                : '';
          const span = c.endPeriod > c.startPeriod ? `${c.startPeriod}-${c.endPeriod}` : `${c.startPeriod}`;
          return `<div class="tl-item ${st === 'now' ? 'is-now' : ''}">
            <div class="tl-time"><strong>第${span}节</strong><span>${esc(range.text)}</span></div>
            <span class="tl-bar" style="background:${color.bg}"></span>
            <div class="tl-info">
              <div class="tl-name">${tag}${esc(c.name)}</div>
              <div class="tl-meta">
                ${c.room ? `<span>${icon('pin', 12)} ${esc(c.room)}</span>` : ''}
                ${c.teacher ? `<span>${icon('user', 12)} ${esc(c.teacher)}</span>` : ''}
              </div>
            </div>
          </div>`;
        })
        .join('')
    : `<div class="empty-block">${icon('sun', 28)}<strong>今天没有课程安排</strong><span>可以安排自习、推进项目或整理笔记</span></div>`;

  const pendingHtml = sortedPending.length
    ? sortedPending
        .slice(0, 6)
        .map((t) => {
          const due = dueMeta(t.dueAt);
          const overdue = isOverdue(t);
          return `<div class="mini-task">
            <button class="mini-check" data-task-toggle="${esc(t.id)}" title="标记完成" aria-label="完成任务">${icon('check', 12)}</button>
            <div class="mini-main" data-open-task="${esc(t.id)}" style="cursor:pointer">
              <div class="mini-title">${esc(t.title)}</div>
              <div class="mini-meta">${t.course ? `${esc(t.course)} · ` : ''}${t.dueAt ? esc(fmtDueText(t.dueAt)) : '未设置截止时间'}</div>
            </div>
            <span class="due-pill tone-${overdue ? 'danger' : due.tone}">${esc(overdue ? due.text : due.text)}</span>
          </div>`;
        })
        .join('')
    : `<div class="empty-block">${icon('tasks', 28)}<strong>待办清空啦</strong><span>点击右上角「新建任务」添加作业或计划</span></div>`;

  const recentNoteHtml = recentNote
    ? `<div class="note-preview-date">${esc(recentNoteDate === todayStr ? '今天' : recentNoteDate)} · ${esc(fmtTimestamp(recentNote.updatedAt) || '')}</div>
       ${NOTE_FIELD_LABELS.map(([key, label]) => {
         const text = String(recentNote[key] || '').trim();
         if (!text) return '';
         return `<div class="note-preview-block"><div class="note-preview-label">${label}</div><div class="note-preview-text">${esc(truncate(text, 160))}</div></div>`;
       }).join('')}`
    : `<div class="empty-block">${icon('notebook', 28)}<strong>还没有记事</strong><span>每天一点点记录，复盘会更清晰</span><button class="btn btn-sm btn-primary-soft" data-action="open-note">${icon('edit', 14)} 写今日记事</button></div>`;

  const projects = state.projects.slice(0, 4);
  const projectHtml = projects.length
    ? projects
        .map(
          (p) => `<div class="mini-project">
            <div class="mini-project-head">
              <span class="mini-project-name">${esc(p.name)}</span>
              <span class="status-pill status-${esc(p.status)}">${esc(p.status)}</span>
            </div>
            <div class="progress-row"><div class="bar"><i style="width:${p.progress}%"></i></div><span class="progress-num">${p.progress}%</span></div>
          </div>`
        )
        .join('')
    : `<div class="empty-block">${icon('rocket', 28)}<strong>还没有项目</strong><span>记录比赛、科研或课程项目进度</span><a class="btn btn-sm" href="#/projects">${icon('plus', 14)} 新建项目</a></div>`;

  page.innerHTML = `
    <section class="hero-card">
      <div class="hero-main">
        <div class="hero-date-line">${esc(fmtDateCN(now))}</div>
        <h2 class="hero-greeting">${greeting}，今天也要稳步推进 ✨</h2>
        <div class="hero-chips">
          <a class="chip chip-accent" href="#/semesters" title="学期管理">${icon('layers', 13)} ${esc(semesterName())}</a>
          <span class="chip chip-accent">${icon('calendar', 13)} 第 ${week} 周 · ${parityLabel(week)}</span>
          <span class="chip">${icon('pin', 13)} ${esc(settings.campus || '校区未设置')}</span>
          <span class="chip">${fmtMD(weekDates[0])} – ${fmtMD(weekDates[6])}</span>
          <span class="chip">学期进度 ${semProgress.percent}%</span>
          ${nextSemester ? `<a class="chip" href="#/semesters" title="下学期课表">${icon('arrowRight', 13)} 下学期 · ${esc(nextSemester.title)}</a>` : ''}
          ${info.inSemester ? '' : `<span class="chip chip-warn">${info.beforeSemester ? '尚未开学' : '已过本学期'}</span>`}
        </div>
      </div>
      <div class="hero-side">
        <div class="hero-ring" style="--p:${weekProgress}">
          <div class="ring-inner"><strong>${weekProgress}%</strong><span>本周进度</span></div>
        </div>
        <div class="hero-actions">
          <button class="btn btn-primary btn-sm" data-action="new-task">${icon('plus', 14)} 新建任务</button>
          <button class="btn btn-sm" data-action="open-note">${icon('notebook', 14)} 写今日记事</button>
          <a class="btn btn-sm" href="#/replay" title="上课回放">${icon('video', 14)} 上课回放</a>
        </div>
      </div>
    </section>

    <section class="stat-grid">
      ${statCard('calendar', '今日课程', `${todayCourses.length} 节`, todayCourses.length ? `共 ${todayPeriods} 个课时` : '今天没有课', 'accent')}
      ${statCard('tasks', '待办任务', `${pending.length} 项`, overdueCount ? `其中 ${overdueCount} 项已逾期` : '暂无逾期', overdueCount ? 'danger' : 'accent')}
      ${statCard('clock', '即将截止', `${soonCount} 项`, '今天 / 明天 / 3 天内', soonCount ? 'warn' : 'accent')}
      ${statCard('notebook', '连续记录', `${streak} 天`, streak ? '坚持写记事本' : '今天开始记录吧', 'success')}
    </section>

    <div class="dash-grid">
      <div class="dash-col">
        <section class="card">
          <div class="card-head">
            <h3>${icon('calendar', 16)} 今日课程 · ${WEEKDAY_NAMES[info.weekday - 1]}${todayHoliday ? ` · ${esc(holidayLabel(todayHoliday))}` : ''}</h3>
            <a class="link" href="#/schedule?week=${week}">完整课表 ${icon('chevronRight', 14)}</a>
          </div>
          ${todayHoliday && todayHoliday.type === 'off' ? `<p class="muted small holiday-note">${icon('flag', 13)} ${esc(holidayLabel(todayHoliday))}，今天不用上课。</p>` : ''}
          ${todayCourseHtml}
        </section>
        <section class="card">
          <div class="card-head">
            <h3>${icon('notebook', 16)} 最近记事</h3>
            <a class="link" href="#/notebook${recentNoteDate && recentNoteDate !== todayStr ? `?date=${recentNoteDate}` : ''}">打开记事本 ${icon('chevronRight', 14)}</a>
          </div>
          ${recentNoteHtml}
        </section>
      </div>
      <div class="dash-col">
        <section class="card">
          <div class="card-head">
            <h3>${icon('tasks', 16)} 待办事项</h3>
            <a class="link" href="#/tasks">全部任务 ${icon('chevronRight', 14)}</a>
          </div>
          ${pendingHtml}
        </section>
        <section class="card">
          <div class="card-head">
            <h3>${icon('rocket', 16)} 项目进度</h3>
            <a class="link" href="#/projects">项目管理 ${icon('chevronRight', 14)}</a>
          </div>
          ${projectHtml}
        </section>
      </div>
    </div>
  `;

  page.addEventListener('click', (e) => {
    const toggle = e.target.closest('[data-task-toggle]');
    if (toggle) {
      const res = toggleTaskDone(toggle.dataset.taskToggle);
      if (res) toast(res.done ? `已完成「${res.task.title}」，已同步到今日记事本` : '已恢复为待办', res.done ? 'success' : 'info');
      ctx.refresh();
      return;
    }
    const openTask = e.target.closest('[data-open-task]');
    if (openTask) {
      const task = state.tasks.find((t) => t.id === openTask.dataset.openTask);
      if (task) openTaskModal(task, {}, () => ctx.refresh());
      return;
    }
    const action = e.target.closest('[data-action]');
    if (action) {
      if (action.dataset.action === 'new-task') openTaskModal(null, {}, () => ctx.refresh());
      if (action.dataset.action === 'open-note') ctx.navigate(`#/notebook?date=${todayStr}`);
    }
  });

  root.replaceChildren(page);
}
