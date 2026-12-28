import { icon } from '../icons.js';
import { state, getNote, noteHasContent, noteCharCount, noteStreak } from '../store.js';
import { esc, toast, downloadFile } from '../utils.js';
import { buildSummaryMarkdown } from '../notebook-export.js';
import {
  fmtYMD,
  addDays,
  getWeekInfo,
  clampWeek,
  getWeekDates,
  periodDurationMinutes,
  WEEKDAY_NAMES,
  fmtMD,
  parityLabel,
} from '../schedule-logic.js';
import { buildWeekGrid } from '../semester-logic.js';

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

function barChart(items, { todayKey = '' } = {}) {
  const max = Math.max(1, ...items.map((x) => x.value));
  return `<div class="bar-chart">
    ${items
      .map((x) => {
        const h = x.value > 0 ? Math.max(6, Math.round((x.value / max) * 100)) : 0;
        return `<div class="bar-col ${x.key === todayKey ? 'is-today' : ''}" title="${esc(x.title || `${x.label}：${x.value}`)}">
          <span class="bar-value">${x.value > 0 ? x.value : ''}</span>
          <div class="bar-track"><div class="bar-fill ${x.value === 0 ? 'zero' : ''}" style="height:${h}%"></div></div>
          <span class="bar-label">${esc(x.label)}</span>
        </div>`;
      })
      .join('')}
  </div>`;
}

// 本周课时统计：按实际日期（含节假日 / 调休 / 单次调课）计算
function buildWeekStats(week, weekDates) {
  const settings = state.settings;
  const grid = buildWeekGrid({
    courses: state.courses,
    week,
    weekDates,
    holidays: state.holidays,
    includeInactive: false,
    includeOutOfRange: false,
  });
  const byDay = grid.map((d) =>
    d.courses.reduce((n, c) => n + Math.max(1, Number(c.endPeriod) - Number(c.startPeriod) + 1), 0)
  );
  const activeCourses = grid.flatMap((d) => d.courses);
  const totalPeriods = byDay.reduce((a, b) => a + b, 0);
  const totalMinutes = activeCourses.reduce(
    (n, c) => n + periodDurationMinutes(settings.periods, c.startPeriod, c.endPeriod),
    0
  );
  return { activeCourses, totalPeriods, totalMinutes, byDay };
}

export function render(root, ctx) {
  const settings = state.settings;
  const now = new Date();
  const todayStr = fmtYMD(now);
  const info = getWeekInfo(now, settings.semesterStart, settings.totalWeeks);
  const week = clampWeek(info.week, settings.totalWeeks);
  const weekDates = getWeekDates(settings.semesterStart, week);
  const weekStart = fmtYMD(weekDates[0]);
  const weekEnd = fmtYMD(weekDates[6]);
  const weekStats = buildWeekStats(week, weekDates);

  const tasks = state.tasks;
  const total = tasks.length;
  const doneTasks = tasks.filter((t) => t.status === 'done');
  const pendingTasks = tasks.filter((t) => t.status !== 'done');
  const rate = total ? Math.round((doneTasks.length / total) * 100) : 0;
  const doneThisWeek = doneTasks.filter((t) => {
    if (!t.completedAt) return false;
    const d = fmtYMD(new Date(t.completedAt));
    return d >= weekStart && d <= weekEnd;
  }).length;

  const last7 = Array.from({ length: 7 }, (_, i) => addDays(now, i - 6));
  const completedByDay = last7.map((d) => {
    const key = fmtYMD(d);
    const count = doneTasks.filter((t) => t.completedAt && fmtYMD(new Date(t.completedAt)) === key).length;
    return { key, label: fmtMD(d), value: count, title: `${key} 完成任务 ${count} 项` };
  });

  const courseByDay = weekStats.byDay.map((v, i) => ({
    key: String(i + 1),
    label: WEEKDAY_NAMES[i],
    value: v,
    title: `${WEEKDAY_NAMES[i]} 共 ${v} 节`,
  }));

  const heatDays = Array.from({ length: 28 }, (_, i) => addDays(now, i - 27));
  const heatCells = heatDays
    .map((d) => {
      const key = fmtYMD(d);
      const chars = noteCharCount(getNote(key));
      const level = chars === 0 ? 0 : chars < 80 ? 1 : chars < 240 ? 2 : 3;
      return `<div class="heat-cell l${level} ${key === todayStr ? 'today' : ''}" title="${key} · ${chars ? `记录 ${chars} 字` : '未记录'}"></div>`;
    })
    .join('');

  const noteDates = Object.keys(state.notes).filter((d) => noteHasContent(state.notes[d]));
  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const notesThisMonth = noteDates.filter((d) => d.startsWith(monthPrefix)).length;
  const streak = noteStreak();

  const page = document.createElement('div');
  page.className = 'page stats-page';

  page.innerHTML = `
    <div class="card projects-toolbar">
      <div>
        <strong style="font-size: 14px">学习收获总结</strong>
        <span class="muted small" style="margin-left: 8px">汇总记事本里的学习收获、完成任务与项目进度，可导出为 Markdown</span>
      </div>
      <span class="grow"></span>
      <button type="button" class="btn btn-primary btn-sm" id="export-summary-btn">${icon('download', 14)} 导出学习总结</button>
    </div>

    <section class="stat-grid">
      ${statCard('tasks', '任务完成率', `${rate}%`, `${doneTasks.length} / ${total} 项已完成`, 'accent')}
      ${statCard('check', '本周完成任务', `${doneThisWeek} 项`, `本周为第 ${week} 周 · ${parityLabel(week)}`, 'success')}
      ${statCard('calendar', '本周课时', `${weekStats.totalPeriods} 节`, `${(weekStats.totalMinutes / 60).toFixed(1)} 小时 · ${weekStats.activeCourses.length} 门课`, 'accent')}
      ${statCard('notebook', '连续记录', `${streak} 天`, `本月已记录 ${notesThisMonth} 天`, 'warn')}
    </section>

    <div class="stats-charts">
      <section class="card">
        <div class="card-head"><h3>${icon('tasks', 16)} 学习进度 · 任务完成率</h3></div>
        <div class="donut-wrap">
          <div class="donut" style="--p:${rate}">
            <div class="donut-inner"><strong>${rate}%</strong><span>完成率</span></div>
          </div>
          <div class="donut-legend">
            <div>全部任务：<b>${total}</b> 项</div>
            <div>已完成：<b>${doneTasks.length}</b> 项</div>
            <div>待完成：<b>${pendingTasks.length}</b> 项</div>
            <div>已逾期：<b>${pendingTasks.filter((t) => t.dueAt && new Date(t.dueAt).getTime() < Date.now()).length}</b> 项</div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h3>${icon('check', 16)} 近 7 天完成任务</h3></div>
        ${barChart(completedByDay, { todayKey: todayStr })}
      </section>

      <section class="card">
        <div class="card-head"><h3>${icon('calendar', 16)} 本周每日课时（第 ${week} 周）</h3></div>
        ${barChart(courseByDay)}
      </section>

      <section class="card">
        <div class="card-head"><h3>${icon('notebook', 16)} 最近 28 天记事活跃度</h3></div>
        <div class="heat-grid">${heatCells}</div>
        <div class="heat-legend">
          <span>少</span>
          <span class="heat-cell l0"></span>
          <span class="heat-cell l1"></span>
          <span class="heat-cell l2"></span>
          <span class="heat-cell l3"></span>
          <span>多</span>
        </div>
      </section>
    </div>

    <section class="card">
      <div class="card-head">
        <h3>${icon('rocket', 16)} 项目进度</h3>
        <a class="link" href="#/projects">项目管理 ${icon('chevronRight', 14)}</a>
      </div>
      ${
        state.projects.length
          ? `<div class="project-progress-list">
              ${state.projects
                .map(
                  (p) => `<div class="project-progress-item">
                    <div class="project-progress-top">
                      <strong>${esc(p.name)}</strong>
                      <span class="status-pill status-${esc(p.status)}">${esc(p.status)}</span>
                    </div>
                    <div class="progress-row"><div class="bar"><i style="width:${p.progress}%"></i></div><span class="progress-num">${p.progress}%</span></div>
                  </div>`
                )
                .join('')}
            </div>`
          : `<div class="empty-block">${icon('rocket', 26)}<strong>暂无项目</strong><a class="btn btn-sm" href="#/projects">${icon('plus', 14)} 新建项目</a></div>`
      }
    </section>
  `;

  page.querySelector('#export-summary-btn').addEventListener('click', () => {
    downloadFile(`学习收获总结-${todayStr}.md`, buildSummaryMarkdown(), 'text/markdown;charset=utf-8');
    toast('已导出学习收获总结（Markdown）', 'success');
  });

  root.replaceChildren(page);
}
