// 记事本 / 学习收获总结导出（Markdown），不依赖 DOM，可在 Node 中测试
import { state, getNote, noteHasContent, noteCharCount } from './store.js';
import {
  fmtYMD,
  parseYMD,
  getWeekInfo,
  clampWeek,
  getWeekDates,
  getCoursesForDay,
  getWeekCourseStats,
  getPeriodRange,
  parityLabel,
  WEEKDAY_FULL,
  WEEKDAY_NAMES,
  getWeekday,
  fmtMD,
} from './schedule-logic.js';
import { hhmm, fmtTimestamp, taskDueValue, priorityWeight } from './utils.js';

const FIELDS = [
  { key: 'done', title: '今日完成了什么', emoji: '✅' },
  { key: 'study', title: '今日学习了什么（收获）', emoji: '📚' },
  { key: 'problem', title: '遇到了什么问题', emoji: '❓' },
  { key: 'plan', title: '明天准备做什么', emoji: '📌' },
  { key: 'progress', title: '项目进度', emoji: '📈' },
  { key: 'misc', title: '随手记录', emoji: '📝' },
];

function cnDate(d) {
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${WEEKDAY_FULL[d.getDay()]}`;
}

function footer() {
  return `\n\n---\n\n> 由「学习驾驶舱」导出 · ${fmtTimestamp(new Date().toISOString())}\n`;
}

function completedOn(dateStr) {
  return state.tasks
    .filter((t) => t.completedAt && fmtYMD(new Date(t.completedAt)) === dateStr)
    .sort((a, b) => String(a.completedAt).localeCompare(String(b.completedAt)));
}

function weekLabelFor(dateStr) {
  const d = parseYMD(dateStr);
  if (!d) return '';
  const info = getWeekInfo(d, state.settings.semesterStart, state.settings.totalWeeks);
  const week = clampWeek(info.week, state.settings.totalWeeks);
  if (info.inSemester) return `第 ${week} 周（${parityLabel(week)}）`;
  return info.beforeSemester ? '开学前' : '假期中';
}

function coursesLine(dateStr) {
  const settings = state.settings;
  const d = parseYMD(dateStr);
  if (!d) return '';
  const info = getWeekInfo(d, settings.semesterStart, settings.totalWeeks);
  if (!info.inSemester) return '';
  const week = clampWeek(info.week, settings.totalWeeks);
  const courses = getCoursesForDay(state.courses, week, info.weekday, { includeInactive: false });
  return courses
    .map((c) => {
      const range = getPeriodRange(settings.periods, c.startPeriod, c.endPeriod);
      const span = c.endPeriod > c.startPeriod ? `${c.startPeriod}-${c.endPeriod}` : `${c.startPeriod}`;
      const extras = [range.text, c.room, c.teacher].filter(Boolean).join('，');
      return `${c.name}（第${span}节${extras ? `，${extras}` : ''}）`;
    })
    .join('；');
}

function noteSectionLines(dateStr, level = 3) {
  const note = getNote(dateStr);
  const lines = [];
  if (!note) return lines;
  for (const f of FIELDS) {
    const text = String(note[f.key] || '').trim();
    if (!text) continue;
    lines.push('');
    lines.push(`${'#'.repeat(level)} ${f.emoji} ${f.title}`);
    lines.push('');
    if (f.key === 'plan') {
      const converted = note.convertedLines || [];
      text
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((line) => {
          const done = converted.some((c) => c.text === line && state.tasks.some((t) => t.id === c.taskId));
          lines.push(`- [${done ? 'x' : ' '}] ${line}`);
        });
    } else {
      lines.push(text);
    }
  }
  return lines;
}

export function hasDayContent(dateStr) {
  return noteHasContent(getNote(dateStr)) || completedOn(dateStr).length > 0;
}

export function buildDaySection(dateStr, level = 2) {
  const d = parseYMD(dateStr);
  if (!d) return '';
  const lines = [`${'#'.repeat(level)} ${cnDate(d)} · ${weekLabelFor(dateStr)}`];
  const cl = coursesLine(dateStr);
  if (cl) {
    lines.push('');
    lines.push(`> 当日课程：${cl}`);
  }
  lines.push(...noteSectionLines(dateStr, level + 1));
  const completed = completedOn(dateStr);
  if (completed.length) {
    lines.push('');
    lines.push(`${'#'.repeat(level + 1)} 🏁 当日完成的任务`);
    lines.push('');
    completed.forEach((t) => {
      const time = t.completedAt ? hhmm(new Date(t.completedAt)) : '';
      lines.push(`- ${t.title}${t.course ? `（${t.course}）` : ''}${time ? ` · 完成于 ${time}` : ''}`);
    });
  }
  return lines.join('\n');
}

export function buildDayMarkdown(dateStr) {
  const d = parseYMD(dateStr);
  const title = d ? cnDate(d) : dateStr;
  return `# 学习记事 · ${title}\n\n${buildDaySection(dateStr, 2)}${footer()}`;
}

export function contentNoteDates() {
  return Object.keys(state.notes)
    .filter((d) => parseYMD(d) && noteHasContent(state.notes[d]))
    .sort();
}

export function weekHasContent(weekNumber) {
  const settings = state.settings;
  const dates = getWeekDates(settings.semesterStart, clampWeek(weekNumber, settings.totalWeeks));
  return dates.some((d) => hasDayContent(fmtYMD(d)));
}

export function buildWeekMarkdown(weekNumber) {
  const settings = state.settings;
  const week = clampWeek(weekNumber, settings.totalWeeks);
  const dates = getWeekDates(settings.semesterStart, week);
  const dateStrs = dates.map((d) => fmtYMD(d));
  const rangeText = `${fmtMD(dates[0])} – ${fmtMD(dates[6])}`;
  const lines = [`# 第 ${week} 周学习总结 · ${parityLabel(week)}`, '', `> 时间范围：${rangeText} · ${settings.campus || '校区未设置'}`, ''];

  lines.push('## 🌟 本周学习收获汇总');
  lines.push('');
  let hasHarvest = false;
  dateStrs.forEach((dateStr, i) => {
    const note = getNote(dateStr);
    const study = String(note?.study || '').trim();
    const done = String(note?.done || '').trim();
    if (!study && !done) return;
    hasHarvest = true;
    lines.push(`### ${fmtMD(dates[i])} ${WEEKDAY_NAMES[i]}`);
    lines.push('');
    if (study) {
      lines.push('**学习了什么**');
      lines.push('');
      lines.push(study);
      lines.push('');
    }
    if (done) {
      lines.push('**完成了什么**');
      lines.push('');
      lines.push(done);
      lines.push('');
    }
  });
  if (!hasHarvest) {
    lines.push('本周暂无学习收获记录。');
    lines.push('');
  }

  const weekCompleted = state.tasks
    .filter((t) => {
      if (!t.completedAt) return false;
      const ds = fmtYMD(new Date(t.completedAt));
      return ds >= dateStrs[0] && ds <= dateStrs[6];
    })
    .sort((a, b) => String(a.completedAt).localeCompare(String(b.completedAt)));
  lines.push('## ✅ 本周完成任务');
  lines.push('');
  if (weekCompleted.length) {
    weekCompleted.forEach((t) => {
      lines.push(`- ${t.title}${t.course ? `（${t.course}）` : ''} · ${fmtTimestamp(t.completedAt)}`);
    });
  } else {
    lines.push('本周暂无已完成任务。');
  }
  lines.push('');

  const stats = getWeekCourseStats(state.courses, week, settings.periods);
  lines.push('## 🗓 本周课程');
  lines.push('');
  lines.push(`共 ${stats.totalPeriods} 节（约 ${(stats.totalMinutes / 60).toFixed(1)} 小时），${stats.activeCourses.length} 门课。`);
  lines.push('');

  lines.push('## 📖 每日记事详情');
  lines.push('');
  let hasDetail = false;
  dateStrs.forEach((dateStr) => {
    if (!hasDayContent(dateStr)) return;
    hasDetail = true;
    lines.push(buildDaySection(dateStr, 3));
    lines.push('');
  });
  if (!hasDetail) lines.push('本周暂无记事记录。');
  return `${lines.join('\n')}${footer()}`;
}

export function buildAllNotesMarkdown() {
  const dates = contentNoteDates();
  const totalChars = dates.reduce((n, d) => n + noteCharCount(state.notes[d]), 0);
  const lines = ['# 学习驾驶舱 · 全部记事', '', `> 共 ${dates.length} 天记录，累计约 ${totalChars} 字`, ''];
  if (!dates.length) {
    lines.push('暂无记事记录。');
    return `${lines.join('\n')}${footer()}`;
  }
  dates.forEach((dateStr, i) => {
    if (i > 0) lines.push('', '---', '');
    lines.push(buildDaySection(dateStr, 2));
  });
  return `${lines.join('\n')}${footer()}`;
}

export function buildSummaryMarkdown() {
  const settings = state.settings;
  const now = new Date();
  const dates = contentNoteDates();
  const totalChars = dates.reduce((n, d) => n + noteCharCount(state.notes[d]), 0);
  const doneTasks = state.tasks
    .filter((t) => t.status === 'done')
    .sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
  const pending = state.tasks.filter((t) => t.status !== 'done');
  const week = clampWeek(getWeekInfo(now, settings.semesterStart, settings.totalWeeks).week, settings.totalWeeks);

  const lines = [`# 学习收获总结 · ${cnDate(now)}`, ''];
  lines.push('## 📊 概览');
  lines.push('');
  lines.push(`- 记事记录：${dates.length} 天（累计约 ${totalChars} 字）${dates.length ? `，区间 ${dates[0]} ~ ${dates[dates.length - 1]}` : ''}`);
  lines.push(`- 任务：共 ${state.tasks.length} 项，已完成 ${doneTasks.length} 项，待完成 ${pending.length} 项`);
  lines.push(`- 项目：${state.projects.length} 个`);
  lines.push(`- 当前学期：第 ${week} 周 · ${settings.campus || '校区未设置'}`);
  lines.push('');

  lines.push('## 📚 学习收获（按日期）');
  lines.push('');
  let hasHarvest = false;
  dates.forEach((dateStr) => {
    const note = getNote(dateStr);
    const study = String(note?.study || '').trim();
    const done = String(note?.done || '').trim();
    if (!study && !done) return;
    hasHarvest = true;
    const d = parseYMD(dateStr);
    lines.push(`### ${fmtMD(d)} ${WEEKDAY_NAMES[getWeekday(d) - 1]}`);
    lines.push('');
    if (study) {
      lines.push('**学习了什么**');
      lines.push('');
      lines.push(study);
      lines.push('');
    }
    if (done) {
      lines.push('**完成了什么**');
      lines.push('');
      lines.push(done);
      lines.push('');
    }
  });
  if (!hasHarvest) {
    lines.push('暂无学习收获记录。');
    lines.push('');
  }

  lines.push('## ✅ 完成任务记录');
  lines.push('');
  if (doneTasks.length) {
    doneTasks.forEach((t) => {
      lines.push(`- ${fmtTimestamp(t.completedAt) || '—'} · ${t.title}${t.course ? `（${t.course}）` : ''}`);
    });
  } else {
    lines.push('暂无已完成任务。');
  }
  lines.push('');

  lines.push('## ⏳ 待办任务');
  lines.push('');
  if (pending.length) {
    const sorted = [...pending].sort(
      (a, b) => taskDueValue(a) - taskDueValue(b) || priorityWeight(b.priority) - priorityWeight(a.priority)
    );
    sorted.forEach((t) => {
      const due = t.dueAt ? ` · 截止 ${t.dueAt.replace('T', ' ')}` : '';
      const prio = t.priority === 'high' ? '高' : t.priority === 'low' ? '低' : '中';
      lines.push(`- [ ] ${t.title}${t.course ? `（${t.course}）` : ''} · ${prio}优先级${due}`);
    });
  } else {
    lines.push('暂无待办任务。');
  }
  lines.push('');

  lines.push('## 🚀 项目进度');
  lines.push('');
  if (state.projects.length) {
    state.projects.forEach((p) => {
      lines.push(`- **${p.name}**（${p.type} · ${p.status}）：${p.progress}%${p.deadline ? `，截止 ${p.deadline}` : ''}`);
      p.milestones.forEach((m) => lines.push(`  - [${m.done ? 'x' : ' '}] ${m.title}`));
    });
  } else {
    lines.push('暂无项目。');
  }
  return `${lines.join('\n')}${footer()}`;
}
