// 课表 PDF 解析：内置极简 PDF 文本提取（FlateDecode + UniGB-UCS2 / ToUnicode 字体），
// 再按「星期表头 + 每列文本」还原成课表时段。全部在浏览器本地完成，不上传文件。

const WS = new Set([' ', '\n', '\r', '\t', '\f', '\0']);
const DELIM = new Set(['(', ')', '<', '>', '[', ']', '{', '}', '/', '%']);

const CN_DAY = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };

function latin1(bytes) {
  let out = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return out;
}

function bytesFromString(str) {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

function hexToByteString(hex) {
  const clean = String(hex || '').replace(/[^0-9a-fA-F]/g, '');
  const padded = clean.length % 2 ? `${clean}0` : clean;
  let out = '';
  for (let i = 0; i < padded.length; i += 2) out += String.fromCharCode(parseInt(padded.slice(i, i + 2), 16));
  return out;
}

function hexToUtf16(hex) {
  const clean = String(hex || '').replace(/[^0-9a-fA-F]/g, '');
  const padded = clean.length % 4 ? clean.padStart(Math.ceil(clean.length / 4) * 4, '0') : clean;
  let out = '';
  for (let i = 0; i < padded.length; i += 4) out += String.fromCharCode(parseInt(padded.slice(i, i + 4), 16));
  return out;
}

/* ---------------- 极简 PDF 词法 / 对象解析 ---------------- */

function skipWs(src, i) {
  for (;;) {
    while (i < src.length && WS.has(src[i])) i++;
    if (src[i] === '%') {
      while (i < src.length && src[i] !== '\n' && src[i] !== '\r') i++;
      continue;
    }
    return i;
  }
}

function readLiteral(src, i) {
  let depth = 1;
  let out = '';
  let j = i + 1;
  while (j < src.length && depth > 0) {
    const ch = src[j];
    if (ch === '\\') {
      const nx = src[j + 1];
      if (nx === 'n') { out += '\n'; j += 2; continue; }
      if (nx === 'r') { out += '\r'; j += 2; continue; }
      if (nx === 't') { out += '\t'; j += 2; continue; }
      if (nx === 'b') { out += '\b'; j += 2; continue; }
      if (nx === 'f') { out += '\f'; j += 2; continue; }
      if (nx === '\n' || nx === '\r') {
        j += 2;
        if (nx === '\r' && src[j] === '\n') j++;
        continue;
      }
      if (nx >= '0' && nx <= '7') {
        let oct = '';
        let k = j + 1;
        while (oct.length < 3 && src[k] >= '0' && src[k] <= '7') oct += src[k++];
        out += String.fromCharCode(parseInt(oct, 8) & 0xff);
        j = k;
        continue;
      }
      out += nx === undefined ? '' : nx;
      j += 2;
      continue;
    }
    if (ch === '(') { depth++; out += ch; j++; continue; }
    if (ch === ')') {
      depth--;
      j++;
      if (depth === 0) break;
      out += ch;
      continue;
    }
    out += ch;
    j++;
  }
  return [out, j];
}

function readToken(src, i) {
  i = skipWs(src, i);
  const c = src[i];
  if (c === undefined) return [null, i];
  if (c === '<') {
    if (src[i + 1] === '<') return [{ t: 'dictStart' }, i + 2];
    const end = src.indexOf('>', i);
    const stop = end < 0 ? src.length : end;
    return [{ t: 'hex', raw: src.slice(i + 1, stop) }, stop + 1];
  }
  if (c === '>') {
    if (src[i + 1] === '>') return [{ t: 'dictEnd' }, i + 2];
    return [{ t: 'kw', value: '>' }, i + 1];
  }
  if (c === '[') return [{ t: 'arrStart' }, i + 1];
  if (c === ']') return [{ t: 'arrEnd' }, i + 1];
  if (c === '(') {
    const [raw, next] = readLiteral(src, i);
    return [{ t: 'str', raw }, next];
  }
  if (c === '/') {
    let j = i + 1;
    let name = '';
    while (j < src.length && !WS.has(src[j]) && !DELIM.has(src[j])) j++;
    name = src.slice(i + 1, j).replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    return [{ t: 'name', value: name }, j];
  }
  let j = i;
  while (j < src.length && !WS.has(src[j]) && !DELIM.has(src[j])) j++;
  const word = src.slice(i, j);
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(word)) return [{ t: 'num', value: Number(word) }, j];
  return [{ t: 'kw', value: word }, j];
}

// 解析一个 PDF 值（数组 / 字典 / 名字 / 字符串 / 数字 / 间接引用）
function parseValue(src, i) {
  const [tok, next] = readToken(src, i);
  if (!tok) return [null, next];
  if (tok.t === 'dictStart') {
    const dict = {};
    let j = next;
    for (;;) {
      const [t2, n2] = readToken(src, j);
      if (!t2 || t2.t === 'dictEnd' || t2.t === 'kw') { j = n2; break; }
      if (t2.t !== 'name') { j = n2; continue; }
      const [val, n3] = parseValue(src, n2);
      dict[t2.value] = val;
      j = n3;
    }
    return [dict, j];
  }
  if (tok.t === 'arrStart') {
    const arr = [];
    let j = next;
    for (;;) {
      const [t2, n2] = readToken(src, j);
      if (!t2 || t2.t === 'arrEnd') { j = n2; break; }
      const [val, n3] = parseValue(src, j);
      arr.push(val);
      j = n3;
    }
    return [arr, j];
  }
  if (tok.t === 'num') {
    if (Number.isInteger(tok.value)) {
      const [t2, n2] = readToken(src, next);
      if (t2 && t2.t === 'num' && Number.isInteger(t2.value)) {
        const [t3, n3] = readToken(src, n2);
        if (t3 && t3.t === 'kw' && t3.value === 'R') return [{ ref: tok.value }, n3];
      }
    }
    return [tok.value, next];
  }
  if (tok.t === 'name') return [{ name: tok.value }, next];
  if (tok.t === 'hex') return [{ str: hexToByteString(tok.raw) }, next];
  if (tok.t === 'str') return [{ str: tok.raw }, next];
  if (tok.t === 'kw') {
    if (tok.value === 'true') return [true, next];
    if (tok.value === 'false') return [false, next];
    if (tok.value === 'null') return [null, next];
    return [{ kw: tok.value }, next];
  }
  return [null, next];
}

function scanObjects(src) {
  const objects = new Map();
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m;
  while ((m = re.exec(src))) {
    const num = Number(m[1]);
    const start = m.index + m[0].length;
    let value = null;
    let afterValue = start;
    try {
      [value, afterValue] = parseValue(src, start);
    } catch {
      value = null;
      afterValue = start;
    }
    let j = skipWs(src, afterValue);
    let stream = null;
    if (src.startsWith('stream', j)) {
      let dataStart = j + 6;
      if (src[dataStart] === '\r') dataStart++;
      if (src[dataStart] === '\n') dataStart++;
      const lenVal = value && typeof value === 'object' ? value.Length : undefined;
      const len = typeof lenVal === 'number' ? lenVal : NaN;
      let dataEnd;
      if (Number.isFinite(len) && len > 0) {
        dataEnd = dataStart + len;
      } else {
        const es = src.indexOf('endstream', dataStart);
        dataEnd = es < 0 ? src.length : es;
      }
      stream = bytesFromString(src.slice(dataStart, dataEnd));
      const es = src.indexOf('endstream', dataEnd);
      const eo = src.indexOf('endobj', es < 0 ? dataEnd : es);
      j = eo < 0 ? src.length : eo;
    } else {
      const eo = src.indexOf('endobj', afterValue);
      j = eo < 0 ? src.length : eo;
    }
    objects.set(num, { value, stream });
    re.lastIndex = Math.max(re.lastIndex, j + 1);
  }
  return objects;
}

const isRef = (v) => !!v && typeof v === 'object' && typeof v.ref === 'number';
const deref = (v, objects) => (isRef(v) ? objects.get(v.ref)?.value ?? null : v);
const derefEntry = (v, objects) => (isRef(v) ? objects.get(v.ref) ?? null : null);

async function inflateBytes(bytes) {
  if (typeof DecompressionStream === 'undefined') return null;
  for (const fmt of ['deflate', 'deflate-raw']) {
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(fmt));
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    } catch {
      /* 尝试下一种格式 */
    }
  }
  return null;
}

/* ---------------- 字体与文字解码 ---------------- */

function parseToUnicodeCMap(text) {
  const map = new Map();
  let twoByte = false;
  for (const section of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of section[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      if (pair[1].length > 2) twoByte = true;
      map.set(parseInt(pair[1], 16), hexToUtf16(pair[2]));
    }
  }
  for (const section of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const item of section[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([\s\S]*?)\])/g)) {
      const lo = parseInt(item[1], 16);
      const hi = parseInt(item[2], 16);
      if (item[1].length > 2) twoByte = true;
      if (hi < lo || hi - lo > 4096) continue;
      if (item[3]) {
        const base = item[3];
        for (let c = lo; c <= hi; c++) {
          const val = base.slice(0, -4) + (parseInt(base.slice(-4), 16) + (c - lo)).toString(16).padStart(4, '0');
          map.set(c, hexToUtf16(val));
        }
      } else if (item[4]) {
        const vals = Array.from(item[4].matchAll(/<([0-9a-fA-F]+)>/g)).map((x) => x[1]);
        vals.forEach((v, k) => {
          if (lo + k <= hi) map.set(lo + k, hexToUtf16(v));
        });
      }
    }
  }
  return map.size ? { map, twoByte } : null;
}

function decodeByCMap(bytes, cmap) {
  const step = cmap.twoByte ? 2 : 1;
  let out = '';
  for (let i = 0; i + step - 1 < bytes.length; i += step) {
    const code = step === 2 ? (bytes[i] << 8) | bytes[i + 1] : bytes[i];
    const mapped = cmap.map.get(code);
    if (mapped !== undefined) out += mapped;
  }
  return out;
}

function decodeUcs2(bytes) {
  let out = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = (bytes[i] << 8) | bytes[i + 1];
    if (code === 0) continue;
    out += String.fromCharCode(code);
  }
  return out;
}

function makeFontDecoder(font) {
  if (!font) return (bytes) => decodeUcs2(bytes);
  if (font.cmap) return (bytes) => decodeByCMap(bytes, font.cmap);
  if (/UCS2|UTF16/i.test(font.encoding)) return decodeUcs2;
  if (/Identity/i.test(font.encoding)) return () => '';
  return (bytes) => {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      out += b < 0x80 ? String.fromCharCode(b) : b >= 0xa0 ? String.fromCharCode(b) : '';
    }
    return out;
  };
}

async function buildFonts(resources, objects) {
  const fonts = {};
  const fontDict = deref(resources?.Font, objects);
  if (!fontDict || typeof fontDict !== 'object') return fonts;
  for (const [name, refVal] of Object.entries(fontDict)) {
    const entry = derefEntry(refVal, objects);
    const dict = entry ? entry.value : deref(refVal, objects);
    if (!dict || typeof dict !== 'object') continue;
    let encoding = '';
    const enc = deref(dict.Encoding, objects);
    if (enc && enc.name) encoding = enc.name;
    let cmap = null;
    const tuEntry = derefEntry(dict.ToUnicode, objects);
    if (tuEntry && tuEntry.stream) {
      const bytes = await decodeStreamWith(tuEntry, objects);
      if (bytes) cmap = parseToUnicodeCMap(latin1(bytes));
    }
    fonts[name] = { encoding, cmap };
  }
  return fonts;
}

async function decodeStreamWith(entry, objects) {
  if (!entry || !entry.stream) return null;
  const dict = entry.value || {};
  const flatten = (v) => {
    const out = [];
    const walk = (x) => {
      const val = deref(x, objects);
      if (Array.isArray(val)) val.forEach(walk);
      else if (val && val.name) out.push(val.name);
    };
    walk(v);
    return out;
  };
  const filters = flatten(dict.Filter);
  if (!filters.length || filters.some((f) => f === 'FlateDecode' || f === 'Fl')) {
    const out = await inflateBytes(entry.stream);
    if (!out) {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('当前浏览器不支持解压 PDF 数据流，请换用较新的 Chrome / Edge / Safari / Firefox');
      }
      return entry.stream;
    }
    return out;
  }
  return null;
}

/* ---------------- 内容流 → 带坐标的文本 ---------------- */

function compose(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

function toVisual(x, y, geo) {
  switch (geo.rotate) {
    case 90:
      return { vx: y, vy: x };
    case 180:
      return { vx: geo.width - x, vy: y };
    case 270:
      return { vx: geo.height - y, vy: geo.width - x };
    default:
      return { vx: x, vy: geo.height - y };
  }
}

function estimateWidth(text, size) {
  let em = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (code >= 0x2e80) em += 1;
    else if (ch === ' ') em += 0.3;
    else em += 0.55;
  }
  return em * size;
}

function extractPageItems(content, geo, fonts) {
  const items = [];
  const src = content;
  let ctm = [1, 0, 0, 1, 0, 0];
  let tm = [1, 0, 0, 1, 0, 0];
  let tlm = [1, 0, 0, 1, 0, 0];
  let leading = 0;
  let fontName = '';
  let fontSize = 10;
  const stack = [];
  let operands = [];
  let i = 0;
  const reversed = geo.rotate === 180 || geo.rotate === 270;

  const show = (raw) => {
    const decoder = makeFontDecoder(fonts[fontName]);
    const text = decoder(bytesFromString(raw));
    if (!text) return;
    const m = compose(ctm, tm);
    const { vx, vy } = toVisual(m[4], m[5], geo);
    const scale = Math.hypot(m[0], m[1]) || 1;
    const w = estimateWidth(text, fontSize * scale);
    items.push({ text, vx, vy, w, cx: vx + (reversed ? -w / 2 : w / 2) });
  };

  while (i < src.length) {
    let tok;
    let next;
    try {
      [tok, next] = readToken(src, i);
    } catch {
      break;
    }
    if (!tok) break;
    if (tok.t !== 'kw') {
      try {
        const [val, n2] = parseValue(src, i);
        operands.push(val);
        i = n2;
      } catch {
        i = next;
      }
      continue;
    }
    i = next;
    const op = tok.value;
    const num = (idx) => Number(operands[idx]) || 0;
    if (op === 'q') stack.push({ ctm: ctm.slice(), fontName });
    else if (op === 'Q') {
      const s = stack.pop();
      if (s) {
        ctm = s.ctm;
        fontName = s.fontName;
      }
    } else if (op === 'cm' && operands.length >= 6) {
      ctm = compose(ctm, operands.slice(-6).map(Number));
    } else if (op === 'BT') {
      tm = [1, 0, 0, 1, 0, 0];
      tlm = tm.slice();
    } else if (op === 'Tf' && operands.length >= 2) {
      const f = operands[operands.length - 2];
      fontName = f && f.name ? f.name : '';
      fontSize = Number(operands[operands.length - 1]) || 10;
    } else if (op === 'TL') {
      leading = num(operands.length - 1);
    } else if (op === 'Td' || op === 'TD') {
      const tx = num(operands.length - 2);
      const ty = num(operands.length - 1);
      tlm = compose(tlm, [1, 0, 0, 1, tx, ty]);
      tm = tlm.slice();
      if (op === 'TD') leading = -ty;
    } else if (op === 'Tm' && operands.length >= 6) {
      tm = operands.slice(-6).map(Number);
      tlm = tm.slice();
    } else if (op === 'T*') {
      tlm = compose(tlm, [1, 0, 0, 1, 0, -leading]);
      tm = tlm.slice();
    } else if (op === 'Tj' || op === "'" || op === '"') {
      if (op !== 'Tj') {
        tlm = compose(tlm, [1, 0, 0, 1, 0, -leading]);
        tm = tlm.slice();
      }
      const s = operands[operands.length - 1];
      if (s && typeof s === 'object' && typeof s.str === 'string') show(s.str);
    } else if (op === 'TJ') {
      const arr = operands[operands.length - 1];
      if (Array.isArray(arr)) {
        let text = '';
        for (const el of arr) {
          if (el && typeof el === 'object' && typeof el.str === 'string') text += el.str;
        }
        if (text) show(text);
      }
    }
    operands = [];
  }
  return items;
}

/* ---------------- 对外：提取 PDF 页面文本 ---------------- */

// 优先按页面树（Catalog → Pages → Kids）的顺序取页面，取不到时退回扫描顺序
function orderedPageDicts(objects) {
  const out = [];
  const seen = new Set();
  const catalog = Array.from(objects.values()).find((e) => e.value && e.value.Type && e.value.Type.name === 'Catalog');
  const walk = (node, depth = 0) => {
    if (!node || depth > 24) return;
    const v = isRef(node) ? objects.get(node.ref)?.value : node;
    if (!v || typeof v !== 'object') return;
    const type = v.Type && v.Type.name;
    if (type === 'Page') {
      out.push(v);
      return;
    }
    const kids = deref(v.Kids, objects);
    if (Array.isArray(kids)) kids.forEach((k) => walk(k, depth + 1));
  };
  if (catalog && catalog.value.Pages) walk(catalog.value.Pages, 0);
  if (out.length) return out;
  for (const [, entry] of objects) {
    const v = entry.value;
    if (v && typeof v === 'object' && v.Type && v.Type.name === 'Page' && !seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}

export async function extractPdfPages(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const src = latin1(bytes);
  if (src.indexOf('%PDF') < 0) throw new Error('这个文件不是 PDF，请选择教务系统导出的课表 PDF');
  const objects = scanObjects(src);

  const pageDicts = orderedPageDicts(objects);
  if (!pageDicts.length) throw new Error('没有在这个 PDF 里找到页面，请确认文件未损坏');

  const pages = [];
  for (const dict of pageDicts) {
    const box = deref(dict.MediaBox, objects);
    const width = Array.isArray(box) && box.length === 4 ? Number(box[2]) - Number(box[0]) || 595 : 595;
    const height = Array.isArray(box) && box.length === 4 ? Number(box[3]) - Number(box[1]) || 842 : 842;
    const rotateRaw = Number(deref(dict.Rotate, objects));
    const rotate = ((Math.round(rotateRaw / 90) * 90) % 360 + 360) % 360;
    const geo = { width, height, rotate };

    const resources = deref(dict.Resources, objects) || {};
    const fonts = await buildFonts(resources, objects);

    const contentRefs = [];
    const contentsVal = dict.Contents;
    if (Array.isArray(contentsVal)) contentsVal.forEach((c) => contentRefs.push(c));
    else if (contentsVal) contentRefs.push(contentsVal);

    let content = '';
    for (const ref of contentRefs) {
      const entry = derefEntry(ref, objects);
      if (!entry) continue;
      const data = await decodeStreamWith(entry, objects);
      if (data) content += `${latin1(data)}\n`;
    }
    if (!content) continue;

    const items = extractPageItems(content, geo, fonts);
    const displayWidth = rotate === 90 || rotate === 270 ? height : width;
    const displayHeight = rotate === 90 || rotate === 270 ? width : height;
    pages.push({ width: displayWidth, height: displayHeight, items });
  }
  return pages;
}

/* ---------------- 课表网格还原 ---------------- */

const ROW_TOL = 3.5;

function groupRows(items, tol = ROW_TOL) {
  const sorted = items.slice().sort((a, b) => a.vy - b.vy || a.vx - b.vx);
  const rows = [];
  for (const it of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(it.vy - last.vy) <= tol) {
      last.items.push(it);
      last.vy = (last.vy * (last.items.length - 1) + it.vy) / last.items.length;
    } else {
      rows.push({ vy: it.vy, items: [it] });
    }
  }
  rows.forEach((r) => r.items.sort((a, b) => a.vx - b.vx));
  return rows;
}

const WEEKDAY_HEAD = /^星期\s*([一二三四五六日天])$/;
const SKIP_LINE = /打印时间|实践课程|其他课程|集中实践/;

function findDayHeader(pages) {
  for (const page of pages) {
    const candidates = page.items.filter((it) => /星期\s*[一二三四五六日天]/.test(it.text));
    if (candidates.length < 3) continue;
    const rows = groupRows(candidates, 6);
    for (const row of rows) {
      const found = new Map();
      for (const it of row.items) {
        const m = /星期\s*([一二三四五六日天])/.exec(it.text);
        if (!m) continue;
        const text = it.text.replace(/\s+/g, '');
        if (text.length > 3) continue;
        const day = CN_DAY[m[1]];
        if (!found.has(day)) found.set(day, it);
      }
      if (found.size >= 5) {
        // 「节次 / 时间段」表头的右边界作为第 1 列（周一）的左边界，避免把节次数字当成课程名
        const labels = page.items.filter(
          (it) => Math.abs(it.vy - row.vy) <= 6 && ['节次', '时间段', '时间'].includes(it.text.replace(/\s+/g, ''))
        );
        const leftLimit = labels.length ? Math.max(...labels.map((it) => it.cx + it.w / 2)) : null;
        return { page, row, found, leftLimit };
      }
    }
  }
  return null;
}

function columnBounds(found, leftLimit = null) {
  const days = Array.from(found.keys()).sort((a, b) => a - b);
  const centers = days.map((d) => ({ day: d, x: found.get(d).cx }));
  const gaps = [];
  for (let i = 1; i < centers.length; i++) gaps.push(centers[i].x - centers[i - 1].x);
  const step = gaps.length
    ? gaps.reduce((a, b) => a + b, 0) / gaps.length
    : Math.max(40, (centers[0]?.x || 100) / 6);
  const list = centers.map((c) => ({ day: c.day, x: c.x }));
  for (let d = 1; d <= 7; d++) {
    if (list.some((c) => c.day === d)) continue;
    const prev = list.filter((c) => c.day < d).pop();
    const next = list.find((c) => c.day > d);
    let x;
    if (prev && next) x = prev.x + ((next.x - prev.x) * (d - prev.day)) / (next.day - prev.day);
    else if (prev) x = prev.x + step * (d - prev.day);
    else if (next) x = next.x - step * (next.day - d);
    else x = 0;
    list.push({ day: d, x });
  }
  list.sort((a, b) => a.day - b.day);
  return list.map((c, idx) => ({
    day: c.day,
    left: idx === 0 ? (Number.isFinite(leftLimit) ? leftLimit : -Infinity) : (list[idx - 1].x + c.x) / 2,
    right: idx === list.length - 1 ? Infinity : (c.x + list[idx + 1].x) / 2,
  }));
}

function columnText(pages, bounds, headerPage, headerVy) {
  const streams = new Map();
  for (const page of pages) {
    const dropAbove = page === headerPage && Number.isFinite(headerVy);
    const items = page.items.filter((it) => {
      const text = it.text.replace(/\s+/g, '');
      if (!text) return false;
      if (WEEKDAY_HEAD.test(text)) return false;
      if (text === '节次' || text === '时间段' || text === '上午' || text === '下午' || text === '晚上') return false;
      if (dropAbove && it.vy <= headerVy + 1) return false;
      return true;
    });
    const rows = groupRows(items);
    for (const row of rows) {
      const line = row.items.map((it) => it.text).join('').replace(/\s+/g, '');
      if (!line || SKIP_LINE.test(line)) continue;
      for (const b of bounds) {
        let chunk = '';
        for (const it of row.items) {
          const t = it.text.replace(/\s+/g, '');
          if (!t) continue;
          if (it.cx >= b.left && it.cx < b.right) chunk += t;
        }
        if (!chunk) continue;
        streams.set(b.day, (streams.get(b.day) || '') + chunk);
      }
    }
  }
  return streams;
}

function cleanCourseName(raw) {
  let name = String(raw || '').replace(/\s+/g, '');
  name = name.replace(/^(星期[一二三四五六日天])+/, '');
  name = name.replace(/^[\s:：,，;；、.。/|]+/, '');
  name = name.replace(/[\s:：,，;；、./|]+$/, '');
  return name;
}

function splitBlocks(text) {
  const s = String(text || '').replace(/\s+/g, '');
  const reg = /学分[:：]\d+(?:\.\d+)?/g;
  const blocks = [];
  let last = 0;
  let m;
  while ((m = reg.exec(s))) {
    blocks.push(s.slice(last, m.index + m[0].length));
    last = m.index + m[0].length;
  }
  if (last < s.length) blocks.push(s.slice(last));
  return blocks.filter((b) => b && b.trim());
}

function field(block, label) {
  const m = new RegExp(`${label}[:：]([^/]*)`).exec(block);
  return m ? m[1].trim() : '';
}

// 把「星期几 + 该列文本」解析成正方风格的课表记录
export function parsePdfBlocks(text, day) {
  const out = [];
  let lastName = '';
  // 同一格里有多个时段时（如「第 17 周」与「5-16 周」），课程名只在第一段出现，后续段沿用
  for (const block of splitBlocks(text)) {
    const pm = /[(（]\s*(\d{1,2})\s*[-~～—–至]\s*(\d{1,2})\s*节\s*[)）]/.exec(block);
    if (!pm) continue;
    let name = cleanCourseName(block.slice(0, pm.index));
    if (!name || name.length < 2) name = lastName;
    if (!name || name.length < 2) continue;
    lastName = name;
    const rest = block.slice(pm.index + pm[0].length);
    const weeks = rest.split('/')[0].replace(/^[:：]/, '').trim();
    out.push({
      kcmc: name,
      xm: field(block, '教师'),
      cdmc: field(block, '场地') || field(block, '教室') || field(block, '(?:上课)?地点'),
      xqmc: field(block, '校区'),
      xqj: day,
      jcs: `${Number(pm[1])}-${Number(pm[2])}`,
      zcd: weeks,
    });
  }
  return out;
}

export function parsePdfTimetable(pages) {
  const header = findDayHeader(pages);
  if (!header) return [];
  const bounds = columnBounds(header.found, header.leftLimit);
  const streams = columnText(pages, bounds, header.page, header.row.vy);
  const items = [];
  for (const b of bounds) {
    const text = streams.get(b.day) || '';
    if (!text) continue;
    items.push(...parsePdfBlocks(text, b.day));
  }
  return items;
}

export async function parsePdfTimetableFile(buffer) {
  const pages = await extractPdfPages(buffer);
  const textCount = pages.reduce(
    (n, p) => n + p.items.reduce((k, it) => k + it.text.replace(/\s+/g, '').length, 0),
    0
  );
  if (!textCount) {
    throw new Error('这个 PDF 里没有可提取的文字（可能是图片/扫描版），请在教务系统用「打印 → 另存为 PDF」重新导出');
  }
  const items = parsePdfTimetable(pages);
  if (!items.length) {
    throw new Error('没有在 PDF 中识别到课表表格（需要包含「星期一 … 星期日」表头的课表打印版）');
  }
  return items;
}
