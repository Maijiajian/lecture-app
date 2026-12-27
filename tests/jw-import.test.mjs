import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseJwDay,
  parseJwPeriods,
  parseJwWeeks,
  mapJwItem,
  normalizeJwItems,
  parseJwPayload,
  assignJwColors,
  encodeJwParam,
  decodeJwParam,
  buildBookmarkletCode,
  parseJwText,
} from '../js/jw-import.js';

test('教务字段解析：星期、节次', () => {
  assert.equal(parseJwDay(1), 1);
  assert.equal(parseJwDay('5'), 5);
  assert.equal(parseJwDay('星期一'), 1);
  assert.equal(parseJwDay('星期天'), 7);
  assert.equal(parseJwDay(''), null);
  assert.equal(parseJwDay('8'), null);

  assert.deepEqual(parseJwPeriods('1-2'), { startPeriod: 1, endPeriod: 2 });
  assert.deepEqual(parseJwPeriods('05-06节'), { startPeriod: 5, endPeriod: 6 });
  assert.deepEqual(parseJwPeriods('3'), { startPeriod: 3, endPeriod: 3 });
  assert.deepEqual(parseJwPeriods('01,02'), { startPeriod: 1, endPeriod: 2 });
  assert.equal(parseJwPeriods(''), null);
  assert.equal(parseJwPeriods('abc'), null);
});

test('正方教务周次写法 → 本站周次表达式', () => {
  assert.equal(parseJwWeeks('1-16周'), '1-16');
  assert.equal(parseJwWeeks('1-15周(单)'), '1-15单');
  assert.equal(parseJwWeeks('2-18(双)'), '2-18双');
  assert.equal(parseJwWeeks('第1-16周'), '1-16');
  assert.equal(parseJwWeeks('1-16周 双周'), '1-16双');
  assert.equal(parseJwWeeks('1-16周(单周)'), '1-16单');
  assert.equal(parseJwWeeks('1-8,10-16周'), '1-8,10-16');
  assert.equal(parseJwWeeks('1-8,10-16单'), '1-8单,10-16单');
  assert.equal(parseJwWeeks('1-8周,10-16周(双)'), '1-8双,10-16双');
  assert.equal(parseJwWeeks(''), '');
  assert.equal(parseJwWeeks('abc'), '');
});

test('kbList 单条映射：教室含校区前缀时自动拆分', () => {
  const it = mapJwItem({
    kcmc: '复变函数和积分变换',
    xm: '鲍江宏',
    cdmc: '大学城校区A1206',
    xqmc: '',
    xqj: '1',
    jcs: '1-2',
    zcd: '1-16周',
  });
  assert.equal(it.name, '复变函数和积分变换');
  assert.equal(it.teacher, '鲍江宏');
  assert.equal(it.room, 'A1206');
  assert.equal(it.campus, '大学城校区');
  assert.equal(it.day, 1);
  assert.equal(it.startPeriod, 1);
  assert.equal(it.endPeriod, 2);
  assert.equal(it.weeks, '1-16');

  const tuple = mapJwItem(['网球III', '', '大学城校区网球场', '大学城校区', 1, '5-6', '2-18周(双)']);
  assert.equal(tuple.room, '网球场');
  assert.equal(tuple.campus, '大学城校区');
  assert.equal(tuple.weeks, '2-18双');
  assert.equal(tuple.day, 1);

  assert.equal(mapJwItem({ kcmc: '实践环节', xqj: '', jcs: '' }), null);
});

test('解析 kbList JSON：去重、排序、跳过无效记录、自动配色', () => {
  const kbList = [
    { kcmc: '复变函数和积分变换', xm: '鲍江宏', cdmc: 'A1206', xqmc: '大学城校区', xqj: 1, jcs: '1-2', zcd: '1-16周' },
    { kcmc: '复变函数和积分变换', xm: '鲍江宏', cdmc: 'A3207', xqmc: '大学城校区', xqj: 3, jcs: '3-4', zcd: '1-16周(单)' },
    { kcmc: '网球III', xm: '', cdmc: '大学城校区网球场', xqmc: '大学城校区', xqj: '1', jcs: '5-6', zcd: '2-18周(双)' },
    { kcmc: '重复课程', xm: '', cdmc: 'A101', xqj: 2, jcs: '1-2', zcd: '1-16周' },
    { kcmc: '重复课程', xm: '', cdmc: 'A101', xqj: 2, jcs: '1-2', zcd: '1-16周' },
    { kcmc: '实践环节', xm: '', cdmc: '', xqj: '', jcs: '', zcd: '1-18周' },
  ];
  const res = parseJwPayload({ kbList }, { totalWeeks: 18, defaultCampus: '大学城校区' });
  assert.equal(res.format, 'kbList');
  assert.equal(res.items.length, 4);
  assert.equal(res.skipped, 2);

  assert.deepEqual(
    res.items.map((it) => [it.day, it.startPeriod, it.endPeriod, it.name, it.weeks]),
    [
      [1, 1, 2, '复变函数和积分变换', '1-16'],
      [1, 5, 6, '网球III', '2-18双'],
      [2, 1, 2, '重复课程', '1-16'],
      [3, 3, 4, '复变函数和积分变换', '1-16单'],
    ]
  );

  assert.equal(res.items[0].color, res.items[3].color);
  assert.notEqual(res.items[0].color, res.items[1].color);
  assert.notEqual(res.items[0].color, res.items[2].color);
  assert.ok(res.items.every((it) => it.color));

  const keep = parseJwPayload({ kbList: kbList.slice(0, 2) }, { existingCourses: [{ name: '网球III', color: 'violet' }] });
  assert.equal(keep.items[0].color, keep.items[1].color);
});

test('书签小助手数据（tuples）编解码与导入', () => {
  const tuples = [
    ['电路II', '曾军', 'A3407', '大学城校区', 3, '1-2', '1-16周'],
    ['理论力学I', '容亮湾', 'A2501', '大学城校区', 1, '3-4', '1-16周'],
  ];
  const param = encodeJwParam(tuples);
  assert.match(param, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeJwParam(param), tuples);
  assert.deepEqual(decodeJwParam('not-valid!!'), []);

  const res = parseJwPayload(decodeJwParam(param), { totalWeeks: 18 });
  assert.equal(res.format, 'tuples');
  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].name, '理论力学I');
  assert.equal(res.items[1].name, '电路II');
  assert.equal(res.items[1].day, 3);
  assert.equal(res.items[1].weeks, '1-16');
});

test('纯文本课表行解析', () => {
  const raw = parseJwText('复变函数和积分变换 鲍江宏 1-16周 星期一 第1-2节 大学城校区A1206\n随便一行');
  assert.equal(raw.length, 1);
  const res = parseJwPayload('复变函数和积分变换 鲍江宏 1-16周 星期一 第1-2节 大学城校区A1206', {
    defaultCampus: '大学城校区',
  });
  assert.equal(res.format, 'text');
  const it = res.items[0];
  assert.equal(it.name, '复变函数和积分变换');
  assert.equal(it.teacher, '鲍江宏');
  assert.equal(it.room, 'A1206');
  assert.equal(it.campus, '大学城校区');
  assert.equal(it.day, 1);
  assert.equal(it.startPeriod, 1);
  assert.equal(it.endPeriod, 2);
  assert.equal(it.weeks, '1-16');
});

test('导入合并时保留已有课程颜色；无有效数据时报错', () => {
  const items = [{ name: '复变函数和积分变换' }, { name: '电路II' }, { name: '复变函数和积分变换' }];
  assignJwColors(items, [{ name: '电路II', color: 'violet' }]);
  assert.equal(items[1].color, 'violet');
  assert.equal(items[0].color, items[2].color);
  assert.notEqual(items[0].color, items[1].color);

  assert.throws(() => parseJwPayload(''), /请粘贴/);
  assert.throws(() => parseJwPayload('{"foo":1}'), /kbList/);
  assert.throws(() => parseJwPayload('没有课表内容的文本'), /无法识别/);
});

test('书签小助手代码生成：单行 javascript 书签且不含裸 #', () => {
  const code = buildBookmarkletCode('https://maijiajian.github.io/lecture-app/');
  assert.ok(code.startsWith('javascript:'));
  assert.ok(code.includes('xskbcx_cxXsKb.html'));
  assert.ok(code.includes('https://maijiajian.github.io/lecture-app/'));
  assert.ok(code.includes('/schedule?jw='));
  assert.ok(!code.includes('#'), '书签 URL 中不能有未转义的 #');
  assert.ok(!code.includes('\n'), '书签代码必须是单行');
});
