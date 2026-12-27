# 学习驾驶舱 · Study Cockpit

面向大学生的纯静态学习管理网站：智能课表（单双周识别）、作业与任务管理、每日记事本、比赛 / 科研项目管理、校园平台入口、学习统计与系统设置。**零后端、零构建步骤**，可直接部署到 GitHub Pages。

线上地址（部署后）：<https://maijiajian.github.io/lecture-app/>

## 功能一览

| 页面 | 说明 |
| --- | --- |
| 学习驾驶舱 | 今日课程时间线（正在上课 / 下一节提示）、待办任务、最近记事、项目进度、快捷入口 |
| 智能课表 | 周次切换、单双周自动判断（双周课程在单周淡显「非本周」）、点击空白格添加课程、课程详情 / 编辑 / 删除；**教务导入**：书签小助手一键读取教务课表，或粘贴 JSON / HTML / 纯文本 / 文件，自动配色与编排（覆盖或追加）；桌面与手机均按整周网格排布（左侧节次时间 + 周一至周日七列，与课表截图一致） |
| 作业与任务 | 手动创建任务（截止时间、优先级、进度、附件、提交入口、备注）、状态 / 优先级 / 搜索筛选、逾期高亮、完成后自动关联到当日记事本、平台同步预留按钮 |
| 每日记事本 | 日历 + 日志结合；今日完成 / 学习（收获）/ 问题 / 明天计划 / 项目进度 / 随手记录六个板块，输入即自动保存；计划行可一键转为待办（次日 23:59 截止）；支持导出 Markdown（当日、本周学习总结、全部记事）与复制 |
| 项目管理 | 比赛与科研项目卡片、里程碑拆解、进度自动计算、截止倒计时 |
| 校园系统 | WebVPN、教务管理系统、维普、课程管理系统（ecourse）入口管理，可增删改、复制链接；自动同步能力状态 |
| 学习统计 | 任务完成率圆环、近 7 天完成任务、本周每日课时、近 28 天记事活跃度、项目进度；一键导出「学习收获总结」Markdown |
| 系统设置 | 开学日期 / 总周数 / 校区、10 节课时间可自定义、适配器接口配置、截止提醒、数据导入导出 / 恢复示例 / 清空 |

其他特性：

- 科技蓝深色 UI，侧边导航（桌面）+ 底部导航（手机），完整响应式布局
- 数据保存在浏览器 `localStorage`（键名 `study-cockpit-v1`），离线可用，不经过任何服务器
- 首次打开内置按课表截图整理的示例课表（第 17 周，华南理工大学大学城校区）与示例任务 / 项目，可随时修改或清空
- 不保存任何校园账号密码；校园平台只提供官方入口跳转，登录与提交在官方页面完成

## 本地运行

由于使用 ES Modules，请通过本地 HTTP 服务访问（不要直接双击 `index.html`）：

```powershell
# 方式一：Python
python -m http.server 8080
# 方式二：Node
npx serve .
```

然后打开 <http://localhost:8080>。

运行课表逻辑单元测试（Node 18+）：

```powershell
npm test
```

## 从教务系统导入课表（自动编排）

「智能课表」工具栏的 **教务导入** 按钮（以及「校园系统 → 教务管理系统 → 导入课表」）支持四种导入方式，解析后自动完成配色、周次归一、单双周识别与排序，并可选择 **覆盖** 或 **追加** 到现有课表。

### 方式一 · 书签小助手（推荐，一键读取）

1. 打开「智能课表 → 教务导入」，把弹窗顶部的 **书签按钮** 拖到浏览器书签栏；
2. 登录学校教务管理系统（正方 `jwglxt`），进入「信息查询 → 学生课表查询」页面；
3. 点击书签栏中的 **导入到学习驾驶舱** 书签，教务页右上角会出现浮层，提示「已读取 N 条课程记录」；
4. 点击浮层里的「打开学习驾驶舱并导入」，课表页会自动弹出预览并完成编排。

书签脚本优先在已登录的教务页面内请求课表查询接口（`/jwglxt/kbcx/xskbcx_cxXsKb.html?gnmkdm=N2151`，使用页面上的学年学期下拉值）读取数据；接口不可用时自动回退为解析页面中的课表表格。脚本**只在你的浏览器内运行**，数据通过链接（`#/schedule?jw=...`）或剪贴板带过来，不经过任何第三方服务器；数据过长时会改为复制 JSON 后再粘贴到导入框。

### 方式二 · 粘贴或选择文件

在导入弹窗的输入框里粘贴下面任意一种内容，会自动解析并预览：

- 教务接口返回的 `kbList` JSON，如 `{"kbList":[{"kcmc":"复变函数和积分变换","xm":"鲍江宏","cdmc":"A1206","xqj":1,"jcs":"1-2","zcd":"1-16周"}]}`
- 课表页面的 HTML 表格（网页源码或 DOM 片段均可）
- 从课表页面复制的纯文本（含课程名、教师、周次、教室）

也支持点击「选择文件」导入本地的 `.json` / `.html` / `.txt` 文件。

### 自动编排规则

- 课程名去重合并，同名课程始终使用同一颜色（配色取自 `js/course-colors.js`）
- 周次转换为本站写法：`1-16周` → `1-16`、`1-16周(单)` → `1-16单`、`2-18周(双)` → `2-18双`、多段如 `1-8,10-16`
- 星期 / 节次自动映射：`jcs` 的起止节对应课表的节次行，支持 `1-2`、`3-4`、`5-6` 等连堂
- 覆盖模式用导入结果替换全部课程；追加模式按「课程名 + 星期 + 节次 + 周次」去重合并

对应解析逻辑在 `js/jw-import.js`，单元测试见 `tests/jw-import.test.mjs`。

## 部署到 GitHub Pages

站点已部署在 GitHub Pages（`main` 分支根目录，**Deploy from a branch**）：

- 线上地址：<https://maijiajian.github.io/lecture-app/>
- 每次推送到 `main` 分支后 GitHub 会自动重新发布（根目录已包含 `.nojekyll`，无需构建步骤）
- 如需重新配置：仓库 **Settings → Pages → Build and deployment**，Source 选 **Deploy from a branch**，分支 `main`，目录 `/ (root)`

> 如果以后想改用 GitHub Actions 部署：添加基于 `actions/configure-pages`、`actions/upload-pages-artifact`、`actions/deploy-pages` 的工作流，并把 Pages Source 切换为 **GitHub Actions** 即可。

## 目录结构

```text
index.html                 页面外壳（侧边栏、顶栏、底部导航、弹窗与提示容器）
css/styles.css             科技蓝主题与响应式样式
js/app.js                  Hash 路由、导航、提醒检查、对外扩展接口
js/schedule-logic.js       纯函数：周次 / 单双周 / 节次 / 日期计算（有单元测试）
js/store.js                localStorage 状态、种子数据、CRUD、导入导出
js/notebook-export.js      记事本 / 学习收获总结导出为 Markdown（有单元测试）
js/jw-import.js            教务课表导入：书签小助手、JSON / HTML / 文本解析、自动配色与编排（有单元测试）
js/adapters.js             平台同步适配器注册表（预留扩展模块）
js/utils.js                弹窗、Toast、日期与截止时间格式化等
js/icons.js                内联 SVG 图标
js/course-colors.js        课程配色
js/pages/*.js              8 个页面：dashboard / schedule / tasks / notebook / projects / campus / stats / settings
tests/schedule-logic.test.mjs  周次、单双周、统计逻辑测试
tests/notebook-export.test.mjs 记事本与学习收获导出测试
tests/jw-import.test.mjs       教务课表解析与链接参数编解码测试
```

## 平台接口扩展（预留模块）

教务、维普、课程管理系统需要官方接口与授权才能自动同步。当前版本在「系统设置 → 接口与配置」中为每个平台预留了接口地址 / 令牌配置项，并提供适配器注册接口；未接入时点击同步按钮会给出指引并可跳转官方入口。

在 `index.html` 中引入自定义脚本即可注册适配器：

```js
window.StudyCockpit.registerAdapter({
  id: 'my-platform',
  platform: 'custom',
  name: '自定义平台',
  capabilities: ['作业'],
  configFields: [{ key: 'endpoint', label: '接口地址' }],
  async sync({ config, state }) {
    const res = await fetch(config.endpoint, {
      headers: { Authorization: 'Bearer ' + (config.token || '') },
    });
    const list = await res.json();
    return {
      tasks: list.map((x) => ({
        title: x.title,
        course: x.course,
        dueAt: x.dueAt, // "YYYY-MM-DDTHH:mm"
        source: 'my-platform',
        sourceUrl: x.url,
      })),
    };
  },
});
```

`sync()` 返回 `{ tasks?, courses?, message? }` 后会自动合并进本地数据（任务按 `source + sourceUrl` 去重更新）。

## 数据说明

- 所有课程、任务、记事、项目、平台入口均保存在当前浏览器；清除站点数据或更换浏览器前请到「系统设置 → 数据导入与导出」导出 JSON 备份。
- 课表截图中的部分教室 / 教师信息被截断，示例数据中已注明，请在课表页面点击课程编辑补充。
- 默认节次时间：1-2 节 08:50-10:25，3-4 节 10:40-12:15，5-6 节 14:00-15:35，7-8 节 15:45-17:20，9-10 节 19:00-20:35（每节 45 分钟，可在设置中逐节修改）。
- 预置校园平台入口：学校 WebVPN（webvpn.scut.edu.cn）、教务管理系统课表页（经 WebVPN）、维普（SCUT 入口）、课程管理系统（ecourse.scut.edu.cn 课程页）。平台地址都可在「校园系统」中修改或增删。
