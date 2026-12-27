import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getWeekInfo,
  getWeekDates,
  getWeekday,
  fmtYMD,
  addDays,
  parseWeekSpec,
  normalizeWeekSpec,
  describeWeekSegments,
  weekSpecMatches,
  countSpecWeeks,
  courseStatusInWeek,
  getCoursesForDay,
  getWeekCourseStats,
  periodDurationMinutes,
  parseLocalDateTime,
  parityLabel,
  clampWeek,
} from '../js/schedule-logic.js';

const SEMESTER_START = '2026-08-31';
const PERIODS = [
  { start: '08:50', end: '09:35' },
  { start: '09:40', end: '10:25' },
  { start: '10:40', end: '11:25' },
  { start: '11:30', end: '12:15' },
  { start: '14:00', end: '14:45' },
  { start: '14:50', end: '15:35' },
  { start: '15:45', end: '16:30' },
  { start: '16:35', end: '17:20' },
  { start: '19:00', end: '19:45' },
  { start: '19:50', end: '20:35' },
];

test('周次计算：2026-12-27 是秋季学期第 17 周周日（单周）', () => {
  const info = getWeekInfo('2026-12-27', SEMESTER_START, 18);
  assert.equal(info.week, 17);
  assert.equal(info.weekday, 7);
  assert.equal(info.inSemester, true);
  assert.equal(info.beforeSemester, false);
  assert.equal(parityLabel(17), '单周');
  assert.equal(parityLabel(18), '双周');
});

test('周次边界：开学前与超出总周数', () => {
  const before = getWeekInfo('2026-08-30', SEMESTER_START, 18);
  assert.equal(before.week, 0);
  assert.equal(before.beforeSemester, true);
  assert.equal(before.inSemester, false);

  const lastWeek = getWeekInfo('2027-01-03', SEMESTER_START, 18);
  assert.equal(lastWeek.week, 18);
  assert.equal(lastWeek.inSemester, true);

  const after = getWeekInfo('2027-01-04', SEMESTER_START, 18);
  assert.equal(after.week, 19);
  assert.equal(after.afterSemester, true);
  assert.equal(after.inSemester, false);

  assert.equal(clampWeek(0, 18), 1);
  assert.equal(clampWeek(99, 18), 18);
});

test('第 17 周的日期范围是 12/21 - 12/27', () => {
  const dates = getWeekDates(SEMESTER_START, 17);
  assert.equal(dates.length, 7);
  assert.deepEqual(
    dates.map((d) => fmtYMD(d)),
    ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']
  );
  assert.equal(dates[0].getDay(), 1);
  assert.equal(getWeekday(dates[6]), 7);
  assert.equal(fmtYMD(addDays(dates[0], 6)), '2026-12-27');
});

test('周次表达式解析：范围、单双周、多段与常见写法', () => {
  assert.deepEqual(parseWeekSpec('1-18').segments, [{ from: 1, to: 18, parity: null }]);
  assert.deepEqual(parseWeekSpec('1-15单').segments, [{ from: 1, to: 15, parity: 'odd' }]);
  assert.deepEqual(parseWeekSpec('2-18双').segments, [{ from: 2, to: 18, parity: 'even' }]);
  assert.deepEqual(parseWeekSpec('第1-8周, 10-16周').segments, [
    { from: 1, to: 8, parity: null },
    { from: 10, to: 16, parity: null },
  ]);
  assert.deepEqual(parseWeekSpec('1-16周（双）').segments, [{ from: 1, to: 16, parity: 'even' }]);
  assert.deepEqual(parseWeekSpec('5').segments, [{ from: 5, to: 5, parity: null }]);
  assert.deepEqual(parseWeekSpec('1~16单周').segments, [{ from: 1, to: 16, parity: 'odd' }]);

  assert.equal(parseWeekSpec('').valid, false);
  assert.equal(parseWeekSpec('abc').valid, false);
  assert.equal(parseWeekSpec('10-5').valid, false);
  assert.equal(parseWeekSpec('0-8').valid, false);

  assert.equal(normalizeWeekSpec('第1-16周（双）'), '1-16双');
  assert.equal(normalizeWeekSpec('1-8, 10-16'), '1-8,10-16');
  assert.equal(describeWeekSegments(parseWeekSpec('1-15单').segments), '第1-15周（单周）');
});

test('单双周匹配与次数统计', () => {
  const odd = parseWeekSpec('1-15单');
  const even = parseWeekSpec('2-16双');
  assert.equal(weekSpecMatches(odd, 1), true);
  assert.equal(weekSpecMatches(odd, 2), false);
  assert.equal(weekSpecMatches(odd, 15), true);
  assert.equal(weekSpecMatches(odd, 16), false);

  assert.equal(weekSpecMatches(even, 1), false);
  assert.equal(weekSpecMatches(even, 2), true);
  assert.equal(weekSpecMatches(even, 16), true);
  assert.equal(weekSpecMatches(even, 18), false);

  const multi = parseWeekSpec('1-4,7-8单');
  assert.equal(weekSpecMatches(multi, 3), true);
  assert.equal(weekSpecMatches(multi, 6), false);
  assert.equal(weekSpecMatches(multi, 7), true);
  assert.equal(weekSpecMatches(multi, 8), false);

  assert.equal(countSpecWeeks(parseWeekSpec('1-18'), 18), 18);
  assert.equal(countSpecWeeks(odd, 18), 8);
  assert.equal(countSpecWeeks(even, 18), 8);
  assert.equal(countSpecWeeks(parseWeekSpec('17-18'), 18), 2);
});

test('课程在本周的显示状态：active / inactive（非本周）/ hidden', () => {
  const evenCourse = { weeks: '2-18双' };
  assert.equal(courseStatusInWeek(evenCourse, 17), 'inactive');
  assert.equal(courseStatusInWeek(evenCourse, 18), 'active');
  assert.equal(courseStatusInWeek(evenCourse, 19), 'hidden');
  assert.equal(courseStatusInWeek(evenCourse, 1), 'hidden');

  const fullCourse = { weeks: '1-18' };
  assert.equal(courseStatusInWeek(fullCourse, 17), 'active');
  assert.equal(courseStatusInWeek(fullCourse, 19), 'hidden');

  const oddCourse = { weeks: '1-15单' };
  assert.equal(courseStatusInWeek(oddCourse, 14), 'inactive');
  assert.equal(courseStatusInWeek(oddCourse, 16), 'hidden');
  assert.equal(courseStatusInWeek(oddCourse, 17), 'hidden');
});

test('按天筛选课程：排序、包含/排除非本周', () => {
  const courses = [
    { id: 'a', name: '理论力学I', day: 1, startPeriod: 3, endPeriod: 4, weeks: '1-18' },
    { id: 'b', name: '网球III', day: 1, startPeriod: 5, endPeriod: 6, weeks: '2-18双' },
    { id: 'c', name: '复变函数', day: 1, startPeriod: 1, endPeriod: 2, weeks: '1-18' },
    { id: 'd', name: '电路II', day: 5, startPeriod: 5, endPeriod: 8, weeks: '1-18' },
  ];
  const withInactive = getCoursesForDay(courses, 17, 1);
  assert.deepEqual(
    withInactive.map((c) => [c.id, c.status]),
    [
      ['c', 'active'],
      ['a', 'active'],
      ['b', 'inactive'],
    ]
  );
  const activeOnly = getCoursesForDay(courses, 17, 1, { includeInactive: false });
  assert.deepEqual(activeOnly.map((c) => c.id), ['c', 'a']);
  assert.deepEqual(getCoursesForDay(courses, 17, 7), []);
});

test('本周课时统计：单双周只计本周实际课程', () => {
  const courses = [
    { day: 1, startPeriod: 1, endPeriod: 2, weeks: '1-18' },
    { day: 1, startPeriod: 5, endPeriod: 6, weeks: '2-18双' },
    { day: 3, startPeriod: 5, endPeriod: 8, weeks: '1-18' },
  ];
  const stats = getWeekCourseStats(courses, 17, PERIODS);
  assert.equal(stats.activeCourses.length, 2);
  assert.equal(stats.totalPeriods, 6);
  assert.deepEqual(stats.byDay, [2, 0, 4, 0, 0, 0, 0]);
  assert.equal(stats.totalMinutes, 95 + 200);

  const evenStats = getWeekCourseStats(courses, 18, PERIODS);
  assert.equal(evenStats.activeCourses.length, 3);
  assert.equal(evenStats.totalPeriods, 8);
});

test('节次时长与本地截止时间解析', () => {
  assert.equal(periodDurationMinutes(PERIODS, 1, 2), 95);
  assert.equal(periodDurationMinutes(PERIODS, 5, 8), 200);
  const due = parseLocalDateTime('2026-12-30T23:59');
  assert.equal(fmtYMD(due), '2026-12-30');
  assert.equal(due.getHours(), 23);
  assert.equal(due.getMinutes(), 59);
  const dateOnly = parseLocalDateTime('2026-12-30');
  assert.equal(dateOnly.getHours(), 23);
  assert.equal(parseLocalDateTime(''), null);
});
