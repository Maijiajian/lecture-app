import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePdfTimetableFile, parsePdfBlocks } from '../js/pdf-timetable.js';
import { parseJwPayload } from '../js/jw-import.js';

/* ---------- 构造一份和正方教务导出的课表 PDF 结构相同的最小 PDF ---------- */

const utf16Hex = (s) => {
  let out = '';
  for (let i = 0; i < s.length; i++) out += s.charCodeAt(i).toString(16).padStart(4, '0');
  return out.toUpperCase();
};

const latin1Bytes = (str) => {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
};

const bytesToLatin1 = (bytes) => {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
};

async function deflate(bytes) {
  const cs = new CompressionStream('deflate');
  const stream = new Blob([bytes]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// 页面 /Rotate 90：视觉坐标 (vx, vy) → 内容流坐标 (vx, 595 - vy)
function buildContent(items) {
  let s = '0 1 -1 0 595 0 cm\n';
  for (const it of items) {
    s += `BT /F1 9 Tf 1 0 0 1 ${it.x} ${595 - it.y} Tm <${utf16Hex(it.text)}> Tj ET\n`;
  }
  return s;
}

function daysHeaderRow(y = 74) {
  const names = ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];
  return names.map((text, i) => ({ x: 133 + i * 104, y, text }));
}

async function buildPdf(items, { rotate = 90 } = {}) {
  const content = await deflate(latin1Bytes(buildContent(items)));
  const obj1 = '1 0 obj\n<</Type/Font/Subtype/Type0/BaseFont/STSong-Light-UniGB-UCS2-H/Encoding/UniGB-UCS2-H>>\nendobj\n';
  const obj2 = `2 0 obj\n<</Type/Page/MediaBox[0 0 595 842]/Rotate ${rotate}/Resources<</Font<</F1 1 0 R>>>>/Contents 3 0 R/Parent 4 0 R>>\nendobj\n`;
  const obj3 =
    `3 0 obj\n<</Length ${content.length}/Filter/FlateDecode>>\nstream\n` +
    `${bytesToLatin1(content)}\nendstream\nendobj\n`;
  const obj4 = '4 0 obj\n<</Type/Pages/Count 1/Kids[2 0 R]>>\nendobj\n';
  const obj5 = '5 0 obj\n<</Type/Catalog/Pages 4 0 R>>\nendobj\n';
  return latin1Bytes(`%PDF-1.4\n${obj1}${obj2}${obj3}${obj4}${obj5}trailer\n<</Root 5 0 R>>\n%%EOF\n`);
}

const SAMPLE_ITEMS = [
  // 标题与学号（在表头之上，应被忽略）
  { x: 21, y: 42, text: '2026-2027学年第1学期' },
  { x: 360, y: 50, text: '课表' },
  { x: 21, y: 74, text: '时间段' },
  { x: 69, y: 74, text: '节次' },
  ...daysHeaderRow(),
  // 节次列的数字「1」，不能混进课程名
  { x: 78, y: 89, text: '1' },
  // 周一：复变函数
  { x: 104, y: 90, text: '复变函数和积分变换' },
  { x: 104, y: 102, text: '(1-2节)5-18周/校区:大学城' },
  { x: 104, y: 114, text: '校区/场地:A1206/教师:鲍江宏/学分:3.0' },
  // 周一：同一格内两个时段（课程名只出现一次）
  { x: 104, y: 200, text: '理论力学Ⅰ' },
  { x: 104, y: 212, text: '(5-6节)第17周/校区:大学城校区' },
  { x: 104, y: 224, text: '/场地:A2501/教师:容亮湾/学分:4.0' },
  { x: 104, y: 236, text: '(5-7节)5-16周/校区:大学城校' },
  { x: 104, y: 248, text: '区/场地:A2501/教师:容亮湾/学分:4.0' },
  // 周三：双周课
  { x: 312, y: 90, text: '电路Ⅱ' },
  { x: 312, y: 102, text: '(5-6节)6-18周(双)/校区:大学城' },
  { x: 312, y: 114, text: '校区/场地:A3407/教师:曾军/学分:4.0' },
  // 页脚
  { x: 356, y: 560, text: '实践课程：工程训练Ⅱ 鲁忠臣(共4周)/1-4周;' },
];

test('PDF 提取：读表头、按星期分列、忽略标题与页脚，还原出全部上课时段', async () => {
  const pdf = await buildPdf(SAMPLE_ITEMS);
  const items = await parsePdfTimetableFile(pdf);
  assert.equal(items.length, 4);

  const parsed = parseJwPayload(items, { totalWeeks: 22, defaultCampus: '大学城校区' });
  const rows = parsed.items.map((it) => `${it.day}|${it.startPeriod}-${it.endPeriod}|${it.weeks}|${it.name}|${it.room}|${it.teacher}`);
  assert.deepEqual(
    rows.sort(),
    [
      '1|5-6|17|理论力学Ⅰ|A2501|容亮湾',
      '1|5-7|5-16|理论力学Ⅰ|A2501|容亮湾',
      '1|1-2|5-18|复变函数和积分变换|A1206|鲍江宏',
      '3|5-6|6-18双|电路Ⅱ|A3407|曾军',
    ].sort()
  );
  assert.equal(parsed.items.find((it) => it.name === '电路Ⅱ').campus, '大学城校区');
});

test('PDF 提取：不是 PDF 或没有星期表头时给出明确报错', async () => {
  await assert.rejects(() => parsePdfTimetableFile(new TextEncoder().encode('hello')), /不是 PDF/);

  const noHeader = await buildPdf([
    { x: 104, y: 90, text: '复变函数和积分变换' },
    { x: 104, y: 102, text: '(1-2节)5-18周/校区:大学城校区/场地:A1206/学分:3.0' },
  ]);
  await assert.rejects(() => parsePdfTimetableFile(noHeader), /没有在 PDF 中识别到课表表格/);
});

test('PDF 文本块解析：周次写法（单双周 / 单次周 / 多段）与教室拆分', () => {
  const cell =
    '网球Ⅲ(5-6节)1-16周,21-22周/校区:大学城校区/场地:大学城校区网球场/教师:李卫国/学分:1.0' +
    '大学物理实验(一)(9-12节)1-15周(单)/校区:大学城校区/场地:实验室/教师:杨日福/学分:1.0';
  const raw = parsePdfBlocks(cell, 1);
  assert.equal(raw.length, 2);
  const parsed = parseJwPayload(raw, { totalWeeks: 22 });
  const byName = Object.fromEntries(parsed.items.map((it) => [it.name, it]));
  assert.equal(byName['网球Ⅲ'].weeks, '1-16,21-22');
  assert.equal(byName['网球Ⅲ'].room, '网球场');
  assert.equal(byName['网球Ⅲ'].campus, '大学城校区');
  assert.equal(byName['大学物理实验(一)'].weeks, '1-15单');
  assert.equal(byName['大学物理实验(一)'].startPeriod, 9);
  assert.equal(byName['大学物理实验(一)'].endPeriod, 12);
});

test('PDF 文本块解析：没有括号节次的行被忽略', () => {
  const raw = parsePdfBlocks('随便一段没有节次的文字/学分:2.0', 2);
  assert.equal(raw.length, 0);
});
