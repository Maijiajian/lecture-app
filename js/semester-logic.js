// 纯函数：学期元数据、教学周表、节假日调休与「某一天实际上什么课」（不依赖 DOM，可在 Node 中测试）
import {
  addDays,
  diffDays,
  fmtMD,
  fmtYMD,
  getWeekday,
  parseYMD,
  startOfDay,
  WEEKDAY_NAMES,
  courseStatusInWeek,
  parseWeekSpec,
  weekSpecMatches,
} from './schedule-logic.js';

export const TERM_NAMES = { 1: '第一学期', 2: '第二学期' };

export function inferTermFromDate(startDate) {
  const d = parseYMD(startDate) || startOfDay(new Date());
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  if (m >= 8) return { academicYear: `${y}-${y + 1}`, term: 1 };
  if (m === 1) return { academicYear: `${y - 1}-${y}`, term: 1 };
  return { academicYear: `${y - 1}-${y}`, term: 2 };
}

export function semesterTitle(sem) {
  const year = sem?.academicYear || inferTermFromDate(sem?.startDate || sem?.semesterStart).academicYear;
  const term = Number(sem?.term) === 2 ? 2 : 1;
  return `${year} 学年 · ${TERM_NAMES[term]}`;
}

export function semesterEndDate(startDate, totalWeeks = 18) {
  const start = parseYMD(startDate);
  if (!start) return '';
  const weeks = Math.max(1, Number(totalWeeks) || 18);
  return fmtYMD(addDays(start, weeks * 7 - 1));
}

// 教学周表：[{ week, start, end, parity, label }]，用于「自动排布」预览与校历
export function buildWeekTable(startDate, totalWeeks = 18) {
  const start = parseYMD(startDate);
  const weeks = Math.max(0, Math.min(60, Number(totalWeeks) || 0));
  if (!start) return [];
  const rows = [];
  for (let w = 1; w <= weeks; w++) {
    const from = addDays(start, (w - 1) * 7);
    const to = addDays(from, 6);
    rows.push({
      week: w,
      start: fmtYMD(from),
      end: fmtYMD(to),
      parity: w % 2 === 1 ? '单' : '双',
      label: `${fmtMD(from)}–${fmtMD(to)}`,
    });
  }
  return rows;
}

// 学期进度：已过教学周数 / 总周数，以及是否在学期内
export function semesterProgress(semester, date = new Date()) {
  const start = parseYMD(semester?.semesterStart || semester?.startDate);
  const total = Math.max(1, Number(semester?.totalWeeks) || 18);
  if (!start) return { week: 1, totalWeeks: total, percent: 0, inSemester: false, before: true, after: false, done: 0 };
  const today = startOfDay(date instanceof Date ? date : parseYMD(date) || new Date());
  const days = diffDays(start, today);
  const week = Math.floor(days / 7) + 1;
  const before = week < 1;
  const after = week > total;
  const clamped = Math.min(total, Math.max(0, week));
  return {
    week,
    totalWeeks: total,
    percent: Math.round((clamped / total) * 100),
    inSemester: !before && !after,
    before,
    after,
    done: Math.max(0, Math.min(total, days < 0 ? 0 : Math.floor(days / 7) + 1)),
  };
}

// 学期是否包含某个日期
export function semesterContains(semester, date = new Date()) {
  const start = parseYMD(semester?.semesterStart || semester?.startDate);
  if (!start) return false;
  const end = addDays(start, Math.max(1, Number(semester?.totalWeeks) || 18) * 7 - 1);
  const d = startOfDay(date instanceof Date ? date : parseYMD(date) || new Date());
  return diffDays(start, d) >= 0 && diffDays(d, end) >= 0;
}

/* ---------------- 节假日 / 调休 / 单次调课 ---------------- */

// holidays: [{ date:'YYYY-MM-DD', type:'off'|'swap', weekday?:1..7, name? }]
export function resolveHoliday(dateStr, holidays = []) {
  const hit = (holidays || []).find((h) => h && h.date === dateStr);
  if (!hit) return null;
  if (hit.type === 'off') return { ...hit, type: 'off' };
  const weekday = Number(hit.weekday);
  return { ...hit, type: 'swap', weekday: weekday >= 1 && weekday <= 7 ? weekday : null };
}

export function holidayLabel(holiday) {
  if (!holiday) return '';
  if (holiday.type === 'off') return `停课${holiday.name ? `（${holiday.name}）` : ''}`;
  const wd = holiday.weekday ? WEEKDAY_NAMES[Number(holiday.weekday) - 1] : '某天';
  return `调休上课：按${wd}课表${holiday.name ? `（${holiday.name}）` : ''}`;
}

/**
 * 某一天实际上什么课：
 * 1) 节假日停课 → 无课；2) 调休补课 → 按指定星期几的课表；
 * 3) 单门课的一次性安排（exceptions）可停课或调到别的日期/节次/教室。
 */
export function getSessionsForDate({ courses = [], week, dateStr, holidays = [], includeInactive = true, includeOutOfRange = false } = {}) {
  const holiday = resolveHoliday(dateStr, holidays);
  if (holiday && holiday.type === 'off') return [];
  const date = parseYMD(dateStr) || new Date();
  const weekday = holiday && holiday.type === 'swap' && holiday.weekday ? holiday.weekday : getWeekday(date);

  const out = [];
  for (const course of courses || []) {
    if (Number(course.day) !== weekday) continue;
    const raw = courseStatusInWeek(course, week);
    const status = raw === 'hidden' ? 'outofrange' : raw;
    const exception = (course.exceptions || []).find((e) => e && e.date === dateStr);
    if (exception && (exception.action === 'cancel' || exception.action === 'move')) continue;
    if (status === 'outofrange' && !includeOutOfRange) continue;
    if (status === 'inactive' && !includeInactive) continue;
    out.push({ ...course, status, swappedIn: !!(holiday && holiday.type === 'swap') });
  }

  for (const course of courses || []) {
    for (const e of course.exceptions || []) {
      if (!e || e.action !== 'move' || e.toDate !== dateStr) continue;
      const startPeriod = Number(e.toStartPeriod) || Number(course.startPeriod) || 1;
      const endPeriod = Math.max(startPeriod, Number(e.toEndPeriod) || Number(course.endPeriod) || startPeriod);
      out.push({
        ...course,
        status: 'active',
        startPeriod,
        endPeriod,
        room: e.room || course.room,
        movedFrom: e.date,
        moved: true,
      });
    }
  }

  return out.sort(
    (a, b) =>
      Number(a.startPeriod) - Number(b.startPeriod) ||
      Number(a.endPeriod) - Number(b.endPeriod) ||
      String(a.name).localeCompare(String(b.name), 'zh-CN')
  );
}

// 一周 7 天的实际课程（课表网格用）
export function buildWeekGrid({ courses = [], week, weekDates = [], holidays = [], includeInactive = true, includeOutOfRange = false } = {}) {
  return (weekDates || []).map((d) => {
    const dateStr = typeof d === 'string' ? d : fmtYMD(d);
    const holiday = resolveHoliday(dateStr, holidays);
    return {
      dateStr,
      holiday,
      off: !!(holiday && holiday.type === 'off'),
      swapped: !!(holiday && holiday.type === 'swap'),
      weekdayUsed: holiday && holiday.type === 'swap' && holiday.weekday ? holiday.weekday : getWeekday(parseYMD(dateStr)),
      courses: getSessionsForDate({ courses, week, dateStr, holidays, includeInactive, includeOutOfRange }),
    };
  });
}

/* ---------------- 课程的异常安排（停课一次 / 调课一次） ---------------- */

export function normalizeExceptions(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.date || '')) ? String(raw.date) : '';
    if (!date) continue;
    const action = raw.action === 'move' ? 'move' : 'cancel';
    const item = { date, action };
    if (action === 'move') {
      item.toDate = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.toDate || '')) ? String(raw.toDate) : date;
      const s = Number(raw.toStartPeriod);
      const e = Number(raw.toEndPeriod);
      if (Number.isFinite(s) && s >= 1) item.toStartPeriod = Math.min(20, Math.round(s));
      if (Number.isFinite(e) && e >= 1) item.toEndPeriod = Math.min(20, Math.round(e));
      if (raw.room) item.room = String(raw.room).slice(0, 40);
      if (raw.note) item.note = String(raw.note).slice(0, 80);
      if (item.toStartPeriod && item.toEndPeriod && item.toEndPeriod < item.toStartPeriod) {
        item.toEndPeriod = item.toStartPeriod;
      }
    } else if (raw.note) {
      item.note = String(raw.note).slice(0, 80);
    }
    out.push(item);
  }
  return out;
}

export function describeException(ex) {
  if (!ex) return '';
  if (ex.action === 'cancel') return `${ex.date} 停课一次${ex.note ? `（${ex.note}）` : ''}`;
  const to = ex.toDate === ex.date ? '当天' : ex.toDate;
  const periods = ex.toStartPeriod ? `第 ${ex.toStartPeriod}${ex.toEndPeriod && ex.toEndPeriod !== ex.toStartPeriod ? `-${ex.toEndPeriod}` : ''} 节` : '';
  return `${ex.date} 调到 ${to}${periods ? ` ${periods}` : ''}${ex.room ? ` @${ex.room}` : ''}${ex.note ? `（${ex.note}）` : ''}`;
}

// 该课程在本学期一共上几次课（含停课 / 调课造成的增删）
export function countCourseSessions(course, totalWeeks = 18, holidays = []) {
  const parsed = parseWeekSpec(course?.weeks);
  if (!parsed.valid) return 0;
  let count = 0;
  for (let w = 1; w <= totalWeeks; w++) {
    if (!weekSpecMatches(parsed, w)) continue;
    count++;
  }
  // 停课一次 -1，调课不改变次数
  const cancelled = (course?.exceptions || []).filter((e) => e.action === 'cancel').length;
  return Math.max(0, count - cancelled);
}
