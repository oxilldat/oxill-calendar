![Obsidian 1.13.0+](https://img.shields.io/badge/Obsidian-1.13.0%2B-8255D9)

<p align="center"><img src="docs/readme/cover.png" alt="适用于 Obsidian 的 Oxill Calendar" width="100%"></p>

[English](README.md) · [Русский](README.ru.md) · 简体中文

[演示](#演示) · [入门：新用户](#入门新用户) · [进阶指南](#进阶指南) · [支持](#支持) · [MIT 许可证](https://github.com/oxilldat/oxill-calendar/blob/main/LICENSE)

在日历中显示轮班与重复计划，分配日期状态，并打开每日、每周和每月笔记。

## 演示

<p align="center"><img src="docs/readme/demo.gif" alt="标记训练日并打开每日笔记" width="100%"></p>
<p align="center"><em>标记训练日并打开每日笔记</em></p>


## 入门：新用户

下面以我在工厂的工作安排为例：每周工作五天、休息两天，白班、夜班和晚班按周轮换。我也定期锻炼，希望通过状态标记训练日。

1. 打开 **Settings → Community plugins → Browse**，搜索 Oxill Calendar，选择 **Install → Enable**。
2. 打开 **Settings → Oxill Calendar → Calendar notes → Daily note**，将 **Folder** 设置为 `Calendar/Days`。第一次设置时，将 **Default template** 留空。
3. 展开 **Schedules**，点击 **Add schedule** 旁的 **Create**。命名为 `Work`，将开始日期设为 `2026-12-01`。
4. 按以下顺序设置三个阶段。每个阶段持续一个日历周。周一至周五填写 `8`，周末填写 `0`，并为各阶段选择不同颜色。

| 阶段 | 周一至周五 | 周六至周日 |
| --- | --- | --- |
| Day shift | 8 小时 | 0 小时 |
| Night shift | 8 小时 | 0 小时 |
| Evening shift | 8 小时 | 0 小时 |

<p align="center"><img src="docs/readme/01-schedule-periods-pastel.png" alt="Work 日程中的三个阶段" width="100%"></p>

Work 日程中的三个阶段


5. 保存日程。在 **Statuses** 中点击 **New status** 旁的 **Add**，输入 `Workout` 并选择颜色。
6. 点击 Obsidian 侧边功能区的日历图标，用月份箭头切换到 2026 年 12 月。12 月 1 日开始的一周显示白班，下一周显示夜班，再下一周显示晚班，之后循环。
7. 右键点击 12 月 8 日，选择 **Workout**。日期下方会出现彩色圆点。点击日期并确认创建，即可打开 `Calendar/Days/2026-12-08.md`。

截图还包含 Personal project 日程：一个 Project block 阶段，周二和周四各 2 小时，周六 4 小时。因此，重叠日期会显示为彩色扇区。每日模板还包含进阶指南中的状态 callout；创建笔记时不必添加它。

<p align="center"><img src="docs/readme/02-calendar-status-pastel.png" alt="通过日期菜单分配 Workout 状态" width="100%"></p>

通过日期菜单分配 Workout 状态

<p align="center"><img src="docs/readme/03-daily-note-pastel.png" alt="12 月 8 日的每日笔记及已选状态" width="100%"></p>

12 月 8 日的每日笔记及已选状态

首次安装时没有预设日程或状态。以下界面名称采用英文，因为当前插件界面仅支持俄语和英语。

## 进阶指南

### 日历与外观

通过功能区图标或 **Open calendar** 命令打开日历。点击日期打开每日笔记，点击周数打开每周笔记，点击月份名称打开每月笔记。Ctrl-click 或 Cmd-click 在分栏中打开。右键菜单还提供笔记操作，包括将现有笔记移入回收站。

| 设置 | 作用 |
| --- | --- |
| Interface language | 选择俄语或英语界面 |
| First day of week | 选择周一或周日，同时影响周笔记边界与日程阶段切换 |
| Current-month days only | 隐藏相邻月份日期 |
| Number color — light theme | 浅色主题日期数字颜色，默认黑色 |
| Number color — dark theme | 深色主题日期数字颜色，默认白色 |

设置按功能分为可折叠区域。**Reveal active note in calendar** 会将日历切换到已识别的周期笔记所在月份。

### 日历笔记

每种笔记都有独立文件夹和可搜索的 Markdown 模板字段。输入时会显示已有路径建议。模板留空会创建空白笔记。缺少的目标文件夹会按需创建，不会自动添加年份子文件夹。

| 类型 | 固定文件名格式 | 示例 |
| --- | --- | --- |
| 每日 | `YYYY-MM-DD` | `2026-12-01.md` |
| 每周 | `YYYY-[W]WW` | `2026-W49.md` |
| 每月 | `YYYY-MM` | `2026-12.md` |

每周名称使用日历年 `YYYY` 和 ISO 周数 `WW`。跨年时，它与使用 ISO 周所属年份 `GGGG` 的文件名不同。插件不会自动重命名已有文件。

- **Confirm note creation：** 从日历创建缺失笔记前请求确认。
- **Note indicator：** 用折角、数字上方线条或下划线标记已有每日笔记。
- **Indicator color：** 设置三种样式的颜色。
- **Corner outline：** 设置 0.5–1.5 px 的黑色内描边，仅在折角模式下出现。

启用 **Separate templates by weekday** 后，可以为一周七天分别选择模板。某一天留空时使用 **Default template**。模板只在创建笔记时应用。

| 模板语法 | 输出 |
| --- | --- |
| `{{title}}` | 不含 `.md` 的文件名 |
| `{{date}}` | 笔记日期，格式为 `YYYY-MM-DD` |
| `{{date:DD.MM.YYYY}}` | 使用指定 Moment 格式的笔记日期 |
| `{{time}}` | 当前时间 `HH:mm` |
| `{{time:HH:mm:ss}}` | 含秒的当前时间 |
| `{{monday:YYYY-MM-DD}}` | 所选日历周中周一的日期 |

星期语法支持 `monday`、`tuesday`、`wednesday`、`thursday`、`friday`、`saturday`、`sunday`，冒号后填写日期格式。每周模板的日期指所选周的第一天，每月模板的日期指当月第一天。

### 每日笔记连接器

独立的 **Connectors → Daily notes** 分类可连接已有笔记集合。启用后设置 **Daily notes folder** 和 **Date property**（例如 `date`）。插件搜索该文件夹及其子文件夹。

笔记需要有效的 `YYYY-MM-DD` 文件名，或以下日期属性：

```yaml
---
date: "2026-12-01"
---
```

属性优先于文件名。日历自身目标路径中的笔记优先于连接器结果。若同一天匹配多个文件，打开日期时按路径字母顺序选择第一个。连接器不重命名文件，也不与 Obsidian 核心 Daily notes 插件同步设置。

### 重复日程

日程包括名称、精确开始日期和有序阶段。没有工作/项目类型选择器：可分别为工作、锻炼、学习和项目建立日程。最多同时使用四个活动日程。阶段包括名称、颜色及每天的小时数；零小时表示休息日。

阶段按列表顺序每周切换并持续循环。切换边界由一周起始日决定。如果日程从周三开始，之前的周一和周二不显示；第一阶段只覆盖该周剩余日期，下一个阶段从新的一周开始。没有单独的重复间隔设置，也没有日程分组系统。

**Appearance** 可选择日期彩色描边或填充。多个日程重叠时以彩色扇区共享日期。悬停可查看阶段名称与小时数。

右键日期可在日程内选择阶段、停用当天日程或恢复自动轮换。范围操作可在起止日期之间（含两端）切换阶段或停用日程。所选阶段仍按星期小时数执行，因此零小时日期保持休息。恢复自动仅移除覆盖，不重新开始循环。

归档后停止显示未来日程，保留归档日期及之前的历史。活动日程少于四个时可恢复，并继续原周期。只能删除已归档日程；删除会移除全部显示，包括历史日期。

### 状态与笔记任务

状态定义数量不限，每个都有名称和颜色。每个日期最多三个状态，通过右键菜单分配。**Dot appearance** 控制日历状态点的黑色描边。

在 **Bulk actions** 中可为日期范围设置重复状态，间隔单位为天：`1` 表示每天，`2` 表示隔天。已有三个其他状态的日期会被跳过。可清除整个日历或指定范围（含两端）的分配；状态定义与颜色保留。

启用 **Statuses in daily notes**，然后在每日模板或已注明日期的笔记中添加：

```markdown
> [!oxill-statuses]- Statuses
```

减号表示默认折叠。**Status callout** 旁的复制按钮可复制此语法。没有这个 callout 就不会显示任务列表。

阅读模式和已渲染的 Live Preview 中会列出全部状态。勾选表示该状态已分配给笔记日期。点击复选框会更新日历，并遵守每天三个状态的限制。笔记须由每日文件夹或连接器识别。Callout 使用 Obsidian 原生样式，不向 Markdown 写入任务。

这些是虚拟任务，Dataview 不会将其索引为普通 Markdown 任务。目前没有专用 Dataview 集成或公开插件 API。

### 工作时段

启用 **Work periods → Enable timer**，通过功能区计时器图标或 **Open work periods** 命令打开面板。面板提供 **Start** 和 **Start without timer**。最多两个计时器可独立运行，工作期间就能填写成果描述。

工作时蓝色计数器显示累计工作时间；暂停时红色计数器显示累计暂停时间。停止后，时段进入 **Awaiting report**。填写描述并点击 **Save**，报告会追加到开始日期对应的每日笔记。此明确操作会写入工作时段章节，必要时创建每日笔记。

**Start without timer** 立即创建记录，使用 **Untimed report template**，默认输出 `- {{description}}`。普通计时使用 **Report template**。两个字段都支持 Markdown 文件建议；`+` 按钮在仓库根目录创建基础模板，信息按钮说明可用变量。

| 变量 | 值 |
| --- | --- |
| `{{date}}` | 开始日期 |
| `{{start}}`、`{{end}}` | 开始及结束时间 `HH:mm` |
| `{{duration}}` | 工作与暂停的总时间 |
| `{{workDuration}}` | 不含暂停的工作时间 |
| `{{pauseDuration}}` | 累计暂停时间 |
| `{{description}}` | 填写的成果 |

日期和时间可指定格式，例如 `{{date:DD.MM.YYYY}}`、`{{start:HH:mm:ss}}`。时长以整分钟输出。重启后计时器恢复为暂停；当前实现会先计入截至重新打开时的时间。关闭跟踪会暂停活动计时器。删除未保存时段只删除草稿，不删除已保存报告。

### 存储、兼容性与限制

设置、日程、日期覆盖、状态分配及未保存时段保存在 `.obsidian/plugins/oxill-calendar/data.json`。笔记与模板是 Markdown 文件。迁移仓库时，请同时备份插件数据及相关笔记。

Manifest 声明支持桌面和移动端，最低 Obsidian 版本为 1.13.0。界面仅支持俄语和英语，中文 README 不代表已有中文界面。插件本地运行，无遥测，无外部账户要求。基于 Liam Cain 的 Calendar，来源说明见 [FORK.md](https://github.com/oxilldat/oxill-calendar/blob/main/FORK.md)。

## 支持

- [GitHub Issues](https://github.com/oxilldat/oxill-calendar/issues) — 报告问题或建议功能。
- [Telegram](https://t.me/oxilldat) — 新闻与更新。
- [Boosty](https://boosty.to/oxilldat) — 支持开发。
- [YouTube](https://www.youtube.com/@oxilldat) — 视频。
