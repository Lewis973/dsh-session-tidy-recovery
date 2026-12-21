# Changelog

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
