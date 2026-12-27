import { addDays, fmtYMD, pad2 } from './schedule-logic.js';
import { uid, toast } from './utils.js';

export const STORAGE_KEY = 'study-cockpit-v1';
export const APP_VERSION = '1.0.0';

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
];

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
];

// 依据课表截图整理的示例课表（第 17 周；双周课程在单周显示为「非本周」）
const SEED_COURSES = [
  { name: '复变函数和积分变换', teacher: '鲍江宏', room: 'A1206', campus: '大学城校区', day: 1, startPeriod: 1, endPeriod: 2, weeks: '1-18', color: 'rose' },
  { name: '理论力学I', teacher: '容亮湾', room: 'A2501', campus: '大学城校区', day: 1, startPeriod: 3, endPeriod: 4, weeks: '1-18', color: 'violet' },
  { name: '网球III', teacher: '', room: '大学城校区网球场', campus: '大学城校区', day: 1, startPeriod: 5, endPeriod: 6, weeks: '2-18双', color: 'amber', note: '双周上课，单周在课表中淡显为「非本周」' },
  { name: '毛泽东思想和中国特色社会主义理论体系概论', teacher: '', room: '大学城校区', campus: '大学城校区', day: 2, startPeriod: 5, endPeriod: 6, weeks: '1-18', color: 'blue', note: '截图信息被截断，教室与教师请按教务系统补充' },
  { name: '马克思主义基本原理', teacher: '王晓珍', room: 'A1307', campus: '大学城校区', day: 2, startPeriod: 7, endPeriod: 8, weeks: '1-18', color: 'rose' },
  { name: '电路II', teacher: '曾军', room: 'A3407', campus: '大学城校区', day: 3, startPeriod: 1, endPeriod: 2, weeks: '1-18', color: 'rose' },
  { name: '复变函数和积分变换', teacher: '鲍江宏', room: 'A3207', campus: '大学城校区', day: 3, startPeriod: 3, endPeriod: 4, weeks: '2-18双', color: 'rose', note: '双周上课，单周在课表中淡显为「非本周」' },
  { name: '理论力学I', teacher: '容亮湾', room: 'A2501', campus: '大学城校区', day: 3, startPeriod: 5, endPeriod: 8, weeks: '1-18', color: 'violet' },
  { name: '毛泽东思想和中国特色社会主义理论体系概论', teacher: '', room: '大学城校区', campus: '大学城校区', day: 4, startPeriod: 1, endPeriod: 2, weeks: '1-18', color: 'blue', note: '截图信息被截断，教室与教师请按教务系统补充' },
  { name: '马克思主义理论与实践', teacher: '', room: 'A1207', campus: '大学城校区', day: 4, startPeriod: 5, endPeriod: 6, weeks: '1-18', color: 'blue', note: '截图信息被截断，教师请按教务系统补充' },
  { name: '智能配送管理', teacher: '石永强', room: 'A3203', campus: '大学城校区', day: 4, startPeriod: 9, endPeriod: 10, weeks: '1-18', color: 'blue' },
  { name: '电路II', teacher: '曾军', room: 'A1207', campus: '大学城校区', day: 5, startPeriod: 5, endPeriod: 8, weeks: '1-18', color: 'rose' },
];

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
      title: '理论力学I · 第三章大作业',
      course: '理论力学I',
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
  return {
    settings: {
      semesterStart: `${year}-08-31`,
      totalWeeks: 18,
      campus: '大学城校区',
      periods: clone(DEFAULT_PERIODS),
      reminders: true,
      adapterConfig: {
        jw: { endpoint: '', token: '' },
        vip: { endpoint: '', token: '' },
        course: { endpoint: '', token: '' },
      },
    },
    courses: SEED_COURSES.map((c, i) => normalizeCourse({ ...c, campus: c.campus || '大学城校区', id: `c-seed-${i + 1}` })),
    tasks: seedTasks(),
    notes: {},
    projects: seedProjects(),
    platforms: clone(DEFAULT_PLATFORMS),
  };
}

export function normalizeState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const seed = makeSeedState();
  const s = src.settings && typeof src.settings === 'object' ? src.settings : {};
  const periods =
    Array.isArray(s.periods) && s.periods.length
      ? s.periods.map((p) => ({ start: String(p?.start || '08:00'), end: String(p?.end || '08:45') }))
      : clone(DEFAULT_PERIODS);
  const notes = {};
  if (src.notes && typeof src.notes === 'object') {
    for (const [k, v] of Object.entries(src.notes)) notes[k] = normalizeNote(v);
  }
  return {
    settings: {
      semesterStart: /^\d{4}-\d{2}-\d{2}$/.test(String(s.semesterStart || '')) ? s.semesterStart : seed.settings.semesterStart,
      totalWeeks: clampInt(s.totalWeeks, 1, 60, 18),
      campus: String(s.campus ?? seed.settings.campus),
      periods,
      reminders: s.reminders !== false,
      adapterConfig: { ...seed.settings.adapterConfig, ...(s.adapterConfig && typeof s.adapterConfig === 'object' ? s.adapterConfig : {}) },
    },
    courses: Array.isArray(src.courses) ? src.courses.map(normalizeCourse) : seed.courses,
    tasks: Array.isArray(src.tasks) ? src.tasks.map(normalizeTask) : seed.tasks,
    notes,
    projects: Array.isArray(src.projects) ? src.projects.map(normalizeProject) : seed.projects,
    platforms: Array.isArray(src.platforms) ? src.platforms.map(normalizePlatform) : seed.platforms,
  };
}

function loadState() {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (text) return normalizeState(JSON.parse(text));
  } catch (err) {
    console.warn('[store] 读取本地数据失败，将使用示例数据', err);
  }
  return makeSeedState();
}

export const state = loadState();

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
  try {
    state.settings.lastSavedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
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

// 批量导入课程并编排：replace 覆盖当前课表；merge 仅追加不重复的课程
export function importCourses(candidates, { mode = 'replace' } = {}) {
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
    const existing = new Set(state.courses.map(courseKey));
    for (const c of incoming) {
      const key = courseKey(c);
      if (existing.has(key)) continue;
      existing.add(key);
      state.courses.push(c);
      added++;
    }
  } else {
    state.courses.splice(0, state.courses.length, ...incoming);
    added = incoming.length;
  }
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
  return { app: 'study-cockpit', version: 1, exportedAt: new Date().toISOString(), data: clone(state) };
}

export function importData(rawObj) {
  const data = rawObj && rawObj.app === 'study-cockpit' && rawObj.data ? rawObj.data : rawObj;
  if (!data || typeof data !== 'object' || !('settings' in data || 'courses' in data || 'tasks' in data)) {
    throw new Error('文件格式不正确：不是「学习驾驶舱」的备份文件');
  }
  replaceState(data);
  commit();
}

export function resetDemoData() {
  replaceState(makeSeedState());
  commit();
}

export function clearAllData() {
  const next = makeSeedState();
  next.courses = [];
  next.tasks = [];
  next.projects = [];
  next.notes = {};
  replaceState(next);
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
