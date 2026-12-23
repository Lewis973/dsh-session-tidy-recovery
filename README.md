# 会话清理 · dsh-session-tidy-recovery

> 命名说明：原暂定包名 `dsh-session-tidy` 在 npm 与 GitHub 已有多个同名项目；本插件尚未发布，已改名为 `dsh-session-tidy-recovery`。中文名「会话清理」与回收站路径 `storages/session-tidy` 保持不变。

面向 DeepSeek Harness 0.3.0-rc.2 的本地会话清理插件：把已删会话残留、孤儿附件、孤儿会话和可确认的第三方缓存统一体检、分级报告，并先移入**可恢复的回收站**。默认少打扰，不做上下文压缩、不清理其他 agent 数据、不修配置、不 GC worktree、不扫任意目录。

## 磁盘空间（0.2.0）

- 0.2.0 新增：全选安全项 / 清空选择 / 按类别筛选；大文件按文件夹分组、显示修改时间与「打开所在位置」；上次清理报告直接显示在设置页。
- 新增重复文件检测（大小预筛 + SHA-256，默认保留第一份，其余副本需确认）、疑似卸载残留（对照已安装程序清单）、应用占用只读报告（微信、QQ、Steam 等）、Windows 系统维护只读报告、失效 PATH 环境变量只读报告、缓存迁移预览（只读）。
- 每项垃圾补充应用/用途关联说明（如「QQ · 聊天记录与文件」「疑似卸载残留 · shapez（Cache）」）。


- 只读扫描磁盘占用、用户临时文件（2 天前）、常见开发工具缓存、浏览器缓存、崩溃转储。
- 大文件（Downloads/Desktop/Documents ≥100MB）只做提示，不提供清理。
- 勾选候选后移入同一可恢复回收站（reason=disk-cleanup），移动前重新校验大小和文件数；可在回收站恢复或彻底删除。
- 调研参考（仅借鉴功能，不合并代码）：[miyunmoshi/dsh-disk-cleanup](https://github.com/miyunmoshi/dsh-disk-cleanup)、[wangzhanchao883/dsh-disk-manager](https://github.com/wangzhanchao883/dsh-disk-manager)、[coff33ninja/mcp-system-cleanup](https://github.com/coff33ninja/mcp-system-cleanup)、[zl2237/system-cleanup](https://github.com/zl2237/system-cleanup)、[xiaofenggan01/disk-cleaner-skills](https://github.com/xiaofenggan01/disk-cleaner-skills)。

## 能做什么

- **设置 →「会话清理」主面板**：顶部显示可回收大小、可清理项数、回收站占用；「开始体检」→ 分组结果 → 默认只勾选「安全清理」项 → 确认单 →「移入回收站（可恢复）」→ toast 提供「撤销」与「查看回收站」。
- **结果分组**：已删会话残留（投影缓存、工作区悬空引用、派生搜索索引、第三方缓存/账本）、孤儿附件、孤儿会话（父会话已不存在的子代理 / 未登记日志）、回收站。每项显示大小、来源、理由、风险（仅三类：安全清理 / 需确认 / 受保护）。
- **回收站**：`$DSH_HOME/storages/session-tidy/trash/<batch-id>/`，每批带 `manifest.json`。按批次恢复、可彻底删除（二次确认）。默认保留 30 天，自动到期清理默认关闭。缺/坏 manifest 的批次显示为「损坏的回收站批次」：不可恢复，只能经二次确认彻底清理。
- **会话菜单「删除会话…」**：默认「移入回收站（可恢复）」并可撤销（撤销会重新载入已删的主会话）；「彻底删除…」是显式第二动作，带确认；确认界面是与右击会话菜单同款材质的轻量卡片（340px、菜单材质模糊背景/圆角/阴影、菜单行按钮），保留全部信息与二次确认。仅真正运行中（Agent.status=running）的会话受保护；空闲但仍在内存的会话可删除，删除后会从内存注册表脱离；主会话会级联子代理会话；对话框显示会话数、子代理数、大小和残留数。若检测到 `@michengai/dsh-archive-manager` 等已知删除插件，会隐藏自己的菜单入口；其 `api-session/removed` 事件仍进入同一清理管线。
- **自动清理默认**：彻底删除会话后自动清理该会话的低风险 DSH 残留与已确认属于它的第三方快照/缓存（默认开启，全部先进回收站）；`cost-meter` 账本、孤儿附件批量自动清理、回收站自动永久删除默认关闭。
- **开机对账**：启动后约 6 秒做一次只读体检，有发现就在「会话清理」设置图标上显示徽标；开启「自动清理孤儿」才会自动移入回收站。
- **只读模型工具** `session_tidy_scan`：返回体检摘要与候选，不移动/删除文件；破坏性操作只存在于 UI。

## 安装

要求 DSH `^0.3.0-rc.2`。

- **Desktop（推荐）**：设置 → 插件 → 添加插件 → 选择本地 `.tgz`（或本地开发目录）。本环境 Desktop profile 由 Electron 管理，不要手改 profile 文件。
- **CLI 管理的 profile**：`dsh plugin --profile <profile-name> add "<tgz 的绝对路径>"`。
- **从 GitHub Release 安装**：`dsh plugin --profile <profile-name> add "https://github.com/Lewis973/dsh-session-tidy-recovery/releases/download/v0.2.0/dsh-session-tidy-recovery-0.2.0.tgz"`。
- 开发期也可以调用 `plugin_manager` 的 `install_bundle`，`target` 传 tgz 绝对路径。

GitHub 仓库：https://github.com/Lewis973/dsh-session-tidy-recovery 。打包文件为 `dsh-session-tidy-recovery-0.2.0.tgz`；Release 附件：https://github.com/Lewis973/dsh-session-tidy-recovery/releases/download/v0.2.0/dsh-session-tidy-recovery-0.2.0.tgz 。

## 配置

设置页「高级设置」写入 `$DSH_HOME/storages/session-tidy/settings.json`（仅此目录）。默认值：

| 配置 | 默认 | 说明 |
|---|---|---|
| `autoCleanAfterPurge` | `true` | 彻底删除会话后自动清理低风险残留，全部进回收站 |
| `autoCleanOrphans` | `false` | 开机对账发现孤儿时自动移入回收站（仅移入，不永久删） |
| `autoPurgeExpiredTrash` | `false` | 回收站到期自动彻底删除 |
| `trashRetentionDays` | `30` | 回收站保留天数（1–3650） |
| `bootDelayMs` | `6000` | 开机只读对账延迟（5000–8000） |
| `adapters.billionContext` | `true` | 仅处理 DSH_HOME 内可验证的 billion-context 快照 / index.db 已知表 |
| `adapters.costMeter` | `false` | cost-meter 账本/明细；开启后风险为「需确认」且先备份 |
| `adapters.dshContext` | `true` | dsh-context `overview-cache.v3/shard-*.json` |
| `adapters.archiveProjcache` | `true` | archive-manager 旧版 projcache 文件（当前官方 `session_projcache` 属核心残留，不受此开关影响） |

## 安全与存储

- 所有写入都在 `DSH_HOME` 内；不联网、不上报，诊断/清单不包含对话正文。
- 回收站：`$DSH_HOME/storages/session-tidy/trash/<batch-id>/manifest.json`；`payload/` 存被移动文件/目录，`backup/` 存 JSON/SQLite 备份。`audit.jsonl` 记录清理、恢复、永久删除。
- 写操作使用 `write.lock` 单写锁（跨实例）；失败或崩溃留下的 `applying` 批次在启动时回滚。JSON 原子写入；SQLite 用 `VACUUM INTO` 先备份再事务删行，可从备份回填。
- 严格拒绝符号链接/联接与路径穿越；恢复目标已存在时不覆盖。
- **多帧 zstd**：逐帧扫描并解压，任何帧损坏或尾部截断都失败关闭（fail closed）。
- **孤儿附件 fail closed**：只对全部存活会话日志（含归档）做引用计数；任何一份日志读不出来/不完整，就暂停孤儿附件与孤儿会话候选，共享附件绝不删。附件对象同时覆盖 `attachments/v1/objects` 与 `file-objects`。
- **cost-meter**：仅删除已删会话的 `days[*].sessions[]` / 最近明细行，不改 `cost`、`byProviderModel` 等总额字段；默认关闭，开启后风险为「需确认」。
- **工作区引用**：运行时通过官方 `workspaceRegistry` 的 `Workspace.detachSession` / `unarchiveSession` / `unpinSession` 清理，并先备份 `workspace.json`；服务缺失时回退到带备份的 JSON 编辑。
- **派生索引**：只处理带 DSH 已知 `application_id` 与 schema 版本的 SQLite（当前 v8），识别 `persisted_sessions` / `persisted_docs`；未知格式安全跳过。
- **第三方**：格式不识别/插件不存在/不在 DSH_HOME 内都安全跳过。billion-context 的外部 XDG 目录（如 `~/.local/share/billion-context`）不在 DSH_HOME 写入授权内，本版不改；只处理 DSH_HOME 内候选目录（如 `storages/billion-context`）的 JSON 快照和已知表的 `index.db`。dsh-context 仅 `overview-cache.v3/shard-*.json`。

## 已知限制

- 未实现 P1 的「会话生成文件逐项勾选」、诊断包导出、其他 agent 只读占用显示；只实现了只读 `session_tidy_scan`。
- 只支持当前 JSONL 会话存储布局与当前 DSH 0.3.0-rc.2 的会话格式；未来格式变化会跳过，不会猜测。
- 搜索索引若不在 DSH_HOME 内或不是已知 schema，会跳过并说明，不越界写。
- 外部删除插件检测：Host 侧检查已知删除包名；客户端额外读取 `sidebar.workspaces.session.menu.item` 的已注册占用者，发现删除类条目（如 `dsh-ux-boost`）就隐藏本插件菜单入口。未列出的删除插件仍会通过 `api-session/removed` 进入清理管线，但可能同时显示本插件菜单入口。
- `billion-context` 的 index.db 仅处理已知会话键表；不清理其内容引用计数/缓存 blob。
- 自动到期清理按启动对账和 6 小时间隔检查；应用不运行时不触发。
- 目前只在本机 Windows + DSH 0.3.0-rc.2 上验证；未在真实用户数据上执行任何清理。

## 验证

- `node --test`：26 项 fixture 测试（20 项引擎/安全 + 2 项磁盘清理 + 2 项 Host 入口/路由/外部事件与活动状态集成），覆盖多帧 zstd、共享/孤儿附件、损坏日志 fail closed、运行中保护、级联删除与恢复、cost-meter 总额不变、路径逃逸、并发锁、回收站不自动永久删除、崩溃回滚、第三方适配等。
- `plugin_check` 无 P0/P1；`virtual_dsh` 加载 `problems: []`。
- 测试只在临时 `DSH_HOME` fixture / virtual_dsh 中进行，不触碰真实会话数据。

## 参考来源

仅借鉴设计与格式认知，未复制参考仓库源码。完整许可声明见 [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md)：

- [Donglin027/dsh-session-cleanup](https://github.com/Donglin027/dsh-session-cleanup)（MIT）：删除事件后清理、附件引用、账本/缓存清单。
- [FenrirCait/dsh-session-leftover-purge](https://github.com/FenrirCait/dsh-session-leftover-purge)（MIT）：第三方适配格式、开机对账、备份恢复。
- [xrn1997/dsh-session-delete](https://github.com/xrn1997/dsh-session-delete)（Apache-2.0）：回收站/归档/维护体验与 0.3.0-rc.x 兼容思路。
- [overspread/dsh-session-backup](https://github.com/overspread/dsh-session-backup)（MIT）：先备份后删除、批量恢复体验。
- [Biste-Wang/dsh-session-file-cleanup](https://github.com/Biste-Wang/dsh-session-file-cleanup)（MIT）：逐文件风险勾选体验（本版未实现该 P1 功能）。
- [a307608689-afk/dsh-session-trash](https://github.com/a307608689-afk/dsh-session-trash)（MIT）：保留期、自检、路径安全思路。
- [ZeroKingHao/dsh-cleaner](https://github.com/ZeroKingHao/dsh-cleaner)（仓库无 LICENSE 文件；仅借鉴思路，未使用其代码）：日志/缓存/索引残留范围。
- 风险分级与先报告后清理的体验参考：agent-hoard、agent-cleaner、spoilheap。
