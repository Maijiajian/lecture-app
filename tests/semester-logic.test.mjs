import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWeekTable,
  buildWeekGrid,
  countCourseSessions,
  describeException,
  getSessionsForDate,
  holidayLabel,
  inferTermFromDate,
  normalizeExceptions,
  resolveHoliday,
  semesterContains,
  semesterEndDate,
  semesterProgress,
  semesterTitle,
} from '../js/semester-logic.js';

test('学期元数据：学年与学期推断、标题、结束日期', () => {
  assert.deepEqual(inferTermFromDate('2026-08-31'), { academicYear: '2026-2027', term: 1 });
  assert.deepEqual(inferTermFromDate('2027-03-01'), { academicYear: '2026-2027', term: 2 });
  assert.deepEqual(inferTermFromDate('2027-01-11'), { academicYear: '2026-2027', term: 1 });
  assert.equal(semesterTitle({ academicYear: '2026-2027', term: 2 }), '2026-2027 学年 · 第二学期');
  assert.equal(semesterEndDate('2027-03-01', 20), '2027-07-18');
});

test('教学周表：按第一教学周自动排布每周日期与单双周', () => {
  const rows = buildWeekTable('2027-03-01', 20);
  assert.equal(rows.length, 20);
  assert.equal(rows[0].start, '2027-03-01');
  assert.equal(rows[0].end, '2027-03-07');
  assert.equal(rows[0].parity, '单');
  assert.equal(rows[0].label, '3/1–3/7');
  assert.equal(rows[1].parity, '双');
  assert.equal(rows[19].start, '2027-07-12');
  assert.equal(rows[19].end, '2027-07-18');
  assert.equal(rows[19].parity, '双');
});

test('学期进度与是否在学期内', () => {
  const sem = { semesterStart: '2026-08-31', totalWeeks: 22 };
  const p17 = semesterProgress(sem, '2026-12-21');
  assert.equal(p17.week, 17);
  assert.equal(p17.inSemester, true);
  assert.equal(p17.percent, Math.round((17 / 22) * 100));
  assert.equal(semesterProgress(sem, '2026-08-01').before, true);
  assert.equal(semesterProgress(sem, '2027-03-01').after, true);
  assert.equal(semesterContains(sem, '2026-12-21'), true);
  assert.equal(semesterContains(sem, '2027-03-01'), false);
});

const COURSES = [
  { id: 'a', name: '理论力学', day: 1, startPeriod: 3, endPeriod: 4, weeks: '1-16' },
  { id: 'b', name: '双周课', day: 3, startPeriod: 1, endPeriod: 2, weeks: '2-16双' },
  { id: 'c', name: '单次课', day: 5, startPeriod: 5, endPeriod: 6, weeks: '13' },
];

test('节假日停课：当天什么课都没有', () => {
  const holidays = [{ date: '2026-12-21', type: 'off', name: '校庆' }];
  assert.equal(resolveHoliday('2026-12-21', holidays).type, 'off');
  assert.equal(holidayLabel(holidays[0]), '停课（校庆）');
  const sessions = getSessionsForDate({ courses: COURSES, week: 17, dateStr: '2026-12-21', holidays });
  assert.equal(sessions.length, 0);
});

test('调休补课：周六按周一的课表上课，且仍按当周单双周判断', () => {
  const holidays = [{ date: '2026-12-26', type: 'swap', weekday: 1, name: '补周一课' }];
  assert.equal(holidayLabel(holidays[0]), '调休上课：按周一课表（补周一课）');
  // 第 15 周：周一的「理论力学 1-16」在本周内应上
  const sessions = getSessionsForDate({ courses: COURSES, week: 15, dateStr: '2026-12-26', holidays });
  assert.deepEqual(sessions.map((s) => s.name), ['理论力学']);
  assert.equal(sessions[0].swappedIn, true);
});

test('一周网格：包含停课 / 调休标记与每天的实际课程', () => {
  const weekDates = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'];
  const holidays = [
    { date: '2026-12-21', type: 'off', name: '校庆' },
    { date: '2026-12-26', type: 'swap', weekday: 5, name: '补周五课' },
  ];
  const grid = buildWeekGrid({ courses: COURSES, week: 13, weekDates, holidays });
  assert.equal(grid[0].off, true);
  assert.equal(grid[0].courses.length, 0);
  assert.equal(grid[5].swapped, true);
  // 周六补周五的课：第 13 周有「单次课」
  assert.deepEqual(grid[5].courses.map((c) => c.name), ['单次课']);
  // 周三的双周课在第 13 周（单周）不上，但会在网格里以 inactive 出现
  const inactive = grid[2].courses.find((c) => c.name === '双周课');
  assert.equal(inactive.status, 'inactive');
});

test('其它周次（幽灵块）：includeOutOfRange 打开时才返回，状态为 outofrange', () => {
  const holidays = [];
  const before = getSessionsForDate({ courses: COURSES, week: 17, dateStr: '2026-12-25', holidays, includeInactive: true });
  assert.equal(before.length, 0); // 单次课只在第 13 周
  const after = getSessionsForDate({ courses: COURSES, week: 17, dateStr: '2026-12-25', holidays, includeInactive: true, includeOutOfRange: true });
  assert.deepEqual(after.map((c) => [c.name, c.status]), [['单次课', 'outofrange']]);
});

test('单门课的一次性停课 / 调课', () => {
  const exceptions = normalizeExceptions([
    { date: '2026-12-21', action: 'cancel', note: '老师出差' },
    { date: '2026-12-28', action: 'move', toDate: '2026-12-31', toStartPeriod: 9, toEndPeriod: 10, room: 'B101' },
  ]);
  assert.equal(exceptions.length, 2);
  assert.equal(describeException(exceptions[0]), '2026-12-21 停课一次（老师出差）');
  assert.equal(describeException(exceptions[1]), '2026-12-28 调到 2026-12-31 第 9-10 节 @B101');

  const courses = [{ ...COURSES[0], exceptions }];
  // 停课那次不上
  assert.equal(getSessionsForDate({ courses, week: 17, dateStr: '2026-12-21' }).length, 0);
  // 调课当天原时间不上，改到 12-31 的 9-10 节
  assert.equal(getSessionsForDate({ courses, week: 18, dateStr: '2026-12-28' }).length, 0);
  const moved = getSessionsForDate({ courses, week: 18, dateStr: '2026-12-31' });
  assert.equal(moved.length, 1);
  assert.equal(moved[0].startPeriod, 9);
  assert.equal(moved[0].room, 'B101');
  assert.equal(moved[0].movedFrom, '2026-12-28');
});

test('课程次数统计会扣掉停课的那一次', () => {
  const withCancel = { ...COURSES[0], exceptions: [{ date: '2026-12-21', action: 'cancel' }] };
  assert.equal(countCourseSessions(COURSES[0], 22, []), 16);
  assert.equal(countCourseSessions(withCancel, 22, []), 15);
});
