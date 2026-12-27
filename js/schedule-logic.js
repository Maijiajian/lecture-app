// 纯函数：日期、周次、单双周与节次计算（不依赖 DOM，可在 Node 中直接测试）

export const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
export const WEEKDAY_FULL = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function parseYMD(str) {
  if (str instanceof Date) return startOfDay(str);
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(str || '').trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtYMD(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function fmtMD(d) {
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function addDays(d, n) {
  const x = startOfDay(d);
  x.setDate(x.getDate() + n);
  return x;
}

// 周一=1 ... 周日=7
export function getWeekday(d) {
  return ((d.getDay() + 6) % 7) + 1;
}

// b - a 的自然日差（使用 UTC 计算，不受夏令时影响）
export function diffDays(a, b) {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / 86400000);
}

export function getWeekInfo(date, semesterStart, totalWeeks = 18) {
  const d = startOfDay(date instanceof Date ? date : parseYMD(date) || new Date());
  const start = parseYMD(semesterStart) || startOfDay(new Date());
  const total = Number(totalWeeks) || 18;
  const week = Math.floor(diffDays(start, d) / 7) + 1;
  return {
    date: d,
    dateStr: fmtYMD(d),
    week,
    weekday: getWeekday(d),
    totalWeeks: total,
    inSemester: week >= 1 && week <= total,
    beforeSemester: week < 1,
    afterSemester: week > total,
  };
}

export function clampWeek(week, totalWeeks = 18) {
  const total = Math.max(1, Number(totalWeeks) || 18);
  const n = Number(week);
  if (!Number.isFinite(n)) return 1;
  return Math.min(Math.max(1, Math.floor(n)), total);
}

export function getWeekDates(semesterStart, week) {
  const start = parseYMD(semesterStart) || startOfDay(new Date());
  const w = Number.isFinite(Number(week)) ? Math.max(1, Math.floor(Number(week))) : 1;
  const monday = addDays(start, (w - 1) * 7);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function isOddWeek(week) {
  return Number(week) % 2 === 1;
}

export function parityLabel(week) {
  return isOddWeek(week) ? '单周' : '双周';
}

function invalidSpec(error) {
  return { valid: false, error, segments: [], normalized: '' };
}

// 支持：1-16、1-15单、2-16双、1-8,10-16、第1-16周、(单周) 等写法
export function parseWeekSpec(spec) {
  const raw = String(spec ?? '').trim();
  if (!raw) return invalidSpec('请输入周次，例如 1-16、1-15单、2-16双');
  const cleaned = raw
    .replace(/[，、；;]/g, ',')
    .replace(/[～~—–－]/g, '-')
    .replace(/[（(]\s*(单|双)\s*[）)]/g, '$1')
    .replace(/单周/g, '单')
    .replace(/双周/g, '双')
    .replace(/第/g, '')
    .replace(/周/g, '')
    .replace(/\s+/g, '');
  const parts = cleaned.split(',').filter(Boolean);
  if (!parts.length) return invalidSpec('周次格式无法识别');
  const segments = [];
  for (const part of parts) {
    const m = /^(\d{1,2})(?:-(\d{1,2}))?(单|双)?$/.exec(part);
    if (!m) return invalidSpec(`无法识别的周次片段「${part}」`);
    const from = Number(m[1]);
    const to = m[2] !== undefined ? Number(m[2]) : from;
    const parity = m[3] === '单' ? 'odd' : m[3] === '双' ? 'even' : null;
    if (from < 1 || to < 1 || from > 60 || to > 60) return invalidSpec(`周次「${part}」超出范围（1-60）`);
    if (from > to) return invalidSpec(`周次范围「${part}」起点大于终点`);
    segments.push({ from, to, parity });
  }
  return { valid: true, error: '', segments, normalized: describeWeekSegments(segments) };
}

export function describeWeekSegments(segments) {
  return (segments || [])
    .map((s) => {
      const range = s.from === s.to ? `第${s.from}周` : `第${s.from}-${s.to}周`;
      return range + (s.parity === 'odd' ? '（单周）' : s.parity === 'even' ? '（双周）' : '');
    })
    .join('、');
}

export function normalizeWeekSpec(spec) {
  const parsed = parseWeekSpec(spec);
  if (!parsed.valid) return String(spec ?? '').trim();
  return parsed.segments
    .map((s) => `${s.from}${s.to === s.from ? '' : `-${s.to}`}${s.parity === 'odd' ? '单' : s.parity === 'even' ? '双' : ''}`)
    .join(',');
}

export function weekMatchesSegment(seg, week) {
  if (week < seg.from || week > seg.to) return false;
  if (seg.parity === 'odd' && week % 2 === 0) return false;
  if (seg.parity === 'even' && week % 2 === 1) return false;
  return true;
}

export function weekSpecMatches(parsed, week) {
  if (!parsed || !parsed.valid) return false;
  return parsed.segments.some((seg) => weekMatchesSegment(seg, week));
}

export function countSpecWeeks(parsed, maxWeek = 30) {
  if (!parsed || !parsed.valid) return 0;
  let count = 0;
  for (let w = 1; w <= maxWeek; w++) {
    if (weekSpecMatches(parsed, w)) count++;
  }
  return count;
}

// active：本周上课；inactive：单双周交替导致本周不上课（课表中淡显「非本周」）；hidden：不显示
export function courseStatusInWeek(course, week) {
  const parsed = parseWeekSpec(course?.weeks);
  if (!parsed.valid) return 'active';
  if (weekSpecMatches(parsed, week)) return 'active';
  const opposite = isOddWeek(week) ? 'even' : 'odd';
  const alternating = parsed.segments.some(
    (seg) => week >= seg.from && week <= seg.to && seg.parity === opposite
  );
  return alternating ? 'inactive' : 'hidden';
}

export function getCoursesForDay(courses, week, day, options = {}) {
  const { includeInactive = true } = options;
  return (courses || [])
    .filter((c) => Number(c.day) === Number(day))
    .map((c) => ({ ...c, status: courseStatusInWeek(c, week) }))
    .filter((c) => c.status === 'active' || (includeInactive && c.status === 'inactive'))
    .sort(
      (a, b) =>
        Number(a.startPeriod) - Number(b.startPeriod) ||
        Number(a.endPeriod) - Number(b.endPeriod) ||
        String(a.name).localeCompare(String(b.name))
    );
}

export function getActiveCoursesInWeek(courses, week) {
  return (courses || [])
    .map((c) => ({ ...c, status: courseStatusInWeek(c, week) }))
    .filter((c) => c.status === 'active');
}

export function timeToMinutes(t) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim());
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function formatMinutes(mins) {
  const total = ((Math.round(mins) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

export function getPeriodRange(periods, startPeriod, endPeriod) {
  const a = (periods || [])[Number(startPeriod) - 1];
  const b = (periods || [])[Number(endPeriod) - 1] || a;
  const start = a?.start || '';
  const end = b?.end || '';
  return { start, end, text: start && end ? `${start}–${end}` : '' };
}

export function periodDurationMinutes(periods, startPeriod, endPeriod) {
  const { start, end } = getPeriodRange(periods, startPeriod, endPeriod);
  return Math.max(0, timeToMinutes(end) - timeToMinutes(start));
}

export function getWeekCourseStats(courses, week, periods) {
  const active = getActiveCoursesInWeek(courses, week);
  const byDay = Array.from({ length: 7 }, () => 0);
  let totalPeriods = 0;
  let totalMinutes = 0;
  for (const c of active) {
    const span = Math.max(1, Number(c.endPeriod) - Number(c.startPeriod) + 1);
    totalPeriods += span;
    byDay[Math.min(6, Math.max(0, Number(c.day) - 1))] += span;
    totalMinutes += periodDurationMinutes(periods, c.startPeriod, c.endPeriod);
  }
  return { activeCourses: active, totalPeriods, totalMinutes, byDay };
}

// 解析 "YYYY-MM-DDTHH:mm"（浏览器本地时间），无时间部分时按当天 23:59 处理
export function parseLocalDateTime(str) {
  if (!str) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(str).trim());
  if (!m) return null;
  return new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    m[4] !== undefined ? Number(m[4]) : 23,
    m[5] !== undefined ? Number(m[5]) : 59
  );
}

export function toLocalDateTimeInput(d) {
  return `${fmtYMD(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
