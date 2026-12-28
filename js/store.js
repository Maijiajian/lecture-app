import { addDays, fmtYMD, pad2 } from './schedule-logic.js';
import { uid, toast } from './utils.js';
import { APP_VERSION } from './app-version.js';
import { inferTermFromDate, normalizeExceptions, semesterEndDate, semesterTitle } from './semester-logic.js';
import { REPLAY_URL } from './school-links.js';

export const STORAGE_KEY = 'study-cockpit-v2';
export const LEGACY_STORAGE_KEY = 'study-cockpit-v1';
export const SCHEMA_VERSION = 2;
export { APP_VERSION };

export const DEFAULT_PERIODS = [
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
  { start: '20:45', end: '21:30' },
  { start: '21:35', end: '22:20' },
];

// 内置示例课表的版本号：升级后自动把「未改动过的旧示例课表」替换为新版课表
export const SEED_REVISION = 2;
export const SEED_TOTAL_WEEKS = 22;

export const DEFAULT_PLATFORMS = [
  {
    id: 'p-webvpn',
    name: '学校 WebVPN',
    category: 'WebVPN',
    color: 'cyan',
    url: 'https://webvpn.scut.edu.cn/',
    description: '校外访问校内系统的统一入口。先在 WebVPN 登录，再打开教务、课程管理等系统。',
  },
  {
    id: 'p-jw',
    name: '教务管理系统',
    category: '教务',
    color: 'blue',
    url: 'https://xsjw2018-jw.webvpn.scut.edu.cn/jwglxt/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N2151&layout=default',
    description: '课表查询、考试安排、教学周信息（经 WebVPN 访问）。',
  },
  {
    id: 'p-vip',
    name: '维普',
    category: '作业',
    color: 'violet',
    url: 'https://vams.cqvip.com/login.html?suffix=scut',
    description: '维普论文 / 作业与截止时间（SCUT 入口）。',
  },
  {
    id: 'p-course',
    name: '课程管理系统',
    category: '课程',
    color: 'amber',
    url: 'https://ecourse.scut.edu.cn/web/gt/1/index.html?id=11048',
    description: 'SCUT 课程管理系统（ecourse）：课程资料、作业与通知。当前地址为课程页面，可在「校园系统」中编辑为平台首页或其他课程页。',
  },
  {
    id: 'p-replay',
    name: '上课回放',
    category: '课程',
    color: 'rose',
    url: REPLAY_URL,
    description: '课堂录像回放中心（WebVPN）：按课程查看每节课的录制视频，缺课或没听懂可以回看。',
  },
];

// 平台入口的默认集合版本：升级后把新增的默认入口补进老数据里，不覆盖用户自己的修改
export const PLATFORMS_REVISION = 2;

export function mergeDefaultPlatforms(list, revision) {
  const items = Array.isArray(list) ? list.slice() : [];
  if (Number(revision) >= PLATFORMS_REVISION) return items;
  const have = new Set(items.map((p) => p.id));
  for (const d of DEFAULT_PLATFORMS) {
    if (!have.has(d.id)) items.push(clone(d));
  }
  return items;
}

// 依据教务官方课表 PDF（麦家健 2026-2027 学年第 1 学期，打印日期 2026-12-27）整理的完整课表：
// 24 个上课时段，同名课程统一配色；单双周、单次周（如「仅第 13 周」）均已标注
const SEED_COURSES = [
  // 周一
  { name: '复变函数和积分变换', teacher: '鲍江宏', room: 'A1206', campus: '大学城校区', day: 1, startPeriod: 1, endPeriod: 2, weeks: '5-18', color: 'rose', note: '学分 3.0 · 教学班 (2026-2027-1)-040102651-06' },
  { name: '理论力学Ⅰ', teacher: '容亮湾', room: 'A2501', campus: '大学城校区', day: 1, startPeriod: 3, endPeriod: 4, weeks: '5-17', color: 'violet', note: '学分 4.0 · 教学班 (2026-2027-1)-033100983-01' },
  { name: '网球Ⅲ', teacher: '李卫国', room: '大学城校区网球场', campus: '大学城校区', day: 1, startPeriod: 5, endPeriod: 6, weeks: '1-16,21-22', color: 'amber', note: '学分 1.0 · 教学班 (2026-2027-1)-010803-03' },
  { name: '大学物理Ⅲ(二)', teacher: '王小伍', room: 'A1408', campus: '大学城校区', day: 1, startPeriod: 9, endPeriod: 10, weeks: '5-16', color: 'cyan', note: '学分 4.0 · 教学班 (2026-2027-1)-041100341-09' },
  // 周二
  { name: '毛泽东思想和中国特色社会主义理论体系概论', teacher: '李义', room: 'A1206', campus: '大学城校区', day: 2, startPeriod: 5, endPeriod: 6, weeks: '5-18', color: 'blue', note: '学分 2.5 · 教学班 (2026-2027-1)-031101424-12' },
  { name: '马克思主义基本原理', teacher: '王晓珍', room: 'A1307', campus: '大学城校区', day: 2, startPeriod: 7, endPeriod: 8, weeks: '5-18', color: 'green', note: '学分 2.5 · 教学班 (2026-2027-1)-031101522-19' },
  { name: '马克思主义基本原理', teacher: '王晓珍', room: 'A1307', campus: '大学城校区', day: 2, startPeriod: 9, endPeriod: 10, weeks: '1-4', color: 'green', note: '学分 2.5 · 教学班 (2026-2027-1)-031101522-19' },
  // 周三
  { name: '电路Ⅱ', teacher: '曾军', room: 'A3407', campus: '大学城校区', day: 3, startPeriod: 1, endPeriod: 2, weeks: '5-17', color: 'orange', note: '学分 4.0 · 教学班 (2026-2027-1)-024100291-01' },
  { name: '复变函数和积分变换', teacher: '鲍江宏', room: 'A3207', campus: '大学城校区', day: 3, startPeriod: 3, endPeriod: 4, weeks: '6-18双', color: 'rose', note: '学分 3.0 · 双周上课，单周在课表中淡显为「非本周」' },
  { name: '理论力学Ⅰ', teacher: '容亮湾', room: 'A2501', campus: '大学城校区', day: 3, startPeriod: 5, endPeriod: 6, weeks: '17', color: 'violet', note: '学分 4.0 · 仅第 17 周' },
  { name: '理论力学Ⅰ', teacher: '容亮湾', room: 'A2501', campus: '大学城校区', day: 3, startPeriod: 5, endPeriod: 7, weeks: '5-16', color: 'violet', note: '学分 4.0 · 连上 3 节' },
  { name: '大学物理实验(一)', teacher: '杨日福', room: '实验室', campus: '大学城校区', day: 3, startPeriod: 9, endPeriod: 12, weeks: '1-15单', color: 'green', note: '学分 1.0 · 单周连上 4 节（第 9-12 节）' },
  // 周四
  { name: '毛泽东思想和中国特色社会主义理论体系概论', teacher: '李义', room: 'A1207', campus: '大学城校区', day: 4, startPeriod: 1, endPeriod: 2, weeks: '14-17', color: 'blue', note: '学分 2.5 · 教学班 (2026-2027-1)-031101424-12' },
  { name: '大学物理Ⅲ(二)', teacher: '王小伍', room: 'A1408', campus: '大学城校区', day: 4, startPeriod: 5, endPeriod: 6, weeks: '5-11', color: 'cyan', note: '学分 4.0 · 教学班 (2026-2027-1)-041100341-09' },
  { name: '大学物理Ⅲ(二)', teacher: '王小伍', room: '非课室3', campus: '大学城校区', day: 4, startPeriod: 5, endPeriod: 6, weeks: '12', color: 'cyan', note: '学分 4.0 · 仅第 12 周，教室为「非课室3」' },
  { name: '形势与政策', teacher: '卢旺', room: 'A1101', campus: '大学城校区', day: 4, startPeriod: 5, endPeriod: 6, weeks: '13', color: 'amber', note: '学分 2.0 · 仅第 13 周' },
  { name: '马克思主义理论与实践', teacher: '张萌', room: 'A1207', campus: '大学城校区', day: 4, startPeriod: 5, endPeriod: 6, weeks: '16', color: 'green', note: '学分 2.0 · 仅第 16 周' },
  { name: '智能配送管理', teacher: '石永强', room: 'A3203', campus: '大学城校区', day: 4, startPeriod: 9, endPeriod: 10, weeks: '14', color: 'indigo', note: '学分 2.0 · 仅第 14 周' },
  { name: '智能配送管理', teacher: '石永强', room: 'A3203', campus: '大学城校区', day: 4, startPeriod: 9, endPeriod: 11, weeks: '4-13', color: 'indigo', note: '学分 2.0 · 连上 3 节' },
  // 周五
  { name: '电路实验', teacher: '崔瀛', room: '实验室', campus: '大学城校区', day: 5, startPeriod: 1, endPeriod: 4, weeks: '10-13', color: 'indigo', note: '学分 0.5 · 连上 4 节（第 1-4 节）' },
  { name: '电路Ⅱ', teacher: '曾军', room: 'A1207', campus: '大学城校区', day: 5, startPeriod: 5, endPeriod: 6, weeks: '17', color: 'orange', note: '学分 4.0 · 仅第 17 周' },
  { name: '电路Ⅱ', teacher: '曾军', room: 'A1207', campus: '大学城校区', day: 5, startPeriod: 5, endPeriod: 7, weeks: '5-16', color: 'orange', note: '学分 4.0 · 连上 3 节' },
  { name: '大学物理Ⅲ(二)', teacher: '王小伍', room: 'A1408', campus: '大学城校区', day: 5, startPeriod: 9, endPeriod: 10, weeks: '5-16', color: 'cyan', note: '学分 4.0 · 教学班 (2026-2027-1)-041100341-09' },
  // 周六
  { name: '复变函数和积分变换', teacher: '鲍江宏', room: 'A1206', campus: '大学城校区', day: 6, startPeriod: 3, endPeriod: 4, weeks: '2-4', color: 'rose', note: '学分 3.0 · 仅第 2-4 周' },
];

// 旧版（依据课表截图）示例课表的指纹，用于判断本地数据是否「仍是未改动过的旧示例课表」
const LEGACY_SEED_KEYS = [
  '复变函数和积分变换|1|1|2|1-18',
  '理论力学I|1|3|4|1-18',
  '网球III|1|5|6|2-18双',
  '毛泽东思想和中国特色社会主义理论体系概论|2|5|6|1-18',
  '马克思主义基本原理|2|7|8|1-18',
  '电路II|3|1|2|1-18',
  '复变函数和积分变换|3|3|4|2-18双',
  '理论力学I|3|5|8|1-18',
  '毛泽东思想和中国特色社会主义理论体系概论|4|1|2|1-18',
  '马克思主义理论与实践|4|5|6|1-18',
  '智能配送管理|4|9|10|1-18',
  '电路II|5|5|8|1-18',
].sort();

const courseFingerprint = (c) =>
  `${c.name}|${c.day}|${c.startPeriod}|${c.endPeriod}|${c.weeks}`;

export function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

const clampInt = (v, min, max, fallback) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

function normalizeCourse(c) {
  const start = clampInt(c?.startPeriod, 1, 60, 1);
  const end = Math.max(start, clampInt(c?.endPeriod, 1, 60, start));
  return {
    id: c?.id || uid('c'),
    name: String(c?.name || '未命名课程'),
    teacher: String(c?.teacher || ''),
    room: String(c?.room || ''),
    campus: String(c?.campus || ''),
    day: clampInt(c?.day, 1, 7, 1),
    startPeriod: start,
    endPeriod: end,
    weeks: String(c?.weeks || '1-18'),
    color: String(c?.color || 'blue'),
    note: String(c?.note || ''),
    exceptions: normalizeExceptions(c?.exceptions),
  };
}

function normalizeAttachment(a) {
  return {
    id: a?.id || uid('a'),
    name: String(a?.name || '附件'),
    size: Number(a?.size) || 0,
    type: String(a?.type || ''),
    dataUrl: a?.dataUrl ? String(a.dataUrl) : '',
  };
}

function normalizeTask(t) {
  return {
    id: t?.id || uid('t'),
    title: String(t?.title || '未命名任务'),
    course: String(t?.course || ''),
    description: String(t?.description || ''),
    dueAt: String(t?.dueAt || ''),
    priority: ['high', 'medium', 'low'].includes(t?.priority) ? t.priority : 'medium',
    status: ['todo', 'in_progress', 'done'].includes(t?.status) ? t.status : 'todo',
    progress: clampInt(t?.progress, 0, 100, 0),
    source: String(t?.source || 'manual'),
    sourceUrl: String(t?.sourceUrl || ''),
    attachments: Array.isArray(t?.attachments) ? t.attachments.map(normalizeAttachment) : [],
    notes: String(t?.notes || ''),
    createdAt: t?.createdAt || new Date().toISOString(),
    completedAt: t?.completedAt || null,
  };
}

function normalizeProject(p) {
  const milestones = Array.isArray(p?.milestones)
    ? p.milestones
        .map((m) => ({ id: m?.id || uid('ms'), title: String(m?.title || ''), done: !!m?.done }))
        .filter((m) => m.title)
    : [];
  let progress = clampInt(p?.progress, 0, 100, 0);
  if (milestones.length) progress = Math.round((milestones.filter((m) => m.done).length / milestones.length) * 100);
  return {
    id: p?.id || uid('proj'),
    name: String(p?.name || '未命名项目'),
    type: String(p?.type || '其他'),
    status: ['规划中', '进行中', '已完成', '暂停'].includes(p?.status) ? p.status : '规划中',
    description: String(p?.description || ''),
    link: String(p?.link || ''),
    deadline: String(p?.deadline || ''),
    progress,
    milestones,
    createdAt: p?.createdAt || new Date().toISOString(),
  };
}

function normalizePlatform(p) {
  return {
    id: p?.id || uid('p'),
    name: String(p?.name || '未命名平台'),
    category: String(p?.category || '其他'),
    color: String(p?.color || 'blue'),
    url: String(p?.url || ''),
    description: String(p?.description || ''),
  };
}

function normalizeNote(n) {
  const note = {
    done: '',
    study: '',
    problem: '',
    plan: '',
    progress: '',
    misc: '',
    convertedLines: [],
    updatedAt: '',
    ...(n && typeof n === 'object' ? n : {}),
  };
  for (const k of ['done', 'study', 'problem', 'plan', 'progress', 'misc']) note[k] = String(note[k] || '');
  if (!Array.isArray(note.convertedLines)) note.convertedLines = [];
  return note;
}

function seedTasks() {
  const now = new Date();
  const at = (days, h = 23, m = 59) => {
    const d = addDays(now, days);
    return `${fmtYMD(d)}T${pad2(h)}:${pad2(m)}`;
  };
  return [
    normalizeTask({
      id: 't-seed-1',
      title: '复变函数 · 第 17 周作业',
      course: '复变函数和积分变换',
      description: '完成教材第 6 章课后习题，按老师要求提交。',
      dueAt: at(2),
      priority: 'high',
      status: 'todo',
      progress: 20,
      notes: '示例任务，可自由修改或删除。',
      createdAt: now.toISOString(),
    }),
    normalizeTask({
      id: 't-seed-2',
      title: '理论力学Ⅰ · 第三章大作业',
      course: '理论力学Ⅰ',
      description: '整理受力分析过程并完成计算报告。',
      dueAt: at(5),
      priority: 'medium',
      status: 'in_progress',
      progress: 45,
      notes: '示例任务，可自由修改或删除。',
      createdAt: now.toISOString(),
    }),
  ];
}

function seedProjects() {
  const deadline = fmtYMD(addDays(new Date(), 21));
  return [
    normalizeProject({
      id: 'proj-seed-1',
      name: '全国大学生数学建模竞赛',
      type: '比赛',
      status: '规划中',
      description: '组队备赛：分工、往年题训练与论文模板准备。',
      deadline,
      milestones: [
        { id: 'ms-1', title: '确定队友与分工', done: true },
        { id: 'ms-2', title: '完成 2 套往年赛题演练', done: false },
        { id: 'ms-3', title: '整理论文模板与写作规范', done: false },
      ],
      createdAt: new Date().toISOString(),
    }),
  ];
}

export function makeSeedState() {
  const today = new Date();
  // 示例学期：秋季学期从当年 8 月 31 日（周一）开始；若当前在 1-7 月则取上一年
  const year = today.getMonth() + 1 < 8 ? today.getFullYear() - 1 : today.getFullYear();
  const semesterStart = `${year}-08-31`;
  const meta = inferTermFromDate(semesterStart);
  const semester = normalizeSemester({
    id: 'sem-seed-1',
    academicYear: meta.academicYear,
    term: meta.term,
    semesterStart,
    totalWeeks: SEED_TOTAL_WEEKS,
    campus: '大学城校区',
    periods: clone(DEFAULT_PERIODS),
    reminders: true,
    seedRevision: SEED_REVISION,
    adapterConfig: {
      jw: { endpoint: '', token: '' },
      vip: { endpoint: '', token: '' },
      course: { endpoint: '', token: '' },
    },
    courses: SEED_COURSES.map((c, i) => ({ ...c, campus: c.campus || '大学城校区', id: `c-seed-${i + 1}` })),
    tasks: seedTasks(),
    notes: {},
    projects: seedProjects(),
    holidays: [],
  });
  return {
    version: SCHEMA_VERSION,
    activeSemesterId: semester.id,
    semesters: [semester],
    platforms: clone(DEFAULT_PLATFORMS),
    platformsRevision: PLATFORMS_REVISION,
  };
}

/* ---------- 学期：数据模型 ---------- */

export function normalizeHoliday(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.date || '')) ? String(raw.date) : '';
  if (!date) return null;
  const type = raw.type === 'swap' ? 'swap' : 'off';
  const item = { date, type, name: String(raw.name || '').slice(0, 40) };
  if (type === 'swap') {
    const wd = Number(raw.weekday);
    item.weekday = wd >= 1 && wd <= 7 ? Math.round(wd) : 1;
  }
  return item;
}

export function normalizeSemester(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const semesterStart = /^\d{4}-\d{2}-\d{2}$/.test(String(src.semesterStart || src.startDate || ''))
    ? String(src.semesterStart || src.startDate)
    : `${new Date().getFullYear()}-08-31`;
  const meta = inferTermFromDate(semesterStart);
  const periods =
    Array.isArray(src.periods) && src.periods.length
      ? src.periods.map((p) => ({ start: String(p?.start || '08:00'), end: String(p?.end || '08:45') }))
      : clone(DEFAULT_PERIODS);
  const notes = {};
  if (src.notes && typeof src.notes === 'object') {
    for (const [k, v] of Object.entries(src.notes)) notes[k] = normalizeNote(v);
  }
  const holidays = Array.isArray(src.holidays) ? src.holidays.map(normalizeHoliday).filter(Boolean) : [];
  holidays.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return {
    id: src.id || uid('sem'),
    academicYear: String(src.academicYear || meta.academicYear),
    term: Number(src.term) === 2 ? 2 : 1,
    semesterStart,
    totalWeeks: clampInt(src.totalWeeks, 1, 60, SEED_TOTAL_WEEKS),
    campus: String(src.campus ?? '大学城校区'),
    periods,
    reminders: src.reminders !== false,
    seedRevision: clampInt(src.seedRevision, 0, 999, SEED_REVISION),
    lastSavedAt: String(src.lastSavedAt || ''),
    adapterConfig: {
      jw: { endpoint: '', token: '' },
      vip: { endpoint: '', token: '' },
      course: { endpoint: '', token: '' },
      ...(src.adapterConfig && typeof src.adapterConfig === 'object' ? src.adapterConfig : {}),
    },
    archived: !!src.archived,
    createdAt: String(src.createdAt || new Date().toISOString()),
    courses: Array.isArray(src.courses) ? src.courses.map(normalizeCourse) : [],
    tasks: Array.isArray(src.tasks) ? src.tasks.map(normalizeTask) : [],
    notes,
    projects: Array.isArray(src.projects) ? src.projects.map(normalizeProject) : [],
    holidays,
  };
}

// 旧版（单学期）数据 → 多学期结构
function migrateLegacyState(legacy, seed) {
  const s = legacy.settings && typeof legacy.settings === 'object' ? legacy.settings : {};
  let periods =
    Array.isArray(s.periods) && s.periods.length
      ? s.periods.map((p) => ({ start: String(p?.start || '08:00'), end: String(p?.end || '08:45') }))
      : clone(DEFAULT_PERIODS);
  let totalWeeks = clampInt(s.totalWeeks, 1, 60, SEED_TOTAL_WEEKS);
  let courses = Array.isArray(legacy.courses) ? legacy.courses.map(normalizeCourse) : seed.semesters[0].courses;
  const revision = clampInt(s.seedRevision, 0, 999, 0);
  if (revision < SEED_REVISION) {
    // 老版本默认节次只有 10 节：补上第 11、12 节，供实验课连堂使用
    if (
      periods.length < DEFAULT_PERIODS.length &&
      periods.every((p, i) => p.start === DEFAULT_PERIODS[i].start && p.end === DEFAULT_PERIODS[i].end)
    ) {
      periods = clone(DEFAULT_PERIODS);
    }
    // 本地课表仍是旧版示例课表（未改动过）时，换成官方课表 PDF 整理的完整课表
    if (courses.map(courseFingerprint).sort().join(';') === LEGACY_SEED_KEYS.join(';')) {
      courses = seed.semesters[0].courses;
    }
    if (totalWeeks < SEED_TOTAL_WEEKS) totalWeeks = SEED_TOTAL_WEEKS;
  }
  const semester = normalizeSemester({
    ...seed.semesters[0],
    id: 'sem-migrated-1',
    semesterStart: /^\d{4}-\d{2}-\d{2}$/.test(String(s.semesterStart || '')) ? s.semesterStart : seed.semesters[0].semesterStart,
    totalWeeks,
    campus: String(s.campus ?? seed.semesters[0].campus),
    periods,
    reminders: s.reminders !== false,
    seedRevision: SEED_REVISION,
    adapterConfig: { ...seed.semesters[0].adapterConfig, ...(s.adapterConfig && typeof s.adapterConfig === 'object' ? s.adapterConfig : {}) },
    courses,
    tasks: Array.isArray(legacy.tasks) ? legacy.tasks : seed.semesters[0].tasks,
    notes: legacy.notes && typeof legacy.notes === 'object' ? legacy.notes : {},
    projects: Array.isArray(legacy.projects) ? legacy.projects : seed.semesters[0].projects,
    holidays: [],
  });
  return {
    version: SCHEMA_VERSION,
    activeSemesterId: semester.id,
    semesters: [semester],
    platforms: mergeDefaultPlatforms(
      Array.isArray(legacy.platforms) ? legacy.platforms.map(normalizePlatform) : clone(DEFAULT_PLATFORMS),
      legacy.platformsRevision
    ),
    platformsRevision: PLATFORMS_REVISION,
  };
}

export function normalizeState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const seed = makeSeedState();
  if (!Array.isArray(src.semesters) || !src.semesters.length) {
    // 兼容 v1 单学期数据 / 空数据
    if (Array.isArray(src.courses) || src.settings) return migrateLegacyState(src, seed);
    return seed;
  }
  const semesters = src.semesters.map(normalizeSemester);
  const activeSemesterId = semesters.some((s) => s.id === src.activeSemesterId) ? src.activeSemesterId : semesters[0].id;
  const platforms = mergeDefaultPlatforms(
    Array.isArray(src.platforms) ? src.platforms.map(normalizePlatform) : seed.platforms,
    Array.isArray(src.platforms) ? src.platformsRevision : PLATFORMS_REVISION
  );
  return {
    version: SCHEMA_VERSION,
    activeSemesterId,
    semesters,
    platforms,
    platformsRevision: PLATFORMS_REVISION,
  };
}

function loadState() {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (text) return normalizeState(JSON.parse(text));
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) {
      const migrated = normalizeState(JSON.parse(legacy));
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(serialize(migrated)));
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch {
        /* 写入失败时下次再迁移 */
      }
      return migrated;
    }
  } catch (err) {
    console.warn('[store] 读取本地数据失败，将使用示例数据', err);
  }
  return makeSeedState();
}

export const state = loadState();

// 把当前学期（state.semesters 里被选中的那个）绑定到 state 的常用字段上，
// 这样各页面继续用 state.courses / state.tasks / state.notes / state.settings 即可，
// 切换学期只需要重新绑定一次。
function bindSemester() {
  const sem = state.semesters.find((s) => s.id === state.activeSemesterId) || state.semesters[0];
  state.activeSemesterId = sem.id;
  state.settings = sem;
  state.courses = sem.courses;
  state.tasks = sem.tasks;
  state.notes = sem.notes;
  state.projects = sem.projects;
  state.holidays = sem.holidays;
  state.semester = sem;
  return sem;
}

bindSemester();

// 落盘用的结构：只保存学期数据 + 平台等全局信息（state.settings 只是引用，不重复存）
function serialize(src = state) {
  return {
    version: SCHEMA_VERSION,
    activeSemesterId: src.activeSemesterId,
    semesters: src.semesters,
    platforms: src.platforms,
    platformsRevision: PLATFORMS_REVISION,
  };
}

const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emit() {
  for (const fn of listeners) {
    try {
      fn(state);
    } catch (err) {
      console.error(err);
    }
  }
}

export function save() {
  if (typeof localStorage === 'undefined') return false;
  try {
    state.settings.lastSavedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serialize()));
    return true;
  } catch (err) {
    console.warn('[store] 保存失败', err);
    toast('本地存储写入失败：数据量可能超出浏览器限制（附件过大），可移除大附件后重试。', 'error', 4500);
    return false;
  }
}

export function commit() {
  save();
  emit();
}

export function replaceState(next) {
  const normalized = normalizeState(next);
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, normalized);
  bindSemester();
}

/* ---------- 学期管理 ---------- */

export function listSemesters() {
  return state.semesters.slice().sort((a, b) => String(a.semesterStart).localeCompare(String(b.semesterStart)));
}

export function getSemester(id) {
  return state.semesters.find((s) => s.id === id) || null;
}

export function activeSemester() {
  return state.semesters.find((s) => s.id === state.activeSemesterId) || state.semesters[0];
}

export function semesterName(sem) {
  return semesterTitle(sem || state.semester || {});
}

export function semesterRange(sem) {
  const s = sem || state.semester;
  return { start: s.semesterStart, end: semesterEndDate(s.semesterStart, s.totalWeeks) };
}

// 新建学期：可指定第一教学周起始日期，可选从某个已有学期复制课程
export function createSemester({ academicYear, term, semesterStart, totalWeeks, campus, copyFromId = '', setActive = false } = {}) {
  const meta = inferTermFromDate(semesterStart || new Date().toISOString().slice(0, 10));
  const sem = normalizeSemester({
    id: uid('sem'),
    academicYear: academicYear || meta.academicYear,
    term: Number(term) === 2 ? 2 : 1,
    semesterStart,
    totalWeeks: clampInt(totalWeeks, 1, 60, 20),
    campus: campus || state.settings.campus,
    periods: clone(DEFAULT_PERIODS),
    reminders: state.settings.reminders,
    adapterConfig: clone(state.settings.adapterConfig),
    courses: [],
    tasks: [],
    notes: {},
    projects: [],
    holidays: [],
    createdAt: new Date().toISOString(),
  });
  if (copyFromId) {
    const from = getSemester(copyFromId);
    if (from) sem.courses = from.courses.map((c) => normalizeCourse({ ...c, id: uid('c') }));
  }
  state.semesters.push(sem);
  if (setActive) state.activeSemesterId = sem.id;
  bindSemester();
  commit();
  return sem;
}

export function updateSemesterMeta(id, patch = {}) {
  const sem = getSemester(id);
  if (!sem) return null;
  const next = normalizeSemester({ ...sem, ...patch, id: sem.id, courses: sem.courses, tasks: sem.tasks, notes: sem.notes, projects: sem.projects, holidays: sem.holidays });
  // 保留原有数据对象引用，避免页面持有旧引用
  sem.academicYear = next.academicYear;
  sem.term = next.term;
  sem.semesterStart = next.semesterStart;
  sem.totalWeeks = next.totalWeeks;
  sem.campus = next.campus;
  bindSemester();
  commit();
  return sem;
}

export function switchSemester(id) {
  const sem = getSemester(id);
  if (!sem) return false;
  state.activeSemesterId = sem.id;
  bindSemester();
  commit();
  return true;
}

export function setSemesterArchived(id, archived = true) {
  const sem = getSemester(id);
  if (!sem) return null;
  sem.archived = !!archived;
  commit();
  return sem;
}

export function deleteSemester(id) {
  if (state.semesters.length <= 1) return false;
  const idx = state.semesters.findIndex((s) => s.id === id);
  if (idx < 0) return false;
  state.semesters.splice(idx, 1);
  if (!state.semesters.some((s) => s.id === state.activeSemesterId)) {
    state.activeSemesterId = state.semesters[0].id;
  }
  bindSemester();
  commit();
  return true;
}

// 把某个学期的课程复制到另一个学期（用于下学期提前规划）
export function copyCoursesBetween(fromId, toId, { mode = 'merge' } = {}) {
  const from = getSemester(fromId);
  const to = getSemester(toId);
  if (!from || !to || from.id === to.id) return 0;
  const incoming = from.courses.map((c) => normalizeCourse({ ...c, id: uid('c') }));
  if (mode === 'replace') {
    const count = incoming.length;
    to.courses.splice(0, to.courses.length, ...incoming);
    bindSemester();
    commit();
    return count;
  }
  const existing = new Set(to.courses.map(courseKey));
  let added = 0;
  for (const c of incoming) {
    const key = courseKey(c);
    if (existing.has(key)) continue;
    existing.add(key);
    to.courses.push(c);
    added++;
  }
  bindSemester();
  commit();
  return added;
}

/* ---------- 节假日与调休 ---------- */

export function addHoliday(partial = {}) {
  const item = normalizeHoliday(partial);
  if (!item) return null;
  const sem = activeSemester();
  sem.holidays = sem.holidays.filter((h) => h.date !== item.date);
  sem.holidays.push(item);
  sem.holidays.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  state.holidays = sem.holidays;
  commit();
  return item;
}

export function removeHoliday(date) {
  const sem = activeSemester();
  const before = sem.holidays.length;
  sem.holidays = sem.holidays.filter((h) => h.date !== date);
  state.holidays = sem.holidays;
  if (sem.holidays.length !== before) commit();
}

/* ---------- 每日记事本 ---------- */

export function getNote(dateStr, create = false) {
  let note = state.notes[dateStr];
  if (!note && create) {
    note = normalizeNote(null);
    state.notes[dateStr] = note;
  }
  if (note && !Array.isArray(note.convertedLines)) note.convertedLines = [];
  return note || null;
}

export function noteHasContent(note) {
  if (!note) return false;
  return ['done', 'study', 'problem', 'plan', 'progress', 'misc'].some((k) => String(note[k] || '').trim().length > 0);
}

export function noteCharCount(note) {
  if (!note) return 0;
  return ['done', 'study', 'problem', 'plan', 'progress', 'misc'].reduce((n, k) => n + String(note[k] || '').trim().length, 0);
}

export function noteStreak() {
  let streak = 0;
  let cursor = new Date();
  if (!noteHasContent(getNote(fmtYMD(cursor)))) cursor = addDays(cursor, -1);
  while (noteHasContent(getNote(fmtYMD(cursor)))) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/* ---------- 作业与任务 ---------- */

function linkTaskDoneToNote(task) {
  const now = new Date();
  const note = getNote(fmtYMD(now), true);
  const line = `完成任务：${task.title}${task.course ? `（${task.course}）` : ''}`;
  const lines = note.done.split('\n').map((s) => s.trim());
  if (!lines.includes(line)) {
    note.done = note.done.trim() ? `${note.done.replace(/\s+$/, '')}\n${line}` : line;
  }
  note.updatedAt = now.toISOString();
}

export function createTask(partial = {}, { silent = false } = {}) {
  const t = normalizeTask({ createdAt: new Date().toISOString(), ...partial, id: partial.id || uid('t') });
  if (t.status === 'done') {
    if (!t.completedAt) t.completedAt = new Date().toISOString();
    t.progress = 100;
    linkTaskDoneToNote(t);
  }
  state.tasks.unshift(t);
  if (!silent) commit();
  return t;
}

export function updateTask(id, patch, { silent = false } = {}) {
  const t = state.tasks.find((x) => x.id === id);
  if (!t) return null;
  const wasDone = t.status === 'done';
  Object.assign(t, normalizeTask({ ...t, ...patch, id: t.id }));
  if (t.status === 'done' && !wasDone) {
    if (!t.completedAt) t.completedAt = new Date().toISOString();
    t.progress = 100;
    linkTaskDoneToNote(t);
  }
  if (t.status !== 'done' && wasDone) t.completedAt = null;
  if (!silent) commit();
  return t;
}

export function deleteTask(id) {
  const idx = state.tasks.findIndex((t) => t.id === id);
  if (idx >= 0) {
    state.tasks.splice(idx, 1);
    commit();
  }
}

export function toggleTaskDone(id) {
  const t = state.tasks.find((x) => x.id === id);
  if (!t) return null;
  if (t.status === 'done') {
    t.status = 'todo';
    t.completedAt = null;
    if (t.progress >= 100) t.progress = 80;
    commit();
    return { task: t, done: false };
  }
  t.status = 'done';
  t.progress = 100;
  t.completedAt = new Date().toISOString();
  linkTaskDoneToNote(t);
  commit();
  return { task: t, done: true };
}

/* ---------- 课程 ---------- */

export function createCourse(partial = {}) {
  const c = normalizeCourse({ ...partial, id: partial.id || uid('c') });
  state.courses.push(c);
  commit();
  return c;
}

export function updateCourse(id, patch) {
  const c = state.courses.find((x) => x.id === id);
  if (!c) return null;
  Object.assign(c, normalizeCourse({ ...c, ...patch, id: c.id }));
  commit();
  return c;
}

export function deleteCourse(id) {
  const idx = state.courses.findIndex((c) => c.id === id);
  if (idx >= 0) {
    state.courses.splice(idx, 1);
    commit();
  }
}

/* ---------- 教务导入 ---------- */

function courseKey(c) {
  return [c.name, c.day, c.startPeriod, c.endPeriod, c.weeks, c.room].join('|');
}

// 批量导入课程并编排：replace 覆盖目标学期的课表；merge 仅追加不重复的课程
// semesterId 为空时导入到当前学期；指定其它学期则可提前导入下学期课表
export function importCourses(candidates, { mode = 'replace', semesterId = '' } = {}) {
  const target = semesterId ? getSemester(semesterId) || activeSemester() : activeSemester();
  const incoming = [];
  const seen = new Set();
  for (const raw of candidates || []) {
    if (!raw || !raw.name) continue;
    const c = normalizeCourse({ ...raw, id: raw.id || uid('c') });
    const key = courseKey(c);
    if (seen.has(key)) continue;
    seen.add(key);
    incoming.push(c);
  }
  let added = 0;
  if (mode === 'merge') {
    const existing = new Set(target.courses.map(courseKey));
    for (const c of incoming) {
      const key = courseKey(c);
      if (existing.has(key)) continue;
      existing.add(key);
      target.courses.push(c);
      added++;
    }
  } else {
    target.courses.splice(0, target.courses.length, ...incoming);
    added = incoming.length;
  }
  bindSemester();
  commit();
  return added;
}

/* ---------- 项目 ---------- */

export function createProject(partial = {}) {
  const p = normalizeProject({ ...partial, id: partial.id || uid('proj'), createdAt: new Date().toISOString() });
  state.projects.unshift(p);
  commit();
  return p;
}

export function updateProject(id, patch) {
  const p = state.projects.find((x) => x.id === id);
  if (!p) return null;
  Object.assign(p, normalizeProject({ ...p, ...patch, id: p.id }));
  commit();
  return p;
}

export function deleteProject(id) {
  const idx = state.projects.findIndex((p) => p.id === id);
  if (idx >= 0) {
    state.projects.splice(idx, 1);
    commit();
  }
}

/* ---------- 校园平台 ---------- */

export function savePlatform(partial = {}) {
  if (partial.id) {
    const p = state.platforms.find((x) => x.id === partial.id);
    if (p) {
      Object.assign(p, normalizePlatform({ ...p, ...partial, id: p.id }));
      commit();
      return p;
    }
  }
  const created = normalizePlatform({ ...partial, id: partial.id || uid('p') });
  state.platforms.push(created);
  commit();
  return created;
}

export function deletePlatform(id) {
  const idx = state.platforms.findIndex((p) => p.id === id);
  if (idx >= 0) {
    state.platforms.splice(idx, 1);
    commit();
  }
}

/* ---------- 数据导入 / 导出 ---------- */

export function exportPayload() {
  return { app: 'study-cockpit', version: SCHEMA_VERSION, exportedAt: new Date().toISOString(), data: clone(serialize()) };
}

export function importData(rawObj) {
  const data = rawObj && rawObj.app === 'study-cockpit' && rawObj.data ? rawObj.data : rawObj;
  if (!data || typeof data !== 'object' || !('semesters' in data || 'settings' in data || 'courses' in data || 'tasks' in data)) {
    throw new Error('文件格式不正确：不是「学习驾驶舱」的备份文件');
  }
  replaceState(data);
  commit();
}

// 恢复示例数据：只重置「当前学期」的课程 / 任务 / 记事 / 项目，其它学期保留
export function resetDemoData() {
  const seed = makeSeedState().semesters[0];
  const sem = activeSemester();
  sem.courses = seed.courses.map((c) => normalizeCourse({ ...c }));
  sem.tasks = seed.tasks.map((t) => normalizeTask({ ...t }));
  sem.projects = seed.projects.map((p) => normalizeProject({ ...p }));
  sem.notes = {};
  bindSemester();
  commit();
}

export function clearAllData() {
  const sem = activeSemester();
  sem.courses = [];
  sem.tasks = [];
  sem.projects = [];
  sem.notes = {};
  sem.holidays = [];
  bindSemester();
  commit();
}

export function storageSize() {
  try {
    return (localStorage.getItem(STORAGE_KEY) || '').length;
  } catch {
    return 0;
  }
}

export function exportCounts() {
  return {
    courses: state.courses.length,
    tasks: state.tasks.length,
    notes: Object.keys(state.notes).length,
    projects: state.projects.length,
    platforms: state.platforms.length,
  };
}
