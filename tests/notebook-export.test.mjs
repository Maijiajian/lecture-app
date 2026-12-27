import test from 'node:test';
import assert from 'node:assert/strict';
import { replaceState } from '../js/store.js';
import {
  buildDayMarkdown,
  buildWeekMarkdown,
  buildAllNotesMarkdown,
  buildSummaryMarkdown,
  contentNoteDates,
  weekHasContent,
} from '../js/notebook-export.js';

replaceState({
  settings: { semesterStart: '2026-08-31', totalWeeks: 18, campus: '大学城校区', reminders: true },
  courses: [
    {
      id: 'c1',
      name: '复变函数和积分变换',
      teacher: '鲍江宏',
      room: 'A1206',
      campus: '大学城校区',
      day: 7,
      startPeriod: 1,
      endPeriod: 2,
      weeks: '1-18',
      color: 'rose',
    },
  ],
  tasks: [
    {
      id: 't1',
      title: '复变函数作业',
      course: '复变函数和积分变换',
      status: 'done',
      progress: 100,
      priority: 'high',
      completedAt: '2026-12-27T08:30:00.000Z',
    },
    { id: 't2', title: '理论学习', status: 'todo', dueAt: '2026-12-29T23:59', priority: 'medium' },
    { id: 't3', title: '明天复习电路II', status: 'todo', dueAt: '2026-12-28T23:59', priority: 'medium' },
  ],
  notes: {
    '2026-12-27': {
      done: '完成了第17周作业',
      study: '学习了任务分解与复盘方法',
      problem: '时间安排偏紧',
      plan: '明天复习电路II\n整理实验报告',
      progress: '数学建模推进到分工阶段',
      misc: '今天状态不错',
      convertedLines: [{ text: '明天复习电路II', taskId: 't3', createdAt: '' }],
      updatedAt: '2026-12-27T09:00:00.000Z',
    },
    '2026-12-26': {
      study: '复习了电路II 第一章',
      done: '',
      problem: '',
      plan: '',
      progress: '',
      misc: '',
      convertedLines: [],
      updatedAt: '',
    },
    '2026-12-20': { study: '', done: '', problem: '', plan: '', progress: '', misc: '', convertedLines: [], updatedAt: '' },
  },
  projects: [
    {
      id: 'p1',
      name: '数学建模',
      type: '比赛',
      status: '进行中',
      deadline: '2027-01-15',
      milestones: [
        { id: 'm1', title: '组队', done: true },
        { id: 'm2', title: '模拟训练', done: false },
      ],
    },
  ],
  platforms: [],
});

test('仅包含有内容的记事日期', () => {
  assert.deepEqual(contentNoteDates(), ['2026-12-26', '2026-12-27']);
  assert.equal(weekHasContent(17), true);
  assert.equal(weekHasContent(1), false);
});

test('导出单日 Markdown：含周次、课程、学习收获、计划清单与完成任务', () => {
  const md = buildDayMarkdown('2026-12-27');
  assert.match(md, /^# 学习记事 · 2026年12月27日 星期日/);
  assert.ok(md.includes('第 17 周（单周）'));
  assert.ok(md.includes('当日课程：复变函数和积分变换（第1-2节，08:50–10:25，A1206，鲍江宏）'));
  assert.ok(md.includes('### 📚 今日学习了什么（收获）'));
  assert.ok(md.includes('学习了任务分解与复盘方法'));
  assert.ok(md.includes('### 📌 明天准备做什么'));
  assert.ok(md.includes('- [x] 明天复习电路II'));
  assert.ok(md.includes('- [ ] 整理实验报告'));
  assert.ok(md.includes('### 🏁 当日完成的任务'));
  assert.ok(md.includes('复变函数作业（复变函数和积分变换） · 完成于'));
  assert.ok(md.includes('由「学习驾驶舱」导出'));
});

test('导出本周学习总结：含收获汇总、完成任务与每日详情', () => {
  const md = buildWeekMarkdown(17);
  assert.match(md, /^# 第 17 周学习总结 · 单周/);
  assert.ok(md.includes('时间范围：12/21 – 12/27'));
  assert.ok(md.includes('## 🌟 本周学习收获汇总'));
  assert.ok(md.includes('**学习了什么**'));
  assert.ok(md.includes('**完成了什么**'));
  assert.ok(md.includes('## ✅ 本周完成任务'));
  assert.ok(md.includes('复变函数作业'));
  assert.ok(md.includes('共 2 节'));
  assert.ok(md.includes('## 📖 每日记事详情'));
  assert.ok(md.includes('### 2026年12月26日 星期六'));
});

test('导出全部记事与学习收获总结', () => {
  const all = buildAllNotesMarkdown();
  assert.ok(all.includes('# 学习驾驶舱 · 全部记事'));
  assert.ok(all.includes('共 2 天记录'));
  assert.ok(all.includes('2026年12月26日 星期六'));
  assert.ok(all.includes('2026年12月27日 星期日'));

  const summary = buildSummaryMarkdown();
  assert.ok(summary.includes('# 学习收获总结 ·'));
  assert.ok(summary.includes('## 📚 学习收获（按日期）'));
  assert.ok(summary.includes('学习了任务分解与复盘方法'));
  assert.ok(summary.includes('## ✅ 完成任务记录'));
  assert.ok(summary.includes('复变函数作业'));
  assert.ok(summary.includes('## ⏳ 待办任务'));
  assert.ok(summary.includes('理论学习'));
  assert.ok(summary.includes('## 🚀 项目进度'));
  assert.ok(summary.includes('- [x] 组队'));
  assert.ok(summary.includes('- [ ] 模拟训练'));
});
