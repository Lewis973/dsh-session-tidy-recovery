# Changelog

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
