import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSeedState, normalizeState, DEFAULT_PERIODS } from '../js/store.js';
import { getActiveCoursesInWeek } from '../js/schedule-logic.js';

// 旧版（按课表截图整理）示例课表：用于验证升级时是否被替换
const LEGACY_COURSES = [
  ['复变函数和积分变换', 1, 1, 2, '1-18'],
  ['理论力学I', 1, 3, 4, '1-18'],
  ['网球III', 1, 5, 6, '2-18双'],
  ['毛泽东思想和中国特色社会主义理论体系概论', 2, 5, 6, '1-18'],
  ['马克思主义基本原理', 2, 7, 8, '1-18'],
  ['电路II', 3, 1, 2, '1-18'],
  ['复变函数和积分变换', 3, 3, 4, '2-18双'],
  ['理论力学I', 3, 5, 8, '1-18'],
  ['毛泽东思想和中国特色社会主义理论体系概论', 4, 1, 2, '1-18'],
  ['马克思主义理论与实践', 4, 5, 6, '1-18'],
  ['智能配送管理', 4, 9, 10, '1-18'],
  ['电路II', 5, 5, 8, '1-18'],
].map(([name, day, startPeriod, endPeriod, weeks], i) => ({
  id: `c-seed-${i + 1}`,
  name,
  teacher: '',
  room: '',
  campus: '大学城校区',
  day,
  startPeriod,
  endPeriod,
  weeks,
  color: 'rose',
  note: '',
}));

const legacyState = () => ({
  settings: {
    semesterStart: '2026-08-31',
    totalWeeks: 18,
    campus: '大学城校区',
    reminders: true,
    periods: DEFAULT_PERIODS.slice(0, 10).map((p) => ({ ...p })),
  },
  courses: LEGACY_COURSES.map((c) => ({ ...c })),
  tasks: [],
  notes: { '2026-12-26': { study: '我的学习收获' } },
  projects: [],
  platforms: [],
});

test('内置课表：官方课表 PDF 的 24 个上课时段与 12 节次 / 22 周', () => {
  const seed = makeSeedState();
  assert.equal(seed.courses.length, 24);
  assert.equal(seed.settings.periods.length, 12);
  assert.equal(seed.settings.totalWeeks, 22);
  // 第 17 周（单周）实际上的课：复变 6-18双 在第 17 周不上
  const names = getActiveCoursesInWeek(seed.courses, 17).map((c) => `${c.day}-${c.startPeriod}:${c.name}`);
  assert.deepEqual(names.sort(), [
    '1-1:复变函数和积分变换',
    '1-3:理论力学Ⅰ',
    '2-5:毛泽东思想和中国特色社会主义理论体系概论',
    '2-7:马克思主义基本原理',
    '3-1:电路Ⅱ',
    '3-5:理论力学Ⅰ',
    '4-1:毛泽东思想和中国特色社会主义理论体系概论',
    '5-5:电路Ⅱ',
  ].sort());
});

test('升级迁移：未改动过的旧示例课表被替换为 PDF 课表，记事等数据保留', () => {
  const next = normalizeState(legacyState());
  assert.equal(next.courses.length, 24);
  assert.equal(next.settings.periods.length, 12);
  assert.equal(next.settings.totalWeeks, 22);
  assert.equal(next.notes['2026-12-26'].study, '我的学习收获');
});

test('升级迁移：用户自己改过的课表不被覆盖，只补节次与总周数', () => {
  const custom = legacyState();
  custom.courses.push({
    id: 'c-custom',
    name: '自建课程',
    day: 7,
    startPeriod: 1,
    endPeriod: 2,
    weeks: '1-8',
    color: 'blue',
  });
  const next = normalizeState(custom);
  assert.equal(next.courses.length, 13);
  assert.ok(next.courses.some((c) => c.id === 'c-custom'));
  assert.equal(next.settings.periods.length, 12);
  assert.equal(next.settings.totalWeeks, 22);
});

test('升级迁移：已是新版本的数据不会被再次改动', () => {
  const current = makeSeedState();
  const edited = normalizeState(current);
  edited.courses.shift();
  const again = normalizeState(JSON.parse(JSON.stringify(edited)));
  assert.equal(again.courses.length, 23);
});
