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
  const sem = seed.semesters[0];
  assert.equal(sem.courses.length, 24);
  assert.equal(sem.periods.length, 12);
  assert.equal(sem.totalWeeks, 22);
  // 第 17 周（单周）实际上的课：复变 6-18双 在第 17 周不上
  const names = getActiveCoursesInWeek(sem.courses, 17).map((c) => `${c.day}-${c.startPeriod}:${c.name}`);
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
  const sem = next.semesters[0];
  assert.equal(sem.courses.length, 24);
  assert.equal(sem.periods.length, 12);
  assert.equal(sem.totalWeeks, 22);
  assert.equal(sem.notes['2026-12-26'].study, '我的学习收获');
  assert.equal(next.activeSemesterId, sem.id);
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
  const sem = next.semesters[0];
  assert.equal(sem.courses.length, 13);
  assert.ok(sem.courses.some((c) => c.id === 'c-custom'));
  assert.equal(sem.periods.length, 12);
  assert.equal(sem.totalWeeks, 22);
});

test('升级迁移：已是新版本的数据不会被再次改动', () => {
  const current = makeSeedState();
  const edited = normalizeState(current);
  edited.semesters[0].courses.shift();
  const again = normalizeState(JSON.parse(JSON.stringify(edited)));
  assert.equal(again.semesters[0].courses.length, 23);
});

test('多学期：多个学期互不影响，切换当前学期只改绑定的数据', () => {
  const raw = makeSeedState();
  raw.semesters.push({
    id: 'sem-next',
    academicYear: '2026-2027',
    term: 2,
    semesterStart: '2027-03-01',
    totalWeeks: 20,
    courses: [{ id: 'c-next-1', name: '下学期的课', day: 1, startPeriod: 1, endPeriod: 2, weeks: '1-20', color: 'blue' }],
    tasks: [],
    notes: {},
    projects: [],
    holidays: [],
  });
  const next = normalizeState(raw);
  assert.equal(next.semesters.length, 2);
  assert.equal(next.semesters[1].courses.length, 1);
  assert.equal(next.semesters[1].academicYear, '2026-2027');
  assert.equal(next.semesters[1].term, 2);
  assert.equal(next.semesters[1].semesterStart, '2027-03-01');
  // activeSemesterId 无效时回落到第一个学期
  raw.activeSemesterId = 'not-exist';
  assert.equal(normalizeState(raw).activeSemesterId, normalizeState(raw).semesters[0].id);
});

test('平台入口：升级时补上新增的「上课回放」，已是最新版本时不再加回来', () => {
  const migrated = normalizeState(legacyState());
  const replay = migrated.platforms.find((p) => p.id === 'p-replay');
  assert.ok(replay, '老数据升级后应补上上课回放入口');
  assert.ok(replay.url.includes('video-jw-443.webvpn.scut.edu.cn/mobile'));
  assert.equal(replay.name, '上课回放');

  const seed = makeSeedState();
  const removed = { ...seed, platforms: seed.platforms.filter((p) => p.id !== 'p-replay'), platformsRevision: 2 };
  assert.equal(normalizeState(removed).platforms.some((p) => p.id === 'p-replay'), false);
});
