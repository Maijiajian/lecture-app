import { state, createTask, updateTask, createCourse, commit } from './store.js';

// 平台适配器注册表：为后续接入教务 / 维普 / 课程管理等官方接口预留扩展点。
// 自定义脚本可通过 window.StudyCockpit.registerAdapter({...}) 注册新的适配器。
const registry = new Map();

export function registerAdapter(adapter) {
  if (!adapter || !adapter.id || !adapter.name || typeof adapter.sync !== 'function') {
    throw new Error('registerAdapter 需要 id、name 与 sync 函数');
  }
  registry.set(adapter.id, {
    platform: adapter.platform || 'custom',
    capabilities: [],
    description: '',
    configFields: [],
    ...adapter,
    builtin: !!adapter.builtin,
  });
}

export function getAdapters() {
  return [...registry.values()];
}

export function getAdapter(id) {
  return registry.get(id) || null;
}

export function isAdapterConfigured(adapterId) {
  const cfg = state.settings.adapterConfig?.[adapterId] || {};
  return Boolean(String(cfg.endpoint || '').trim());
}

const NOT_READY_GUIDE = {
  jw: '教务系统暂未开放自动同步：请在「智能课表 → 导入课表」中上传教务课表 PDF，或使用书签小助手从教务课表页一键抓取并自动编排；也可以粘贴教务页面内容 / kbList JSON 或导入 HTML 文件。',
  vip: '维普暂未开放自动同步：请通过「校园系统」中的维普官方入口查看并提交作业，或在此手动创建任务并填写提交入口。',
  course: '课程管理系统暂未开放自动同步：请通过官方入口查看课程资料与作业，或将平台提供的导出文件整理后通过「系统设置 → 数据导入」合并。',
};

function builtinAdapter(id, name, capabilities, description) {
  return {
    id,
    platform: id,
    name,
    capabilities,
    description,
    builtin: true,
    configFields: [
      { key: 'endpoint', label: '接口地址', placeholder: 'https://…（由学校 / 平台提供）' },
      { key: 'token', label: '访问令牌 / Cookie（仅保存在本机）', placeholder: '可选', type: 'password' },
    ],
    async sync({ config }) {
      if (!String(config?.endpoint || '').trim()) throw new Error(NOT_READY_GUIDE[id] || '该平台暂未配置接口');
      throw new Error('已填写接口地址，但内置适配器仅提供扩展骨架：需要由了解该接口的扩展脚本调用 window.StudyCockpit.registerAdapter 实现实际同步逻辑。');
    },
  };
}

export function initBuiltinAdapters() {
  if (registry.size) return;
  registerAdapter(builtinAdapter('jw', '教务管理系统', ['课表', '考试', '教学周'], '对接学校教务系统，获取课表、考试安排与教学周。'));
  registerAdapter(builtinAdapter('vip', '维普作业', ['作业', '截止时间'], '对接维普，获取作业列表、截止时间与原始提交链接。'));
  registerAdapter(builtinAdapter('course', '课程管理系统', ['课程资料', '作业', '通知'], '对接课程管理平台，获取课程资料、作业与通知。'));
}

// 执行同步并把返回的任务 / 课程合并进本地数据
// adapter.sync({ config, state }) 可返回 { tasks?: [], courses?: [], message?: string }
export async function runAdapterSync(id) {
  const adapter = registry.get(id);
  if (!adapter) throw new Error('未找到对应的平台适配器');
  const cfg = state.settings.adapterConfig?.[id] || {};
  const result = await adapter.sync({ config: cfg, state });
  const summary = { tasksAdded: 0, tasksUpdated: 0, coursesAdded: 0, message: result?.message || '' };
  let changed = false;
  if (result && Array.isArray(result.tasks)) {
    for (const raw of result.tasks) {
      if (!raw || !raw.title) continue;
      const source = raw.source || id;
      const existing =
        raw.sourceUrl && state.tasks.find((t) => t.source === source && t.sourceUrl === raw.sourceUrl);
      if (existing) {
        updateTask(existing.id, { ...raw, source }, { silent: true });
        summary.tasksUpdated++;
      } else {
        createTask({ ...raw, source }, { silent: true });
        summary.tasksAdded++;
      }
      changed = true;
    }
  }
  if (result && Array.isArray(result.courses)) {
    for (const raw of result.courses) {
      if (!raw || !raw.name) continue;
      createCourse(raw);
      summary.coursesAdded++;
      changed = true;
    }
  }
  if (changed) commit();
  return summary;
}
