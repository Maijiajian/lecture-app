// 教务系统课表导入：解析正方教务（jwglxt）接口 JSON / 课表页面 HTML / 文本，并自动编排为本站课程数据
import { icon } from './icons.js';
import { COURSE_COLOR_KEYS, courseColor } from './course-colors.js';
import { state, importCourses } from './store.js';
import { esc, openModal, toast, copyText } from './utils.js';
import { parsePdfTimetableFile } from './pdf-timetable.js';
import {
  parseWeekSpec,
  normalizeWeekSpec,
  describeWeekSegments,
  getPeriodRange,
  WEEKDAY_NAMES,
} from './schedule-logic.js';

const CN_DAY = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };

/* ============================ 纯函数解析（可单元测试） ============================ */

export function parseJwDay(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (/^[1-7]$/.test(s)) return Number(s);
  const m = /(?:星期|周)\s*([一二三四五六日天])/.exec(s);
  if (m) return CN_DAY[m[1]];
  const n = Number(s);
  return Number.isInteger(n) && n >= 1 && n <= 7 ? n : null;
}

export function parseJwPeriods(raw) {
  const s = String(raw ?? '')
    .replace(/\s+/g, '')
    .replace(/[节小]/g, '')
    .replace(/[－—–~～至到]/g, '-')
    .replace(/[，、]/g, ',');
  if (!s) return null;
  const nums = s.match(/\d{1,2}/g);
  if (!nums || !nums.length) return null;
  const a = Number(nums[0]);
  const b = Number(nums[nums.length - 1]);
  if (a < 1 || b < 1 || a > 20 || b > 20) return null;
  return { startPeriod: Math.min(a, b), endPeriod: Math.max(a, b) };
}

// 正方教务 zcd 周次写法 → 本站周次表达式：1-16周 / 1-15周(单) / 2-16(双) / 1-8,10-16周
export function parseJwWeeks(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  s = s.split('|')[0];
  s = s
    .replace(/[，、;；]/g, ',')
    .replace(/[～~—–－]/g, '-')
    .replace(/[（(]\s*(单|双)\s*周?\s*[)）]/g, '$1')
    .replace(/单周/g, '单')
    .replace(/双周/g, '双')
    .replace(/第/g, '')
    .replace(/周/g, '')
    .replace(/\s+/g, '');
  if (!s) return '';
  const parts = s.split(',').filter(Boolean);
  if (!parts.length) return '';
  // "1-8,10-16双" 这类整体后缀：若前面各段没有写单/双，则全部适用
  const last = parts[parts.length - 1];
  const trail = /(单|双)$/.exec(last);
  if (trail && parts.length > 1) {
    const pre = parts.slice(0, -1);
    const hasParity = pre.some((p) => /[单双]$/.test(p));
    if (!hasParity) {
      parts[parts.length - 1] = last.slice(0, -1);
      for (let i = 0; i < parts.length; i++) {
        if (!/[单双]$/.test(parts[i])) parts[i] += trail[1];
      }
    }
  }
  const normalized = normalizeWeekSpec(parts.join(','));
  return parseWeekSpec(normalized).valid ? normalized : '';
}

function pick(raw, keys) {
  for (const k of keys) {
    const v = raw[k];
    if (v !== undefined && v !== null && String(v).trim() !== '') return v;
  }
  return '';
}

function cleanRoomAndCampus(roomRaw, campusRaw) {
  let room = String(roomRaw ?? '')
    .trim()
    .replace(/^(教室|上课地点|地点)[:：]\s*/, '');
  let campus = String(campusRaw ?? '').trim();
  const m = /^(.+?校区)\s*(.*)$/.exec(room);
  if (m) {
    if (!campus) campus = m[1];
    room = (m[2] || '').trim();
  }
  room = room.replace(/[;；].*$/, '').trim();
  return { room, campus };
}

export function mapJwItem(raw) {
  if (Array.isArray(raw)) {
    const [name, teacher, room, campus, day, jcs, zcd] = raw;
    return buildJwItem({ name, teacher, room, campus, day, jcs, zcd });
  }
  if (!raw || typeof raw !== 'object') return null;
  return buildJwItem({
    name: pick(raw, ['kcmc', 'kcmcstr', 'courseName', 'name', 'course', '课程名称']),
    teacher: pick(raw, ['xm', 'teacher', 'teacherName', '教师', '任课教师']),
    room: pick(raw, ['cdmc', 'room', 'roomName', 'classroom', '教室', '上课地点']),
    campus: pick(raw, ['xqmc', 'campus', '校区']),
    day: pick(raw, ['xqj', 'day', 'weekday', '星期']),
    jcs: pick(raw, ['jcs', 'jc', 'jcor', 'periods', '节次']),
    zcd: pick(raw, ['zcd', 'zc', 'weeks', '周次']),
  });
}

function buildJwItem(f) {
  const name = String(f.name ?? '').trim();
  if (!name) return null;
  const day = parseJwDay(f.day);
  if (!day) return null;
  const periods = parseJwPeriods(f.jcs);
  if (!periods) return null;
  const weeks = parseJwWeeks(f.zcd);
  const { room, campus } = cleanRoomAndCampus(f.room, f.campus);
  return {
    name,
    teacher: String(f.teacher ?? '')
      .trim()
      .replace(/^(教师|老师|任课教师)[:：]\s*/, ''),
    room,
    campus,
    day,
    startPeriod: periods.startPeriod,
    endPeriod: periods.endPeriod,
    weeks,
    rawWeeks: String(f.zcd ?? ''),
  };
}

export function htmlToLines(html) {
  const text = String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|li|font|tr|td)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
  return text
    .split('\n')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function parseCellLines(lines) {
  const groups = [];
  let cur = [];
  for (const ln of lines) {
    if (/^[-—=_·]{3,}$/.test(ln)) {
      if (cur.length) {
        groups.push(cur);
        cur = [];
      }
    } else {
      cur.push(ln);
    }
  }
  if (cur.length) groups.push(cur);

  const out = [];
  for (const grp of groups) {
    let name = '';
    let weeks = '';
    const rest = [];
    for (const ln of grp) {
      if (!name) {
        name = ln.replace(/^(课程名称?|课程)[:：]\s*/, '').trim();
        continue;
      }
      if (!weeks && /周/.test(ln) && /\d/.test(ln)) {
        weeks = ln;
        continue;
      }
      rest.push(ln);
    }
    if (!name || name.length < 2) continue;
    let teacher = '';
    let room = '';
    let campus = '';
    for (const ln of rest) {
      const cleaned = ln.replace(/^(教师|老师|任课教师|教室|上课地点|地点|校区)[:：]\s*/, '').trim();
      if (!cleaned) continue;
      const cm = /^(.+?校区)\s*(.*)$/.exec(cleaned);
      if (cm && !cm[2].trim()) {
        if (!campus) campus = cm[1];
        continue;
      }
      const looksRoom = /教室|楼|室|场|馆|校区|机房|实验|中心|[A-Z]\d{2,4}/.test(cleaned) || cm;
      if (looksRoom && !room) {
        if (cm) {
          campus = cm[1];
          room = cm[2].trim();
        } else {
          room = cleaned;
        }
      } else if (!teacher) {
        teacher = cleaned;
      }
    }
    out.push({ kcmc: name, xm: teacher, cdmc: room, xqmc: campus, zcd: weeks });
  }
  return out;
}

// 解析教务课表页面里的表格（正方新版/旧版课表网格）
export function parseJwTableElements(tables) {
  const out = [];
  for (const table of Array.from(tables || [])) {
    const rows = Array.from(table.querySelectorAll('tr'));
    if (rows.length < 2) continue;
    let dayMap = null;
    let headerIdx = -1;
    for (let i = 0; i < Math.min(rows.length, 3); i++) {
      const cells = Array.from(rows[i].children);
      const map = {};
      cells.forEach((c, ci) => {
        const t = (c.textContent || '').replace(/\s+/g, '');
        const m = /星期([一二三四五六日天])/.exec(t);
        if (m) map[ci] = m[1] === '天' ? 7 : '一二三四五六日'.indexOf(m[1]) + 1;
      });
      if (Object.keys(map).length >= 5) {
        dayMap = map;
        headerIdx = i;
        break;
      }
    }
    if (!dayMap) continue;

    rows.slice(headerIdx + 1).forEach((row, ri) => {
      const cells = Array.from(row.children);
      if (cells.length < 2) return;
      let startPeriod = ri * 2 + 1;
      let endPeriod = ri * 2 + 2;
      const label = `${cells[0].textContent || ''} ${row.getAttribute('data-jc') || ''}`.replace(/\s+/g, '');
      const p1 = /(?:第)?(\d{1,2})[-~～至,，](\d{1,2})(?:小)?节/.exec(label);
      const p2 = /第([一二三四五六七八])大节/.exec(label);
      const p3 = /(\d{1,2})[,，](\d{1,2})/.exec(label);
      if (p1) {
        startPeriod = Number(p1[1]);
        endPeriod = Number(p1[2]);
      } else if (p2) {
        const k = '一二三四五六七八'.indexOf(p2[1]);
        startPeriod = k * 2 + 1;
        endPeriod = k * 2 + 2;
      } else if (p3) {
        startPeriod = Number(p3[1]);
        endPeriod = Number(p3[2]);
      }

      for (let ci = 1; ci < cells.length; ci++) {
        const day = dayMap[ci];
        if (!day) continue;
        const cell = cells[ci];
        const blocks = cell.querySelectorAll('.kbcontent, [class*="kbcontent"], .timetable_con');
        const list = blocks.length ? Array.from(blocks) : [cell];
        for (const el of list) {
          const lines = htmlToLines(el.innerHTML || el.textContent || '');
          if (!lines.length) continue;
          for (const seg of parseCellLines(lines)) {
            out.push({ ...seg, xqj: day, jcs: `${startPeriod}-${endPeriod}` });
          }
        }
      }
    });
  }
  return out;
}

export function parseJwHtml(html) {
  if (typeof DOMParser === 'undefined') throw new Error('当前环境不支持解析 HTML');
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  return parseJwTableElements(doc.querySelectorAll('table'));
}

// 纯文本行：如「复变函数和积分变换 鲍江宏 1-16周 星期一 第1-2节 大学城校区A1206」
export function parseJwText(text) {
  const out = [];
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const line of lines) {
    const dm = /(?:星期|周)\s*([一二三四五六日天])/.exec(line);
    if (!dm) continue;
    let rest = line;
    let weeksToken = '';
    const wm = /(?:第)?\d{1,2}(?:\s*[-~～]\s*\d{1,2})?(?:\s*[,，]\s*\d{1,2}(?:\s*[-~～]\s*\d{1,2})?)*\s*周(?:\s*[（(]?\s*[单双]周?\s*[)）]?)?/.exec(rest);
    if (wm) {
      weeksToken = wm[0];
      rest = rest.replace(wm[0], ' ');
    }
    rest = rest.replace(/(?:星期|周)\s*[一二三四五六日天]/g, ' ');
    const pm = /第?\s*(\d{1,2})\s*[-~～至,，]\s*(\d{1,2})\s*(?:小)?节/.exec(rest) || /第\s*(\d{1,2})\s*节/.exec(rest);
    if (!pm) continue;
    const startPeriod = Number(pm[1]);
    const endPeriod = pm[2] ? Number(pm[2]) : startPeriod;
    rest = rest.replace(pm[0], ' ');
    const tokens = rest
      .split(/[\s,，;；|\t]+/)
      .map((s) => s.replace(/^[@·\-]+|[@·\-]+$/g, '').trim())
      .filter(Boolean);
    if (!tokens.length) continue;
    const name = tokens.shift();
    let teacher = '';
    let room = '';
    let campus = '';
    for (const tk of tokens) {
      const cm = /^(.+?校区)\s*(.*)$/.exec(tk);
      if (cm) {
        campus = cm[1];
        if (cm[2]) room = cm[2];
        continue;
      }
      if (/教室|楼|室|场|馆|机房|[A-Z]\d{2,4}/.test(tk)) {
        if (!room) room = tk;
        continue;
      }
      if (!teacher) teacher = tk;
    }
    out.push({
      kcmc: name,
      xm: teacher,
      cdmc: room,
      xqmc: campus,
      xqj: CN_DAY[dm[1]],
      jcs: `${startPeriod}-${endPeriod}`,
      zcd: weeksToken,
    });
  }
  return out;
}

export function assignJwColors(items, existingCourses = []) {
  const palette = COURSE_COLOR_KEYS;
  const map = new Map();
  for (const c of existingCourses || []) {
    if (c && c.name && c.color) map.set(c.name, c.color);
  }
  let next = new Set((existingCourses || []).map((c) => c.name)).size;
  for (const it of items) {
    if (map.has(it.name)) {
      it.color = map.get(it.name);
      continue;
    }
    const color = palette[next % palette.length];
    next++;
    map.set(it.name, color);
    it.color = color;
  }
  return items;
}

export function normalizeJwItems(rawItems, options = {}) {
  const { existingCourses = [], totalWeeks = 18, defaultCampus = '' } = options;
  const seen = new Set();
  const result = [];
  for (const raw of rawItems || []) {
    const mapped = mapJwItem(raw);
    if (!mapped) continue;
    const weeks = mapped.weeks || `1-${totalWeeks}`;
    const campus = mapped.campus || defaultCampus || '';
    const item = {
      name: mapped.name,
      teacher: mapped.teacher,
      room: mapped.room,
      campus,
      day: mapped.day,
      startPeriod: mapped.startPeriod,
      endPeriod: mapped.endPeriod,
      weeks,
      note: '',
    };
    const key = [item.name, item.day, item.startPeriod, item.endPeriod, item.weeks, item.room, item.teacher].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  result.sort(
    (a, b) =>
      a.day - b.day ||
      a.startPeriod - b.startPeriod ||
      a.endPeriod - b.endPeriod ||
      a.name.localeCompare(b.name, 'zh-CN')
  );
  return assignJwColors(result, existingCourses);
}

function extractFromJson(data, options) {
  let list = null;
  let format = 'json';
  if (Array.isArray(data)) {
    list = data;
    format = data.length && Array.isArray(data[0]) ? 'tuples' : 'array';
  } else if (data && typeof data === 'object') {
    if (Array.isArray(data.kbList)) {
      list = data.kbList;
      format = 'kbList';
    } else if (Array.isArray(data.items)) {
      list = data.items;
      format = 'items';
    } else if (Array.isArray(data.courses)) {
      list = data.courses;
      format = 'courses';
    } else if (Array.isArray(data.data)) {
      list = data.data;
      format = 'data';
    }
  }
  if (!list) throw new Error('JSON 中未找到 kbList 课表数据（需要正方教务课表查询接口返回的内容）');
  const items = normalizeJwItems(list, options);
  if (!items.length) throw new Error('没有解析到有效课程（可能缺少星期 / 节次信息）');
  return { format, items, skipped: Math.max(0, list.length - items.length) };
}

export function parseJwPayload(input, options = {}) {
  if (typeof input === 'string') {
    const text = input.trim();
    if (!text) throw new Error('请粘贴教务课表数据');
    if (text[0] === '{' || text[0] === '[') {
      let data = null;
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
      if (data !== null) return extractFromJson(data, options);
    }
    if (/<table|<tr|kbcontent/i.test(text) && typeof DOMParser !== 'undefined') {
      const raw = parseJwHtml(text);
      const items = normalizeJwItems(raw, options);
      if (!items.length) throw new Error('未在 HTML 中识别到课表表格，请确认复制的是教务课表查询页面');
      return { format: 'html', items, skipped: Math.max(0, raw.length - items.length) };
    }
    const raw = parseJwText(text);
    const items = normalizeJwItems(raw, options);
    if (!items.length) {
      throw new Error('无法识别数据格式：请粘贴教务系统的 JSON（含 kbList）、课表页面 HTML，或包含「星期 / 节次 / 周次」的文本行');
    }
    return { format: 'text', items, skipped: Math.max(0, raw.length - items.length) };
  }
  if (input && typeof input === 'object') return extractFromJson(input, options);
  throw new Error('没有可导入的课表数据');
}

/* ============================ 书签小助手 ============================ */

export function encodeJwParam(tuples) {
  const bytes = new TextEncoder().encode(JSON.stringify(tuples));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeJwParam(param) {
  if (!param) return [];
  try {
    let s = String(param).trim().replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s);
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

// 运行在教务页面内的函数：源码会被序列化进书签，必须自包含（不引用外部变量）
function jwBookmarkletMain(BASE) {
  const b64 = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const rgb = (r, g, b) => 'rgb(' + r + ',' + g + ',' + b + ')';
  const show = (items, err) => {
    const tuples = (items || []).map((it) => [
      String(it.kcmc || it.name || ''),
      String(it.xm || it.teacher || ''),
      String(it.cdmc || it.room || ''),
      String(it.xqmc || it.campus || ''),
      Number(it.xqj || it.day) || 0,
      String(it.jcs || ''),
      String(it.zcd || ''),
    ]);
    const url = BASE + '\x23/schedule?jw=' + b64(JSON.stringify(tuples));
    const tooLong = url.length > 12000;
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:rgba(4,10,24,.72);display:flex;align-items:center;justify-content:center;font:14px/1.7 system-ui,\"Microsoft YaHei\",sans-serif;';
    const card = document.createElement('div');
    card.style.cssText = 'width:min(92vw,440px);background:' + rgb(16, 29, 60) + ';color:' + rgb(232, 240, 255) + ';border:1px solid ' + rgb(59, 130, 246) + ';border-radius:16px;padding:20px 22px;box-shadow:0 20px 60px rgba(0,0,0,.6);';
    const h = document.createElement('div');
    h.style.cssText = 'font-size:17px;font-weight:700;margin-bottom:8px;';
    h.textContent = items && items.length ? '学习驾驶舱 · 已读取 ' + items.length + ' 条课程记录' : '学习驾驶舱 · 读取失败';
    const msg = document.createElement('div');
    msg.style.cssText = 'font-size:13px;color:' + rgb(159, 180, 216) + ';margin-bottom:14px;white-space:pre-wrap;';
    msg.textContent = items && items.length ? (tooLong ? '数据较多，请先复制课表数据，再打开学习驾驶舱粘贴导入。' : '点击下方按钮打开学习驾驶舱，将自动预览并编排课表。') : (err || '请确认已登录教务系统并打开「个人课表查询」页面。');
    card.appendChild(h);
    card.appendChild(msg);
    if (items && items.length) {
      const a = document.createElement('a');
      a.href = tooLong ? BASE + '\x23/schedule?import=paste' : url;
      a.target = '_blank';
      a.textContent = tooLong ? '复制数据后前往学习驾驶舱' : '打开学习驾驶舱并导入';
      a.style.cssText = 'display:block;text-align:center;padding:10px 14px;border-radius:10px;background:linear-gradient(135deg,' + rgb(59, 130, 246) + ',' + rgb(34, 211, 238) + ');color:' + rgb(4, 18, 43) + ';font-weight:700;text-decoration:none;cursor:pointer;margin-bottom:8px;';
      card.appendChild(a);
      const cp = document.createElement('button');
      cp.type = 'button';
      cp.textContent = '复制课表数据（JSON）';
      cp.style.cssText = 'width:100%;padding:9px 12px;border-radius:10px;border:1px solid rgba(96,165,250,.4);background:rgba(15,30,62,.8);color:' + rgb(232, 240, 255) + ';cursor:pointer;font-size:13px;margin-bottom:8px;';
      cp.addEventListener('click', () => {
        const payload = JSON.stringify(tuples);
        const done = () => { cp.textContent = '已复制，可回到学习驾驶舱粘贴导入'; };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(payload).then(done, () => window.prompt('复制下面的课表数据：', payload));
        } else {
          window.prompt('复制下面的课表数据：', payload);
        }
      });
      card.appendChild(cp);
    }
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '关闭';
    close.style.cssText = 'width:100%;padding:8px 12px;border-radius:10px;border:1px solid rgba(96,165,250,.25);background:transparent;color:' + rgb(159, 180, 216) + ';cursor:pointer;font-size:13px;';
    close.addEventListener('click', () => box.remove());
    card.appendChild(close);
    box.appendChild(card);
    document.body.appendChild(box);
  };
  const toLines = (html) => String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li|font|tr|td)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/\x2339;/gi, "'").split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const parseBlock = (lines) => {
    const groups = [];
    let cur = [];
    lines.forEach((ln) => {
      if (/^[-—=_·]{3,}$/.test(ln)) { if (cur.length) { groups.push(cur); cur = []; } } else cur.push(ln);
    });
    if (cur.length) groups.push(cur);
    const res = [];
    groups.forEach((grp) => {
      let name = '';
      let weeks = '';
      const rest = [];
      grp.forEach((ln) => {
        if (!name) { name = ln.replace(/^(课程名称?|课程)[:：]\s*/, '').trim(); return; }
        if (!weeks && /周/.test(ln) && /\d/.test(ln)) { weeks = ln; return; }
        rest.push(ln);
      });
      if (!name || name.length < 2) return;
      let teacher = '';
      let room = '';
      let campus = '';
      rest.forEach((ln) => {
        const cleaned = ln.replace(/^(教师|老师|任课教师|教室|上课地点|地点|校区)[:：]\s*/, '').trim();
        if (!cleaned) return;
        const cm = /^(.+?校区)\s*(.*)$/.exec(cleaned);
        if (cm && !cm[2].trim()) { if (!campus) campus = cm[1]; return; }
        if ((/教室|楼|室|场|馆|校区|机房|实验|中心|[A-Z]\d{2,4}/.test(cleaned) || cm) && !room) {
          if (cm) { campus = cm[1]; room = cm[2].trim(); } else { room = cleaned; }
        } else if (!teacher) {
          teacher = cleaned;
        }
      });
      res.push({ kcmc: name, xm: teacher, cdmc: room, xqmc: campus, zcd: weeks });
    });
    return res;
  };
  const parseTable = () => {
    const out = [];
    Array.from(document.querySelectorAll('table')).forEach((table) => {
      const rows = Array.from(table.querySelectorAll('tr'));
      if (rows.length < 2) return;
      let dayMap = null;
      let headerIdx = -1;
      for (let i = 0; i < Math.min(rows.length, 3); i++) {
        const map = {};
        Array.from(rows[i].children).forEach((c, ci) => {
          const m = /星期([一二三四五六日天])/.exec((c.textContent || '').replace(/\s+/g, ''));
          if (m) map[ci] = m[1] === '天' ? 7 : '一二三四五六日'.indexOf(m[1]) + 1;
        });
        if (Object.keys(map).length >= 5) { dayMap = map; headerIdx = i; break; }
      }
      if (!dayMap) return;
      rows.slice(headerIdx + 1).forEach((row, ri) => {
        const cells = Array.from(row.children);
        if (cells.length < 2) return;
        let st = ri * 2 + 1;
        let en = ri * 2 + 2;
        const label = ((cells[0].textContent || '') + ' ' + (row.getAttribute('data-jc') || '')).replace(/\s+/g, '');
        const p1 = /(?:第)?(\d{1,2})[-~～至,，](\d{1,2})(?:小)?节/.exec(label);
        const p2 = /第([一二三四五六七八])大节/.exec(label);
        const p3 = /(\d{1,2})[,，](\d{1,2})/.exec(label);
        if (p1) { st = Number(p1[1]); en = Number(p1[2]); }
        else if (p2) { const k = '一二三四五六七八'.indexOf(p2[1]); st = k * 2 + 1; en = k * 2 + 2; }
        else if (p3) { st = Number(p3[1]); en = Number(p3[2]); }
        for (let ci = 1; ci < cells.length; ci++) {
          const day = dayMap[ci];
          if (!day) continue;
          const cell = cells[ci];
          const blocks = cell.querySelectorAll('.kbcontent, [class*="kbcontent"], .timetable_con');
          const list = blocks.length ? Array.from(blocks) : [cell];
          list.forEach((el) => {
            parseBlock(toLines(el.innerHTML || '')).forEach((seg) => {
              out.push({ kcmc: seg.kcmc, xm: seg.xm, cdmc: seg.cdmc, xqmc: seg.xqmc, xqj: day, jcs: st + '-' + en, zcd: seg.zcd });
            });
          });
        }
      });
    });
    return out;
  };
  (async () => {
    const items = [];
    try {
      const xnmEl = document.querySelector('\x23xnm');
      const xqmEl = document.querySelector('\x23xqm');
      const now = new Date();
      const y = now.getFullYear();
      const m = now.getMonth() + 1;
      const defXnm = m >= 8 ? y + '-' + (y + 1) : (y - 1) + '-' + y;
      const defXqm = (m >= 8 || m === 1) ? '3' : '12';
      const params = new URLSearchParams();
      params.set('xnm', xnmEl && xnmEl.value ? xnmEl.value : defXnm);
      params.set('xqm', xqmEl && xqmEl.value ? xqmEl.value : defXqm);
      params.set('kzlx', 'ck');
      const res = await fetch(location.origin + '/jwglxt/kbcx/xskbcx_cxXsKb.html?gnmkdm=N2151', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' },
        body: params.toString(),
      });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch (e) { data = null; }
      if (data && Array.isArray(data.kbList)) {
        data.kbList.forEach((it) => {
          const d = Number(it && it.xqj);
          if (it && it.kcmc && d >= 1 && d <= 7) items.push(it);
        });
      }
    } catch (e) {}
    if (!items.length) {
      try { parseTable().forEach((it) => items.push(it)); } catch (e) {}
    }
    if (!items.length) {
      show([], '没有读取到课表数据：请确认已登录教务系统、打开「个人课表查询」页面，并选择了正确的学年学期。');
      return;
    }
    show(items);
  })();
}

export function buildBookmarkletCode(baseUrl) {
  const base = String(baseUrl || `${location.origin}${location.pathname}`).replace(/\/?$/, '/');
  const code = `(${jwBookmarkletMain.toString()})(${JSON.stringify(base)})`;
  return `javascript:${code.replace(/\r?\n\s*/g, ' ')}`;
}

/* ============================ 导入弹窗 UI ============================ */

function describeWeeks(spec) {
  const parsed = parseWeekSpec(spec);
  return parsed.valid ? describeWeekSegments(parsed.segments) : String(spec || '');
}

function semesterOptions() {
  return state.semesters
    .slice()
    .sort((a, b) => String(a.semesterStart).localeCompare(String(b.semesterStart)))
    .map((s) => {
      const label = `${s.academicYear} 学年 · 第${Number(s.term) === 2 ? '二' : '一'}学期（${s.semesterStart} 起，${s.totalWeeks} 周）`;
      const mark = s.id === state.activeSemesterId ? ' · 当前' : '';
      return `<option value="${esc(s.id)}" ${s.id === state.activeSemesterId ? 'selected' : ''}>${esc(label + mark)}</option>`;
    })
    .join('');
}

function periodText(item) {
  const periods = state.settings.periods;
  const span = item.endPeriod > item.startPeriod ? `${item.startPeriod}-${item.endPeriod}` : `${item.startPeriod}`;
  const range = getPeriodRange(periods, item.startPeriod, item.endPeriod);
  return `第${span}节${range.text ? ` ${range.text}` : ''}`;
}

export function openJwImportModal({ initialItems = null, onDone = null } = {}) {
  const settings = state.settings;
  const jwPlatform = (state.platforms || []).find((p) => p.id === 'p-jw' || p.category === '教务');
  const jwUrl = jwPlatform?.url || '';
  const bookmarkletCode = buildBookmarkletCode(`${location.origin}${location.pathname}`);
  const parseOptions = () => ({
    existingCourses: state.courses,
    totalWeeks: settings.totalWeeks,
    defaultCampus: settings.campus,
  });

  let parsed = null;

  const bodyNode = document.createElement('div');
  bodyNode.className = 'jw-import';
  bodyNode.innerHTML = `
    <div class="jw-source-card">
      <div class="card-head"><h3>${icon('upload', 16)} 方式一：导入教务课表 PDF（推荐）</h3><span class="pill pill-success">最省事</span></div>
      <p class="muted small">在教务系统把课表「打印 / 导出」为 PDF，在这里选择这个 PDF 文件即可：会自动识别星期、节次、周次（含单双周与单次周）、教室与教师，并排好课表。</p>
      <div class="jw-bookmarklet-row">
        <label class="btn btn-primary btn-sm jw-file-btn">${icon('upload', 14)} 选择课表 PDF 文件<input type="file" id="jw-pdf" accept=".pdf,application/pdf" hidden></label>
        <span class="field-hint" id="jw-pdf-status"></span>
      </div>
      <p class="field-hint">PDF 全程在你自己的浏览器里解析，不会上传到任何服务器；支持正方教务课表打印版（包含「星期一 … 星期日」表头的横向课表）。</p>
    </div>

    <div class="jw-source-card">
      <div class="card-head"><h3>${icon('bookmark', 16)} 方式二：书签小助手一键抓取（从教务页面直接读取）</h3><span class="pill pill-success">两步完成</span></div>
      <ol class="jw-steps">
        <li><strong>添加到书签栏</strong>：把下方按钮拖到浏览器书签栏；或点「复制书签代码」，在书签栏新建书签并把代码粘贴为网址。</li>
        <li><strong>在教务页运行</strong>：先在教务系统登录并打开「个人课表查询」页面，再点击书签「导入课表到学习驾驶舱」。</li>
        <li><strong>自动预览编排</strong>：在教务页弹出的浮层里点「打开学习驾驶舱并导入」，本页会自动弹出下方的解析预览，确认后即可完成课表编排。</li>
      </ol>
      <div class="jw-bookmarklet-row">
        <a class="btn btn-primary btn-sm jw-bookmarklet" href="${esc(bookmarkletCode)}" draggable="true" onclick="return false" title="拖到浏览器书签栏使用（不要在本页面直接点击）">${icon('bookmark', 14)} 导入课表到学习驾驶舱（拖到书签栏）</a>
        <button type="button" class="btn btn-sm" id="jw-copy-bookmarklet">${icon('copy', 14)} 复制书签代码</button>
        ${jwUrl ? `<a class="btn btn-sm" href="${esc(jwUrl)}" target="_blank" rel="noopener">${icon('external', 14)} 打开教务系统</a>` : ''}
      </div>
      <p class="field-hint">书签代码只会在你打开的教务页面内运行：读取本页课表数据并交给本网站编排，不会上传到任何第三方服务器，也不会保存你的账号密码。若教务接口无响应，会自动改为读取当前页面上的课表格子。</p>
    </div>

    <div class="jw-source-card">
      <div class="card-head"><h3>${icon('copy', 16)} 方式三：粘贴或导入文件</h3></div>
      <p class="muted small">在教务课表页按 <kbd>Ctrl</kbd>+<kbd>A</kbd> → <kbd>Ctrl</kbd>+<kbd>C</kbd> 全选复制后粘贴到下方；也可以粘贴教务接口返回的 JSON（含 kbList）或选择保存的 .json / .html 文件。</p>
      <textarea id="jw-paste" rows="4" placeholder="粘贴教务课表页内容 / 含 kbList 的 JSON / 每行一条的课表文本…"></textarea>
      <div class="form-actions" style="margin-top: 10px">
        <button type="button" class="btn btn-primary btn-sm" id="jw-parse-btn">${icon('search', 14)} 解析并预览</button>
        <label class="btn btn-sm jw-file-btn">${icon('upload', 14)} 选择 JSON / HTML 文件<input type="file" id="jw-file" accept=".json,.html,.htm,.txt,application/json,text/html,text/plain" hidden></label>
      </div>
    </div>

    <div id="jw-preview"></div>
  `;

  const renderPreview = (wrap) => {
    const previewEl = wrap.querySelector('#jw-preview');
    const confirmBtn = wrap.querySelector('#jw-confirm');
    if (!parsed || !parsed.items.length) {
      previewEl.innerHTML = '';
      if (confirmBtn) confirmBtn.disabled = true;
      return;
    }
    const items = parsed.items;
    const uniqueNames = new Set(items.map((it) => it.name)).size;
    previewEl.innerHTML = `
      <div class="jw-preview-card">
        <div class="card-head">
          <h3>${icon('calendar', 16)} 解析结果预览</h3>
          <span class="pill pill-success">${items.length} 个上课时段 · ${uniqueNames} 门课</span>
        </div>
        <div class="jw-preview-list">
          ${items
            .map(
              (it) => `<div class="jw-preview-row">
                <span class="jw-color-dot" style="background:${courseColor(it.color).bg}"></span>
                <div class="jw-preview-main">
                  <strong>${esc(it.name)}</strong>
                  <small>${WEEKDAY_NAMES[it.day - 1]} · ${esc(periodText(it))} · ${esc(describeWeeks(it.weeks))}${it.room || it.campus ? ` · ${esc([it.campus, it.room].filter(Boolean).join(' '))}` : ''}${it.teacher ? ` · ${esc(it.teacher)}` : ''}</small>
                </div>
              </div>`
            )
            .join('')}
        </div>
        ${parsed.skipped ? `<p class="field-hint">已跳过 ${parsed.skipped} 条无效或重复记录。</p>` : ''}
        <div class="jw-mode">
          <span class="field-label">导入方式：</span>
          <label class="check-inline"><input type="radio" name="jw-mode" value="replace" checked> 覆盖该学期课表（推荐）</label>
          <label class="check-inline"><input type="radio" name="jw-mode" value="merge"> 仅追加新课程（保留现有课程）</label>
        </div>
        <div class="jw-mode">
          <span class="field-label">导入到学期：</span>
          <select id="jw-target-semester" class="jw-semester-select">
            ${semesterOptions()}
          </select>
        </div>
        <p class="field-hint">导入后会自动按课程统一配色、按星期与节次排版；单双周与「非本周」会在课表中自动识别。下学期课表也可以提前导入（先到「学期管理」新建学期即可在这里选到）。</p>
      </div>`;
    if (confirmBtn) confirmBtn.disabled = false;
  };

  const tryParse = (text, wrap, { silent = false } = {}) => {
    try {
      parsed = parseJwPayload(text, parseOptions());
      renderPreview(wrap);
      if (!silent) toast(`解析成功：${parsed.items.length} 个上课时段`, 'success');
      return true;
    } catch (err) {
      parsed = null;
      renderPreview(wrap);
      toast(err?.message || String(err), 'error', 4600);
      return false;
    }
  };

  const tryParsePdf = async (file, wrap) => {
    const statusEl = wrap.querySelector('#jw-pdf-status');
    if (statusEl) statusEl.textContent = '正在解析 PDF…';
    try {
      const buf = await file.arrayBuffer();
      const raw = await parsePdfTimetableFile(buf);
      parsed = parseJwPayload(raw, parseOptions());
      renderPreview(wrap);
      if (statusEl) statusEl.textContent = `已解析「${file.name}」：${parsed.items.length} 个上课时段`;
      toast(`已从 PDF 读取 ${parsed.items.length} 个上课时段，请在下方确认导入`, 'success', 4200);
      const preview = wrap.querySelector('#jw-preview');
      if (preview && preview.scrollIntoView) preview.scrollIntoView({ block: 'nearest' });
    } catch (err) {
      parsed = null;
      renderPreview(wrap);
      if (statusEl) statusEl.textContent = '';
      toast(err?.message || 'PDF 解析失败', 'error', 5200);
    }
  };

  openModal({
    title: '导入课表（课表 PDF / 教务系统）',
    body: bodyNode,
    size: 'lg',
    footer: `<span class="grow"></span><button type="button" class="btn" data-modal-close>取消</button><button type="button" class="btn btn-primary" id="jw-confirm" disabled>${icon('check', 15)} 确认导入并编排课表</button>`,
    onMount(wrap, close) {
      const previewEl = wrap.querySelector('#jw-preview');
      wrap.querySelector('#jw-copy-bookmarklet').addEventListener('click', async () => {
        const ok = await copyText(bookmarkletCode);
        toast(ok ? '书签代码已复制，请在书签栏新建书签并粘贴为网址' : '复制失败，请手动选择按钮拖到书签栏', ok ? 'success' : 'error', 4200);
      });
      wrap.querySelector('#jw-parse-btn').addEventListener('click', () => {
        tryParse(wrap.querySelector('#jw-paste').value, wrap);
      });
      wrap.querySelector('#jw-file').addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
          await tryParsePdf(file, wrap);
          return;
        }
        try {
          const text = await file.text();
          wrap.querySelector('#jw-paste').value = text.length > 200000 ? text.slice(0, 200000) : text;
          tryParse(text, wrap);
        } catch {
          toast('读取文件失败', 'error');
        }
      });
      wrap.querySelector('#jw-pdf').addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        await tryParsePdf(file, wrap);
      });
      wrap.querySelector('#jw-confirm').addEventListener('click', () => {
        if (!parsed || !parsed.items.length) return;
        const mode = (previewEl.querySelector('input[name="jw-mode"]:checked') || { value: 'replace' }).value;
        const targetSelect = previewEl.querySelector('#jw-target-semester');
        const semesterId = targetSelect ? targetSelect.value : '';
        const targetSem = state.semesters.find((s) => s.id === semesterId);
        const incoming = parsed.items.map((it) => ({ ...it }));
        const added = importCourses(incoming, { mode, semesterId });
        const unique = new Set(incoming.map((it) => it.name)).size;
        const where = targetSem && targetSem.id !== state.activeSemesterId ? `（${targetSem.academicYear} 第${targetSem.term === 2 ? '二' : '一'}学期）` : '';
        toast(
          mode === 'replace'
            ? `已导入 ${added} 个上课时段（${unique} 门课）${where}，课表已重新编排`
            : `已追加 ${added} 个新上课时段${where}`,
          'success',
          4200
        );
        close();
        if (onDone) onDone();
      });

      if (initialItems && initialItems.length) {
        try {
          parsed = parseJwPayload(initialItems, parseOptions());
          renderPreview(wrap);
          toast(`已从教务数据读取 ${parsed.items.length} 个上课时段，请确认后导入`, 'info', 3600);
        } catch (err) {
          toast(err?.message || '教务课表数据解析失败', 'error', 4200);
        }
      }
    },
  });
}
