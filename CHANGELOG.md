# Changelog

## 0.3.0 — 2026-12-23

- 用户可见设置页重写为 4 个 tab（清理 / 磁盘空间 / 回收站 / 设置），支持箭头键切换与 ARIA tab/tabpanel；设置表单显示“有未保存更改”状态。
- CSS 去重：123 条规则合并为 102 条唯一选择器，移除 21 条重复覆盖。
- 删除冗余：README 合并重复的磁盘说明、package files 移除 test（测试保留仓库）；清理旧 tgz 与验证缓存。

## 0.2.0 — 2026-12-23

- 新增全选安全项 / 清空选择 / 按类别筛选；大文件按文件夹分组、显示修改时间、打开所在位置。
- 设置页直接显示上次磁盘清理报告（移入项、跳过原因），不导出额外文件。
- 新增重复文件检测（大小预筛 + SHA-256，默认保留第一份，其余副本需确认）、疑似卸载残留（对照已安装程序清单）、应用占用只读报告（微信、QQ、Steam 等）、Windows 系统维护只读报告（休眠、Windows.old、更新缓存、WinSxS 等）、失效 PATH/环境变量只读报告、缓存迁移预览（只读）。
- 每项垃圾补充应用/用途关联说明，例如“微信 · 聊天记录与文件”“QQ · 聊天记录与文件”。

## 0.1.5 — 2026-12-23

- 修复暗色设置页主按钮可读性：`.st-btn` 覆盖层盖掉了 `.st-btn-primary` 的背景，导致深色文字配深色背景；恢复主按钮 brand 背景与对比文字。
- 禁用按钮改为可读的 secondary 文字 + layer-2 背景，不再靠 0.55 opacity 变暗。

## 0.1.4 — 2026-12-23

- 新增「磁盘空间」：只读扫描磁盘占用、用户临时文件（2 天前）、常见开发缓存、浏览器缓存、崩溃转储；大文件只做提示；勾选后移入同一可恢复回收站（disk-cleanup / abs-move），清理前重新校验大小和文件数。
- 设置页改为 DSH 统一风格：564px 内容宽、18px 标题、13px 分组标题、20px 圆角卡片、原生按钮样式。
- 调研参考（仅借鉴功能，不合并代码）：miyunmoshi/dsh-disk-cleanup、wangzhanchao883/dsh-disk-manager、coff33ninja/mcp-system-cleanup、zl2237/system-cleanup、xiaofenggan01/disk-cleaner-skills。

## 0.1.3 — 2026-12-23

- 删除会话确认改为与右击会话菜单同款的轻量卡片（右下角 340px、菜单材质模糊背景/16px 圆角/阴影/4px 内边距、13px/20px 菜单行按钮），菜单项也用原生同款图标、字体、行高与 hover；仍保留会话数/子代理/字节、残留数/字节、回收站提示、取消/移入回收站/彻底删除、彻底删除二次确认与 Esc/焦点管理。
- 提速：`_readSessionLog` 按 size+mtime+ctime 缓存 header/refs（最多 512 条，文件变则失效）；`_buildDeletePlan` 的第一次 scan 跳过 adapter 且不覆盖 lastScan。
- 实测真实 home（6 个会话）：`getDeleteInfo` 3.64s → boot scan 预热后 ~73ms（冷启动 1.74s）。
- 修复撤销恢复竞态：恢复会话日志后 DSH 可能重建 `session_projcache`，旧缓存备份恢复会因目标已存在而变成 `restore-incomplete`。现在 residual 派生缓存目标已存在时保留新缓存并视为恢复成功（主会话日志冲突仍拒绝）；`restore-incomplete` 可重试并在回收站 UI 可点恢复。
- 删除后脱离内存注册表改为先 `sessions` 后 `agents`，避免 `agent/disposed` 再次发布 `api-session/added` 把已删会话加回侧栏。

## 0.1.2 — 2026-12-23

- 修复删除会话误报「正在运行或仍处于活动状态的会话受保护」：活动判定由“存在 live Session/Agent”改为官方 `Agent.status === 'running'`（并保护待办 inbox）；空闲但仍在内存的会话可进入删除确认。
- 删除成功后从 `agents` / `sessions` 内存注册表脱离，触发 `api-session/removed` 更新侧栏。
- 会话 purge 暂存目录与跨卷 move fallback 也改用 `removeTreeForce`，避免同类只读文件删除失败。
- 修复删除空闲 live 会话后 toast「撤销」只恢复文件、侧栏仍「暂无会话」：restoreBatch 返回 restoredSessionIds，restore 路由调 `sessionController.resolveAgent` 重新加载被删主会话。

## 0.1.1 — 2026-12-21

- 修复 Windows 回收站彻底删除：附件 move 来的文件带只读位，`fs.rmSync(recursive)` 删掉 manifest 后遇 EPERM 中途失败，留下无 manifest 的 payload 并在下次操作报 ENOENT。
- 彻底删除改为递归去只读位并最后删 manifest；失败仍保留 manifest 可重试。
- 缺/坏 manifest 的回收站目录显示为「损坏的回收站批次」（大小/文件数，不可恢复），经二次确认可彻底清理，不再抛裸 ENOENT。

## 0.1.0 — 2026-12-21

- 包名因 npm/GitHub 重名由暂定 `dsh-session-tidy` 改为 `dsh-session-tidy-recovery`；中文名与回收站路径不变。
- 首个公开版本：GitHub `Lewis973/dsh-session-tidy-recovery` Release `v0.1.0`。

- 首个本地开发版：设置页「会话清理」主面板、风险分级、确认单、toast 撤销、批次回收站。
- 会话菜单删除入口：运行中保护、子代理级联、默认移入回收站、显式二次确认彻底删除。
- 统一 `api-session/removed` 外部删除清理管线；开机约 6 秒只读对账与设置图标徽标。
- 多帧 zstd 严格解码与 fail-closed 孤儿附件引用计数；共享附件保留。
- 回收站 manifest、JSON/SQLite 备份、恢复/回滚、单写锁、路径/符号链接防护。
- 可选第三方适配：billion-context、cost-meter、dsh-context、archive-manager 旧 projcache。
- 只读模型工具 `session_tidy_scan`；17 项 fixture 集成测试。
- 其他删除类菜单占用者（如 dsh-ux-boost）自动隐藏本插件入口；高级设置表单补齐 aria-label。
