# 学习驾驶舱 · Study Cockpit

面向大学生的纯静态学习管理网站：智能课表（单双周识别）、作业与任务管理、每日记事本、比赛 / 科研项目管理、校园平台入口、学习统计与系统设置。**零后端、零构建步骤**，可直接部署到 GitHub Pages。

线上地址（部署后）：<https://maijiajian.github.io/lecture-app/>

## 功能一览

| 页面 | 说明 |
| --- | --- |
| 学期管理 | 多学期独立管理（新建 / 编辑 / 切换 / 归档 / 删除）、自定义第一教学周自动推算每周日期与单双周、教学周表、**节假日与调休**（停课 / 按某星期补课）、把课程复制到另一个学期 |
| 学习驾驶舱 | 今日课程时间线（正在上课 / 下一节提示）、当前学期 / 教学周 / 学期进度、下学期入口、待办任务、最近记事、项目进度、快捷入口 |
| 智能课表 | 周次切换、单双周自动判断、节假日停课 / 调休补课标记、「显示非本周课程（N）」开关（关闭只留本周课，打开额外显示灰色的单双周与非本周课程，同一格多门课自动折叠成「+N」）、点击空白格添加课程、课程详情 / 编辑 / 删除；**导入课表**：直接上传教务课表 PDF 一键转成课表，也可用书签小助手从教务页面抓取，或粘贴 JSON / HTML / 纯文本 / 文件，自动配色与编排（覆盖或追加），可选择导入到当前学期或下学期；桌面与手机均按整周网格排布（左侧节次时间 + 周一至周日七列，与课表截图一致） |
| 作业与任务 | 手动创建任务（截止时间、优先级、进度、附件、提交入口、备注）、状态 / 优先级 / 搜索筛选、逾期高亮、完成后自动关联到当日记事本、平台同步预留按钮 |
| 每日记事本 | 日历 + 日志结合；今日完成 / 学习（收获）/ 问题 / 明天计划 / 项目进度 / 随手记录六个板块，输入即自动保存；计划行可一键转为待办（次日 23:59 截止）；支持导出 Markdown（当日、本周学习总结、全部记事）与复制 |
| 项目管理 | 比赛与科研项目卡片、里程碑拆解、进度自动计算、截止倒计时 |
| 校园系统 | WebVPN、教务管理系统、维普、课程管理系统（ecourse）、**上课回放**入口管理，可增删改、复制链接；自动同步能力状态 |
| 上课回放 | 课堂录像回放中心（WebVPN）入口：一键打开 / 复制链接、其它学习入口（课程管理、教务、WebVPN）、使用提示 |
| 学习统计 | 任务完成率圆环、近 7 天完成任务、本周每日课时、近 28 天记事活跃度、项目进度；一键导出「学习收获总结」Markdown |
| 系统设置 | 开学日期 / 总周数 / 校区、12 节课时间可自定义、适配器接口配置、截止提醒、**应用与更新**（检查更新 / 自动下载更新开关 / 备用下载源）、数据导入导出 / 恢复示例 / 清空 |

其他特性：

- 科技蓝深色 UI，侧边导航（桌面）+ 底部导航（手机），完整响应式布局
- 数据保存在浏览器 `localStorage`（键名 `study-cockpit-v2`，多学期结构；旧版 `study-cockpit-v1` 会自动迁移），离线可用，不经过任何服务器
- 首次打开内置已排好的课表（按教务官方课表 PDF 整理：麦家健 2026-2027 学年第 1 学期，24 个上课时段，含单双周 / 单次周课程），以及示例任务与项目，可随时修改或清空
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

## 多学期与教学周（NEXUS Campus 数据底座）

「学期管理」是新的数据基础：**每个学期是一份独立的数据**（课表、作业、记事本、项目、作息时间、节假日、统计），切换学期不会覆盖以前的数据，从大一一直用到考研都不用重建系统。

| 能力 | 说明 |
| --- | --- |
| 多学期独立管理 | 新建 / 编辑 / 切换 / 归档 / 删除学期；显示当前学期、下学期（提前规划）、历史学期；学期卡片上有起止日期、教学周数、课程数、进度 |
| 自定义第一教学周 | 填第 1 周的星期一 + 教学周数，自动算出学期结束日期、每周日期与单双周（「教学周表」可查看整学期每周日期） |
| 首页自动切换学期 | 首页按日期显示当前学期的名称、教学周、单双周与学期进度；有下学期时给出入口 |
| 下学期提前导入 | 新建下学期后，可在「导入课表」弹窗里选目标学期直接导入；也可以「复制课程到…」把当前学期课程复制过去再微调 |
| 节假日与调休 | 学期级设置某天「停课」或「按某星期上课」（如 4/5 停课、4/10 补周一课）。课表当天自动按设置显示，并在日期上方标「停课 / 调休」，单双周不会被调休打乱 |
| 单门课的一次性安排 | 课程可带 `exceptions`（`cancel` 停课一次 / `move` 调到其它日期、节次或教室），课表按日期解析后自动生效，调来的课带「调课」标签 |
| 向后兼容 | 旧版（v1 单学期）本地数据会自动迁移为「2026-2027 学年 · 第一学期」，课表、记事、任务、平台入口原样保留；存储键升级为 `study-cockpit-v2` |

> 节假日与单次调课是「例外」，课程本身的周次规则（1-16、单双周、指定周次 3,5,8,12 等）仍然是主要排布方式；两者叠加后由 `js/semester-logic.js` 的 `getSessionsForDate()` 统一解析。

## 导入课表（PDF / 教务系统，自动编排）

「智能课表」工具栏的 **导入课表** 按钮（以及「校园系统 → 教务管理系统 → 导入课表」）支持三种导入方式，解析后自动完成配色、周次归一、单双周识别与排序，并可选择 **覆盖** 或 **追加** 到现有课表。

### 方式一 · 上传教务课表 PDF（最省事）

1. 在教务系统「学生课表查询」页面点 **打印** → 目标打印机选「另存为 PDF」，得到类似「某某(2026-2027-1)课表.pdf」的文件；
2. 打开「智能课表 → 导入课表」，点 **选择课表 PDF 文件** 选中该 PDF；
3. 页面会立刻列出解析结果（星期、节次、周次、教室、教师），确认后点「确认导入并编排课表」即可。

PDF 全程在浏览器本地解析（内置极简 PDF 解析器：`js/pdf-timetable.js`，支持 FlateDecode 压缩流与 UniGB-UCS2 / ToUnicode 字体，**不依赖任何第三方库或 CDN**），文件不会上传到服务器。识别规则：

- 以页面中的「星期一 … 星期日」表头定位 7 个列，按坐标把文字归入对应列，自动忽略表头、学号、页脚（实践课程 / 其他课程 / 打印时间）
- 每段以「学分:x.x」结尾的块视为一个上课时段：`课程名 + (1-2节) + 周次 + /校区: + /场地: + /教师:`
- 同一格里出现多个时段（例如「第 17 周」与「5-16 周」）时自动沿用上面的课程名
- 周次原样转换：`6-18周(双)` → `6-18双`、`1-15周(单)` → `1-15单`、`第17周` → `17`、`1-16周,21-22周` → `1-16,21-22`
- 需要多页的课表也会自动接续（页与页之间被截断的课程块会拼接完整）

> 如果是图片 / 扫描版 PDF（里面没有文字层），会提示改用教务系统「打印 → 另存为 PDF」重新导出。

### 方式二 · 书签小助手（从教务页面直接读取）

1. 打开「智能课表 → 导入课表」，把弹窗里的 **书签按钮** 拖到浏览器书签栏；
2. 登录学校教务管理系统（正方 `jwglxt`），进入「信息查询 → 学生课表查询」页面；
3. 点击书签栏中的 **导入到学习驾驶舱** 书签，教务页右上角会出现浮层，提示「已读取 N 条课程记录」；
4. 点击浮层里的「打开学习驾驶舱并导入」，课表页会自动弹出预览并完成编排。

书签脚本优先在已登录的教务页面内请求课表查询接口（`/jwglxt/kbcx/xskbcx_cxXsKb.html?gnmkdm=N2151`，使用页面上的学年学期下拉值）读取数据；接口不可用时自动回退为解析页面中的课表表格。脚本**只在你的浏览器内运行**，数据通过链接（`#/schedule?jw=...`）或剪贴板带过来，不经过任何第三方服务器；数据过长时会改为复制 JSON 后再粘贴到导入框。

### 方式三 · 粘贴或选择文件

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

对应解析逻辑在 `js/pdf-timetable.js`（PDF 解析）与 `js/jw-import.js`（JSON / HTML / 文本解析与编排），单元测试见 `tests/pdf-timetable.test.mjs` 与 `tests/jw-import.test.mjs`。

## Android 应用（APK）与版本更新

同一个网站同时打包成 Android 应用，**功能与网页版完全一致**（整站打包进 APK，离线也能用），并支持应用内检查更新。

- 安装包下载：<https://github.com/Maijiajian/lecture-app/releases/latest>
- 应用图标 / Logo：`logo.png`（网页图标由它生成到 `icons/`，Android 图标在 `android/app/src/main/res/mipmap-*/`）
- 包名 `com.maijiajian.studycockpit`，最低 Android 7.0（API 24）

### 更新机制（新版本推送）

| 环节 | 说明 |
| --- | --- |
| 版本来源 | `js/app-version.js`（网页与 APK 共用）与 `android/app/build.gradle` 中的 `appVersion` / `appVersionCode`，两处必须一致（`npm test` 会校验） |
| 推送通道 | GitHub Releases（`tag_name` 即版本号，APK 作为附件）**+** 仓库根目录 `version.json` 清单（由 `scripts/prepare-release.mjs` 生成） |
| 更新源（4 个并发） | GitHub Pages `version.json`、GitHub Releases API、`raw.githubusercontent.com` 的 `version.json`、jsDelivr 镜像；取各源里版本号最高的结果，任意一个通就能收到更新（这是国内网络下自动更新的关键） |
| 下载源（3 个自动切换） | GitHub Release 附件 → GitHub Pages 上的 `download/study-cockpit.apk` → raw / jsDelivr 镜像；原生层逐个重试，全部失败才报错 |
| 启动检查 | APK 启动约 2.5 秒后自动检查；每次切回应用（`onResume`）、以及前台每 15 分钟再查一次（同一版本 30 分钟内不重复弹） |
| 自动更新 | 发现新版本默认自动下载并直接拉起系统安装界面；可在「系统设置 → 应用与更新」关掉「自动下载更新」，关掉后改为弹窗询问 |
| 进度与报错 | 底部更新面板显示下载进度、切换下载源、失败原因；设置页的「检查更新」会列出每个更新源的具体错误 |
| 手动检查 | 「系统设置 → 应用与更新 → 检查更新」，显示当前版本、最新版本、来源、更新说明、安装包大小与备用下载源 |
| 网页版 | 打开即是新版本；设置页的「检查更新」会给出 APK 下载链接 |

### 发新版步骤

```powershell
# 1. 改版本号（两处）：js/app-version.js 与 android/app/build.gradle，并更新 release-notes.md
# 2. 构建 APK（需要 JDK 17 + Android SDK + Gradle 8.7+）
$env:JAVA_HOME   = 'C:\path\to\jdk-17'
$env:ANDROID_HOME = 'C:\path\to\android-sdk'
.\scripts\build-apk.ps1            # 产物：dist\study-cockpit-v<版本>.apk
# 3. 生成 version.json + 备用下载镜像 download/study-cockpit.apk，并跑测试
node scripts\prepare-release.mjs
npm test
# 4. 提交并推送（version.json + download/study-cockpit.apk 必须一起推，Pages 才会提供清单与镜像）
# 5. 新建 GitHub Release（tag 用 v<版本>），把 APK 作为附件上传
```

> 为什么要有 `version.json` 和 `download/study-cockpit.apk`：国内网络访问 `api.github.com` / `github.com/releases/download` 经常超时，只靠 GitHub 单一通道会「检查更新没反应」。仓库里的这两份文件由 GitHub Pages 和 raw / jsDelivr 提供，等于多了三条更新与下载通路。

> 构建说明：Android Gradle 插件不接受含中文的工程路径，所以 `scripts/build-apk.ps1` 会把 `android/` 工程和网站文件复制到纯英文的临时目录（默认 `%LOCALAPPDATA%\StudyCockpitBuild`）再构建，构建产物再拷回 `dist/`。
>
> 签名：`android/keystore/studycockpit.jks`（别名 / 口令均为 `studycockpit`）**不入库**，请自己妥善保管；后续版本必须用同一签名，否则已安装的设备无法覆盖升级（需要先卸载旧版）。

## 部署到 GitHub Pages

站点已部署在 GitHub Pages（`main` 分支根目录，**Deploy from a branch**）：

- 线上地址：<https://maijiajian.github.io/lecture-app/>
- 每次推送到 `main` 分支后 GitHub 会自动重新发布（根目录已包含 `.nojekyll`，无需构建步骤）
- 如需重新配置：仓库 **Settings → Pages → Build and deployment**，Source 选 **Deploy from a branch**，分支 `main`，目录 `/ (root)`

> 如果以后想改用 GitHub Actions 部署：添加基于 `actions/configure-pages`、`actions/upload-pages-artifact`、`actions/deploy-pages` 的工作流，并把 Pages Source 切换为 **GitHub Actions** 即可。

## 目录结构

```text
index.html                 页面外壳（侧边栏、顶栏、底部导航、弹窗与提示容器）
logo.png                   应用 Logo（网页 / APK 图标来源）
manifest.webmanifest       PWA 清单（图标指向 icons/）
css/styles.css             科技蓝主题与响应式样式
js/app.js                  Hash 路由、导航、提醒检查、对外扩展接口
js/app-version.js          版本号、更新仓库与备用下载镜像（网页与 APK 共用，有单元测试校验一致性）
js/updater.js              多源检查更新 / 多镜像下载安装 / 更新进度面板（有单元测试）
js/school-links.js         学校常用入口（上课回放、WebVPN、教务、课程管理）
js/schedule-logic.js       纯函数：周次 / 单双周 / 节次 / 日期计算（有单元测试）
js/store.js                localStorage 状态、种子数据、CRUD、导入导出
js/notebook-export.js      记事本 / 学习收获总结导出为 Markdown（有单元测试）
js/pdf-timetable.js        课表 PDF 解析：内置极简 PDF 读取 + 课表网格还原（有单元测试）
js/semester-logic.js       学期 / 教学周表 / 节假日调休 / 按日期取课（有单元测试）
js/jw-import.js            导入弹窗与编排：PDF 文件、书签小助手、JSON / HTML / 文本解析（有单元测试）
js/adapters.js             平台同步适配器注册表（预留扩展模块）
js/utils.js                弹窗、Toast、站外链接打开、日期与截止时间格式化等
js/icons.js                内联 SVG 图标
js/course-colors.js        课程配色
js/pages/*.js              9 个页面：dashboard / schedule / semesters / tasks / notebook / projects / campus / replay / stats / settings
tests/schedule-logic.test.mjs  周次、单双周、统计逻辑测试
tests/notebook-export.test.mjs 记事本与学习收获导出测试
tests/jw-import.test.mjs       教务课表解析与链接参数编解码测试
tests/pdf-timetable.test.mjs   课表 PDF 解析测试（含合成 PDF 的端到端提取）
tests/semester-logic.test.mjs  多学期 / 教学周 / 节假日调休 / 单次调课测试
tests/store-seed.test.mjs      内置课表、平台入口与升级迁移测试
tests/updater.test.mjs         版本比较、更新清单解析、下载源去重与版本号一致性测试
version.json               最新版本清单（更新源之一，由 scripts/prepare-release.mjs 生成）
download/study-cockpit.apk 最新版 APK 镜像（Release 之外的备用下载源，随版本更新）
release-notes.md           当前版本的更新说明（写进 version.json）
android/                   Android 工程（WebView 外壳 + 应用内网页窗口 + 更新桥接）
android/.../MainActivity.java     主界面、JS 桥（AndroidApp：版本、下载安装、应用内打开）
android/.../WebPageActivity.java  应用内网页窗口（上课回放 / 教务 / 课程管理）
scripts/build-apk.ps1      构建 APK 的脚本（处理中文路径、同步网站资源）
scripts/prepare-release.mjs 生成 version.json 与备用下载镜像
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

- 所有课程、任务、记事、项目、学期与平台入口均保存在当前浏览器；清除站点数据或更换浏览器前请到「系统设置 → 数据导入与导出」导出 JSON 备份（备份文件包含全部学期）。
- 「清空所有数据」与「恢复示例数据」只作用于**当前学期**，其它学期不受影响。
- 课表截图中的部分教室 / 教师信息被截断，示例数据中已注明，请在课表页面点击课程编辑补充。
- 默认节次时间：1-2 节 08:50-10:25，3-4 节 10:40-12:15，5-6 节 14:00-15:35，7-8 节 15:45-17:20，9-10 节 19:00-20:35，11-12 节 20:45-22:20（每节 45 分钟，共 12 节，可在设置中逐节修改）；默认学期总周数为 22 周（网球Ⅲ 含 21-22 周）。
- 课表数据来自教务官方课表 PDF（2026-2027 学年第 1 学期）：周一至周六共 24 个上课时段，包含单双周（复变函数 6-18 双周、大学物理实验 1-15 单周）与单次周课程（理论力学 第 17 周、大学物理Ⅲ 第 12 周、形势与政策 第 13 周、马克思主义理论与实践 第 16 周、智能配送管理 第 14 周）。PDF 底部两门无固定时段的课程（实践课程 工程训练Ⅱ 1-4 周、其他课程 企业战略管理 1-16 周）未占用课表格子，如需提醒可在任务里自行添加。
- 升级说明：若浏览器中保存的仍是旧版（按截图整理）示例课表且未改动过，打开站点时会自动替换为上述 PDF 课表，并补上第 11、12 节与 22 周总周数；你自己编辑过或导入过的课表不会被覆盖。
- 预置校园平台入口：学校 WebVPN（webvpn.scut.edu.cn）、教务管理系统课表页（经 WebVPN）、维普（SCUT 入口）、课程管理系统（ecourse.scut.edu.cn 课程页）。平台地址都可在「校园系统」中修改或增删。
