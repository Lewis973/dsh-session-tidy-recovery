window.__ModuleLoader__.load({
  id: 'dsh-session-tidy-recovery',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'dsh-session-tidy-recovery';
    const ROUTE = '/api/session-tidy';

    const zh = {
      nav: '会话清理',
      title: '会话清理',
      intro: '把已删会话的残留、孤儿附件和孤儿会话移入可恢复的回收站。',
      cleanSelected: '清理所选', startScan: '开始体检', cancelScan: '取消扫描', rescan: '重新体检', scanning: '正在体检…',
      loading: '正在读取状态…', retry: '重试', fetchError: '无法连接本地清理服务。', scanError: '体检失败：',
      emptyTitle: '很干净：没有发现可清理项。', emptyHint: '可以再次体检，确认是否有新的残留。',
      groupResidual: '已删会话残留', groupOrphanAttachments: '孤儿附件', groupOrphanSessions: '孤儿会话', groupTrash: '回收站',
      riskSafe: '安全清理', riskConfirm: '需确认', riskProtected: '受保护',
      statReclaimable: '可回收大小', statCount: '可清理项数', statTrash: '回收站占用',
      confirmTitle: '确认移入回收站', confirmBody: '移动到可恢复的回收站：', cancel: '取消', confirmMove: '移入回收站（可恢复）',
      toastMovedPrefix: '已移入回收站 ', toastMovedMid: ' 项 · 释放 ', undo: '撤销', viewTrash: '查看回收站', dismiss: '关闭',
      trashTitle: '回收站', trashEmpty: '回收站是空的。', trashHint: '默认保留 30 天；自动到期彻底删除默认关闭。',
      restore: '恢复', purge: '彻底删除', purgeConfirmTitle: '彻底删除这个批次？', purgeConfirmBody: '这个操作不可恢复。批次内的项目会从磁盘删除。', confirmPurge: '确认彻底删除', back: '返回', openTrash: '打开回收站',
      advanced: '高级设置', saveSettings: '保存设置', settingsSaved: '设置已保存。重新体检后生效。',
      settingAutoCleanAfterPurge: '彻底删除会话后，自动清理低风险残留（移入回收站）',
      settingAutoCleanOrphans: '自动清理孤儿（仅移入回收站）', settingAutoPurge: '回收站到期后自动彻底删除', settingRetention: '回收站保留天数', settingBootDelay: '开机对账延迟（毫秒，5000–8000）',
      adaptersTitle: '第三方插件残留适配', adapterBillion: 'billion-context 快照 / index.db', adapterCost: 'cost-meter 账本 / 明细（默认关闭）', adapterDshContext: 'dsh-context 概览缓存', adapterArchive: 'archive-manager 旧 projcache',
      deleteMenu: '删除会话…', deleteTitle: '删除会话', deleteIntro: '将删除：', deleteSessionCount: ' 个会话', deleteResidual: '残留 ', deleteBytes: '合计',
      deleteTrashBtn: '移入回收站（可恢复）', deletePurgeBtn: '彻底删除…', deleteProtected: '正在运行或仍处于活动状态的会话受保护，不能删除。',
      deletePurgeTitle: '确认彻底删除会话？', deletePurgeWarning: '会话日志将永久删除，不能恢复；低风险残留会先进回收站。', deletePurgeConfirm: '确认彻底删除', deleteFailed: '删除失败：', restoreFailed: '恢复失败：', purgeFailed: '彻底删除失败：',
      noticeRestored: '已恢复到原位置。', noticePurged: '已彻底删除该批次。', noticeSessionPurge: '会话已彻底删除。', noticeNoSelection: '没有可清理的项目，请重新体检。',
      warnings: '注意事项', notes: '跳过说明', selectedHint: '默认只勾选安全清理项。', source: '来源', size: '大小',
      noFindings: '没有发现', protectedNote: '受保护项不会被清理。', trashAutoOff: '自动到期清理默认关闭',
      externalDeleteNote: '检测到其他删除插件：会话菜单入口已隐藏，但它的删除事件仍会进入同一清理管线。',
      advancedHint: '这些开关会保存在 DSH_HOME 内；更改后重新体检生效。',
      deleteDialogTitle: '删除会话', deleteBusy: '正在准备…', deleteTrashHint: '默认移入回收站，可撤销。', deleteSubagents: '含子代理级联',
      saved: '已保存', close: '关闭', loadingShort: '读取中…', unknown: '未知',
      reasonManual: '手动清理', reasonDeleteSession: '删除会话', reasonDeletePurge: '彻底删除后的残留清理', reasonExternal: '外部删除事件', reasonAutoOrphans: '自动清理孤儿', reasonDiskCleanup: '磁盘缓存清理', reasonDamaged: '损坏的回收站批次', trashDamagedHint: 'manifest.json 缺失或损坏：无法恢复，只能彻底清理。', trashRestoreIncompleteHint: '部分项目未能恢复，可再次点「恢复」重试；已恢复的项目不会重复。',
      diskTitle: '磁盘空间', diskIntro: '只读扫描用户临时文件、开发工具缓存和浏览器缓存；选中后移入回收站可恢复。大文件只做提示。',
      diskScanStart: '扫描磁盘空间', diskRescan: '重新扫描磁盘', diskSummary: '可清理候选', diskCount: '候选', diskLargeCount: '大文件提示',
      diskCatTemp: '临时文件', diskCatDevCache: '开发工具缓存', diskCatBrowserCache: '浏览器缓存', diskCatCrash: '崩溃转储/日志',
      diskLarge: '大文件（仅提示）', diskLargeHint: '大文件只做提示，不会被本插件清理。', diskNoDrives: '没有读取到磁盘信息', diskFree: '可用',
      diskMoveBtn: '移入回收站（可恢复）', diskConfirmTitle: '确认移入回收站？', diskConfirmBody: '将把这些磁盘缓存移入可恢复回收站：', diskConfirm: '移入回收站（可恢复）',
      diskPartial: '扫描达到时间上限，结果可能不完整。', diskHint: '仅移动勾选的当前扫描候选；清理前会重新校验大小和文件数。',
      diskCatDuplicate: '重复文件', diskCatLeftover: '疑似卸载残留', diskFilterAll: '全部类别', diskFilterLabel: '按类别筛选', diskSelectSafe: '全选安全项', diskClearSelect: '清空选择', diskSelectHint: '默认只勾选安全项；重复文件、疑似残留和浏览器缓存需逐项确认。',
      diskLastReport: '上次磁盘清理', diskLastMoved: '已移入回收站', diskLastSkipped: '跳过', diskLastNoMoved: '没有移动任何项目', diskLastReportHint: '可在下方回收站恢复；报告直接显示在设置页，不导出文件。',
      diskReveal: '打开所在位置', diskModified: '修改时间', diskAppUsage: '应用占用（只读）', diskAppUsageHint: '只读显示，不会清理；应用与用途按常见安装路径匹配。', diskSystem: 'Windows 系统维护（只读）', diskSystemHint: '只报告，不执行系统清理；需要管理员权限的项目会标注。', diskEnv: '失效 PATH / 环境变量（只读）', diskEnvHint: '读取当前进程环境；清理前请备份 HKCU 的 Environment 键。本插件只报告，不修改。', diskEnvNone: '未发现失效条目。', diskMigration: '缓存迁移预览（只读）', diskMigrationHint: '仅预览目标盘，不会执行迁移；请确认目标路径。', diskMigrationEnough: '目标盘空间足够', diskMigrationNotEnough: '目标盘空间不足', diskMigrationNoTarget: '没有其他可用磁盘', diskMigrationTarget: '目标', diskMigrationSource: '源', diskDuplicatesHint: '按 SHA-256 分组；默认保留每组第一份，仅其他副本进入候选，需逐项确认。', diskLeftoversHint: '对照已安装程序清单；找不到匹配且含缓存/日志的目录才会列出，仍需复核。', diskSystemUnavailable: '需管理员查看', diskSystemNoBytes: '未测量', diskAppReadOnly: '只读', diskShowAll: '显示全部候选', diskShowing: '显示前 12 项，共', diskFolder: '文件夹',
      tabLabel: '会话清理页面导航', tabClean: '清理', tabDisk: '磁盘空间', tabTrash: '回收站', tabSettings: '设置', settingsGroupGeneral: '清理与保留', settingsDirty: '有未保存更改', settingsInSync: '与当前设置一致',
    };

        const CSS = [
      '.st-page h2 { margin: 0; font-size: 16px; }',
      '.st-page p { margin: 0; }',
      '.st-btn:focus-visible, .st-check:focus-visible, .st-icon-btn:focus-visible, .st-menu-item:focus-visible, .st-link:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }',
      '.st-btn-danger { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }',
      '.st-progress { height: 8px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; margin: 8px 0; }',
      '.st-progress-bar { height: 100%; background: var(--dsw-alias-brand-primary); transition: width .15s linear; }',
      '.st-muted { color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1.55; }',
      '.st-error { border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 8px; padding: 10px 12px; color: var(--dsw-alias-state-error-primary); margin: 12px 0; }',
      '.st-warn { border: 1px solid var(--dsw-alias-state-warn-primary); border-radius: 8px; padding: 10px 12px; margin: 12px 0; }',
      '.st-finding input { width: 18px; height: 18px; margin-top: 2px; accent-color: var(--dsw-alias-brand-primary); }',
      '.st-finding-top { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: baseline; justify-content: space-between; }',
      '.st-finding-title { font-weight: 550; }',
      '.st-meta { display: flex; flex-wrap: wrap; gap: 4px 12px; color: var(--dsw-alias-label-secondary); font-size: 12px; margin-top: 2px; }',
      '.st-why { color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1.55; margin-top: 4px; }',
      '.st-risk { font-size: 12px; border: 1px solid currentColor; border-radius: 999px; padding: 0 8px; white-space: nowrap; }',
      '.st-risk[data-risk="safe"] { color: var(--dsw-alias-state-success-primary); }',
      '.st-risk[data-risk="confirm"] { color: var(--dsw-alias-state-warn-primary); }',
      '.st-risk[data-risk="protected"] { color: var(--dsw-alias-label-secondary); }',
      '.st-field { display: flex; gap: 8px; align-items: flex-start; margin: 10px 0; font-size: 14px; }',
      '.st-field input[type="checkbox"] { margin-top: 3px; }',
      '.st-number { width: 100px; min-height: 30px; padding: 2px 6px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }',
      '.st-backdrop { position: fixed; inset: 0; z-index: 1000; background: var(--dsw-alias-bg-overlay); display: flex; align-items: center; justify-content: center; padding: 16px; pointer-events: auto; }',
      '.st-modal { width: min(640px, 100%); max-height: 86vh; overflow: auto; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px; padding: 18px; box-shadow: 0 12px 36px color-mix(in srgb, var(--dsw-alias-label-primary) 18%, transparent); }',
      '.st-modal-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 10px; }',
      '.st-modal h2 { margin: 0; font-size: 18px; }',
      '.st-icon-btn { min-width: 32px; min-height: 32px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; font-size: 18px; line-height: 1; }',
      '.st-modal-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 16px; }',
      '.st-backdrop-card { align-items: flex-end; justify-content: flex-end; padding: 18px 18px 74px; background: transparent; }',
      '.st-modal-card { box-sizing: border-box; width: min(340px, 100%); max-height: min(78vh, 560px); padding: 4px; border: 0; border-radius: var(--dsw-radius-lg, 16px); --dsw-elevation-stroke-color: var(--dsw-alias-border-l1); background: var(--dsw-menu-surface-fill, rgba(48, 49, 54, 0.64)); -webkit-backdrop-filter: var(--dsw-menu-backdrop-filter, blur(40px) saturate(1.5)); backdrop-filter: var(--dsw-menu-backdrop-filter, blur(40px) saturate(1.5)); box-shadow: var(--dsw-elevation-prominent, 0 0 0 0.5px rgba(255, 255, 255, 0.16), 0 3px 8px rgba(0, 0, 0, 0.04), 0 0 20px rgba(0, 0, 0, 0.05)); color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; }',
      '.st-modal-card .st-modal-head { margin-bottom: 0; padding: 6px 8px 2px; }',
      '.st-modal-card h2 { font-size: 13px; line-height: 20px; font-weight: 600; }',
      '.st-modal-card .st-icon-btn { min-width: 24px; min-height: 24px; border: 0; border-radius: 8px; font-size: 16px; color: var(--dsw-alias-label-secondary); }',
      '.st-modal-card .st-icon-btn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.08)); }',
      '.st-card-body { padding: 2px 8px 4px; }',
      '.st-card-body p { margin: 0 0 4px; }',
      '.st-modal-card .st-muted { font-size: 13px; line-height: 20px; }',
      '.st-modal-card .st-warn, .st-modal-card .st-error { border: 0; border-radius: 0; padding: 0; margin: 4px 0; font-size: 13px; line-height: 20px; }',
      '.st-modal-card .st-modal-actions { flex-direction: column; align-items: stretch; gap: 0; margin-top: 4px; padding-top: 4px; border-top: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.12)); }',
      '.st-card-item { display: flex; align-items: center; width: 100%; min-height: var(--dsh-menu-row-height, 34px); padding: 6px 8px; border: 0; border-radius: var(--dsw-radius-md, 12px); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; text-align: left; cursor: pointer; }',
      '.st-card-item:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.08)); }',
      '.st-card-item:disabled { opacity: .4; cursor: not-allowed; }',
      '.st-card-item-danger { color: var(--dsw-alias-state-error-primary); }',
      '.st-code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; overflow-wrap: anywhere; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; padding: 4px 6px; }',
      '.st-toast { position: fixed; right: 20px; bottom: 20px; z-index: 1100; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; max-width: min(560px, calc(100vw - 32px)); padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-overlay); color: var(--dsw-alias-label-primary); box-shadow: 0 8px 24px color-mix(in srgb, var(--dsw-alias-label-primary) 16%, transparent); pointer-events: auto; }',
      '.st-trash-batch { border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 10px 12px; margin: 10px 0; background: var(--dsw-alias-bg-layer-2); }',
      '.st-trash-batch-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; }',
      '.st-batch-items { margin: 6px 0 0 18px; padding: 0; font-size: 13px; color: var(--dsw-alias-label-secondary); }',
      '.st-menu-item { display: flex; align-items: center; gap: 6px; width: 100%; min-height: var(--dsh-menu-row-height, 34px); padding: 6px 8px; border: 0; border-radius: var(--dsw-radius-md, 12px); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; text-align: left; cursor: pointer; }',
      '.st-menu-item:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.08)); }',
      '.st-menu-icon { width: 14px; height: 14px; flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; color: var(--dsw-alias-menu-icon, currentColor); }',
      '.st-menu-icon svg { width: 14px; height: 14px; }',
      '.st-list { margin: 6px 0 0 18px; padding: 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1.6; }',
      '.st-page { max-width: 564px; margin: 0 auto; padding: 8px 0 48px; font-size: 14px; line-height: 22px; }',
      '.st-page h1 { margin: 0 0 4px; font-size: 18px; line-height: 28px; font-weight: 500; }',
      '.st-intro { max-width: none; font-size: 13px; line-height: 20px; }',
      '.st-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0; margin: 20px 0 0; padding: 0 16px; border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 20%, transparent); border-radius: 20px; background: var(--dsw-alias-bg-layer-2, #2c2c2e); }',
      '.st-stat { border: 0; border-radius: 0; padding: 14px 0; background: transparent; }',
      '.st-stat + .st-stat { padding-left: 16px; border-left: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,0.12)); }',
      '.st-stat-label { font-size: 12px; }',
      '.st-stat-value { margin-top: 2px; font-size: 16px; font-weight: 500; }',
      '.st-group { border-top: 0; padding-top: 0; margin-top: 28px; }',
      '.st-group-head { margin-bottom: 10px; align-items: baseline; }',
      '.st-group-title { font-size: 13px; font-weight: 500; line-height: 22px; }',
      '.st-card { border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 20%, transparent); border-radius: 20px; background: var(--dsw-alias-bg-layer-2, #2c2c2e); padding: 0 16px; }',
      '.st-finding { padding: 14px 0; border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,0.12)); }',
      '.st-finding:last-child { border-bottom: 0; }',
      '.st-btn { min-height: 36px; padding: 0 14px; border: 0; border-radius: 12px; background: var(--dsw-alias-bg-layer-2, #353638); font-size: 14px; line-height: 22px; }',
      '.st-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.08)); }',
      '.st-btn-small { min-height: 30px; padding: 0 10px; font-size: 13px; }',
      '.st-actions { margin: 12px 0; }',
      '.st-advanced { margin-top: 28px; border-top: 0; padding-top: 0; }',
      '.st-advanced summary { font-size: 13px; font-weight: 500; line-height: 22px; }',
      '.st-disk-path { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }',
      '.st-disk .st-stats { margin-top: 12px; }',
      '.st-disk-summary { margin-top: 12px; }',
      '.st-disk .st-group { margin-top: 20px; }',
      '.st-drive-row { display: grid; grid-template-columns: 32px minmax(80px, 1fr) auto; gap: 10px; align-items: center; padding: 14px 0; border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,0.12)); font-size: 13px; }',
      '.st-drive-row:last-child { border-bottom: 0; }',
      '.st-drive-name { font-weight: 500; }',
      '.st-drive-bar { height: 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-1, #1c1c1e); overflow: hidden; }',
      '.st-drive-used { height: 100%; background: var(--dsw-alias-brand-primary); border-radius: 999px; }',
      '.st-warn-text { color: var(--dsw-alias-state-warn-primary); }',
      '.st-card .st-actions { margin: 8px 0 12px; }',
      '.st-btn-primary { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base); }',
      '.st-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-brand-primary); filter: brightness(.92); }',
      '.st-btn:disabled { opacity: 1; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-1); cursor: not-allowed; }',
      '.st-btn-primary:disabled { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }',
      '.st-disk-toolbar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin:12px 0; }',
      '.st-disk-toolbar .st-btn-small { min-height:32px; }',
      '.st-select { min-height:36px; padding:0 12px; border:0; border-radius:12px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); font:inherit; }',
      '.st-report-row { padding:12px 0; border-bottom:1px solid var(--dsw-alias-border-l1); }',
      '.st-report-row:last-child { border-bottom:0; }',
      '.st-report-row .st-btn-small { margin-top:8px; }',
      '.st-report-path { font-size:12px; line-height:18px; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }',
      '.st-report-note { font-size:13px; line-height:1.6; color:var(--dsw-alias-label-secondary); margin:8px 0; }',
      '.st-large-folder + .st-large-folder { margin-top:14px; }',
      '.st-large-folder-title { font-size:13px; color:var(--dsw-alias-label-secondary); margin:8px 0 6px; overflow-wrap:anywhere; }',
      '.st-disk-group-hint { margin:0 0 8px; }',
      '.st-disk-report { margin-top:16px; }',
      '.st-disk-last { padding:12px 0; }',
      '.st-disk-last p { margin:4px 0; }',
      '@media (max-width: 560px) { .st-page { padding: 16px 12px 32px; } .st-page h1 { font-size: 21px; } .st-stats { grid-template-columns: 1fr; } .st-actions .st-btn-primary { width: 100%; } .st-modal { padding: 14px; } .st-modal-actions .st-btn { flex: 1 1 100%; } .st-toast { left: 12px; right: 12px; bottom: 12px; max-width: none; } }',
      '@media (prefers-reduced-motion: reduce) { .st-progress-bar { transition: none; } }',
      '\'.st-tabs { display:flex; gap:4px; margin:20px 0 0; padding:3px; border-radius:14px; background:var(--dsw-alias-bg-layer-1); }\'',
      '\'.st-tab { flex:1; min-height:34px; border:0; border-radius:10px; background:transparent; color:var(--dsw-alias-label-secondary); font:inherit; font-size:13px; cursor:pointer; }\'',
      '\'.st-tab:hover { background:var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.08)); }\'',
      '\'.st-tab[aria-selected="true"] { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); font-weight:500; }\'',
      '\'.st-tab:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }\'',
      '\'.st-page :focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }\'',
      '\'.st-tabpanel { margin-top:4px; }\'',
      '\'.st-page-head { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:baseline; gap:8px; }\'',
      '\'.st-page-head .st-muted { font-size:12px; }\'',
      '\'.st-settings-block { margin-top:4px; }\'',
      '\'.st-settings-sub { font-size:13px; font-weight:500; margin:16px 0 4px; }\'',
    ].join('\n');

    function formatBytes(n) { if (!Number.isFinite(n) || n < 0) return '0 B'; if (n >= 1073741824) return (n / 1073741824).toFixed(2) + ' GB'; if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB'; if (n >= 1024) return (n / 1024).toFixed(1) + ' KB'; return Math.round(n) + ' B'; }
    function riskKey(risk) { return risk === 'safe' ? 'riskSafe' : risk === 'confirm' ? 'riskConfirm' : 'riskProtected'; }
    function reasonKey(reason) { return ({ manual: 'reasonManual', 'delete-session': 'reasonDeleteSession', 'delete-purge': 'reasonDeletePurge', 'external-removed': 'reasonExternal', 'auto-orphans': 'reasonAutoOrphans', 'disk-cleanup': 'reasonDiskCleanup', damaged: 'reasonDamaged' })[reason] || null; }

    function Styles() { return h('style', null, CSS); }

    function Modal({ title, onClose, children, t, variant }) {
      const ref = React.useRef(null); const closeRef = React.useRef(onClose); closeRef.current = onClose; const titleId = React.useId();
      React.useEffect(() => {
        const previous = typeof document !== 'undefined' ? document.activeElement : null;
        const node = ref.current; if (node) { const focusable = node.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'); if (focusable) focusable.focus(); }
        function onKey(event) {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); closeRef.current?.(); return; }
          if (event.key !== 'Tab' || !ref.current) return;
          const items = [...ref.current.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetParent !== null);
          if (items.length === 0) return; const first = items[0]; const last = items[items.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); first.focus(); }
        }
        document.addEventListener('keydown', onKey, true);
        return () => { document.removeEventListener('keydown', onKey, true); try { previous?.focus?.(); } catch {} };
      }, []);
      return h('div', { className: 'st-backdrop' + (variant ? ' st-backdrop-' + variant : ''), onMouseDown: (event) => { if (event.target === event.currentTarget) closeRef.current?.(); } },
        h('div', { ref, className: 'st-modal' + (variant ? ' st-modal-' + variant : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, ...(variant === 'card' ? { 'data-menu-material': 'translucent' } : {}) },
          h('div', { className: 'st-modal-head' }, h('h2', { id: titleId }, title), onClose ? h('button', { type: 'button', className: 'st-icon-btn', 'aria-label': t ? t('dismiss') : '关闭', onClick: onClose }, '×') : null),
          children));
    }

    function createTidyStore() {
      let snapshot = { server: null, loading: true, fetchError: null, selected: [], diskSelected: [], busyAction: null, actionError: null, notice: null, toast: null, confirmClean: false, trashOpen: false, deleteDialog: null, panelMounted: false };
      const listeners = new Set();
      function set(patch) { snapshot = { ...snapshot, ...(typeof patch === 'function' ? patch(snapshot) : patch) }; for (const listener of [...listeners]) listener(); }
      function subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); }
      function getSnapshot() { return snapshot; }
      async function request(action, extra) {
        const response = await fetch(ROUTE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...(extra || {}) }) });
        let payload; try { payload = await response.json(); } catch { throw new Error('本地接口返回异常'); }
        if (!payload || payload.ok !== true) { const error = new Error(payload?.error?.message || '操作失败'); error.code = payload?.error?.code; error.details = payload?.error; throw error; }
        return payload;
      }
      function acceptServer(payload) {
        const next = payload?.state; if (!next) return;
        const prev = snapshot.server; const prevRun = prev?.scan?.runId || null; const nextRun = next.scan?.runId || null;
        let selected = snapshot.selected;
        if (next.scan && (!prev?.scan || nextRun !== prevRun || next.scan.at !== prev.scan.at)) selected = next.scan.findings.filter((f) => f.risk === 'safe').map((f) => f.id);
        else if (!next.scan) selected = [];
        else { const ids = new Set(next.scan.findings.map((f) => f.id)); selected = selected.filter((id) => ids.has(id)); }
        let diskSelected = snapshot.diskSelected || [];
        const prevDiskAt = prev?.diskScan?.at || null; const nextDiskAt = next.diskScan?.at || null;
        if (next.diskScan && nextDiskAt !== prevDiskAt) diskSelected = next.diskScan.candidates.filter((c) => c.risk === 'safe').map((c) => c.id);
        else if (!next.diskScan) diskSelected = [];
        else { const ids = new Set(next.diskScan.candidates.map((c) => c.id)); diskSelected = diskSelected.filter((id) => ids.has(id)); }
        set({ server: next, loading: false, fetchError: null, selected, diskSelected });
      }
      async function refresh() { try { acceptServer(await request('state')); } catch (error) { set({ loading: false, fetchError: String(error.message || error) }); } }
      function start() { void refresh(); const timer = setInterval(() => { if (typeof document !== 'undefined' && document.hidden) return; void refresh(); }, 2000); return () => clearInterval(timer); }
      function toggle(id) { set((s) => ({ selected: s.selected.includes(id) ? s.selected.filter((x) => x !== id) : [...s.selected, id] })); }
      function setSelected(ids) { set({ selected: Array.isArray(ids) ? ids : [] }); }
      function toggleDisk(id) { set((s) => ({ diskSelected: s.diskSelected.includes(id) ? s.diskSelected.filter((x) => x !== id) : [...s.diskSelected, id] })); }
      function setDiskSelected(ids) { set({ diskSelected: Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [] }); }
      async function diskReveal(path) { set({ actionError: null }); try { await request('diskReveal', { path }); return true; } catch (error) { set({ actionError: String(error.message || error) }); return false; } }
      async function diskScan() { set({ busyAction: 'diskScan', actionError: null, notice: null }); try { acceptServer(await request('diskScan')); set({ busyAction: null }); } catch (error) { set({ busyAction: null, actionError: String(error.message || error) }); } }
      async function diskClean(ids) { set({ busyAction: 'diskClean', actionError: null, notice: null }); try { const payload = await request('diskClean', { ids, confirm: true }); acceptServer(payload); const r = payload.result || {}; if (r.movedCount > 0) { set({ busyAction: null, toast: { batchId: r.batchId, movedCount: r.movedCount, bytes: r.bytes } }); return true; } set({ busyAction: null, notice: '没有可清理的磁盘缓存。' }); return false; } catch (error) { set({ busyAction: null, actionError: String(error.message || error) }); return false; } }
      async function scan() { set({ actionError: null, notice: null }); try { acceptServer(await request('scan')); } catch (error) { set({ actionError: String(error.message || error) }); } }
      async function cancelScan() { try { acceptServer(await request('cancel')); } catch {} }
      async function clean(ids) { set({ busyAction: 'clean', actionError: null, notice: null }); try { const payload = await request('clean', { ids }); acceptServer(payload); const r = payload.result || {}; if (r.movedCount > 0) { set({ busyAction: null, confirmClean: false, toast: { batchId: r.batchId, movedCount: r.movedCount, bytes: r.bytes } }); return true; } set({ busyAction: null, confirmClean: false, notice: '没有可清理的项目，请重新体检。' }); return false; } catch (error) { set({ busyAction: null, actionError: String(error.message || error) }); return false; } }
      async function restoreBatch(batchId) { set({ busyAction: 'restore', actionError: null, notice: null }); try { const payload = await request('restore', { batchId }); acceptServer(payload); set((s) => ({ busyAction: null, toast: s.toast && s.toast.batchId === batchId ? null : s.toast, notice: '已恢复到原位置。' })); return true; } catch (error) { set({ busyAction: null, actionError: String(error.message || error) }); return false; } }
      async function purgeBatch(batchId) { set({ busyAction: 'purge', actionError: null, notice: null }); try { const payload = await request('purge', { batchId, confirm: true }); acceptServer(payload); set({ busyAction: null, notice: '已彻底删除该批次。' }); return true; } catch (error) { set({ busyAction: null, actionError: String(error.message || error) }); return false; } }
      async function saveSettings(settings) { set({ busyAction: 'settings', actionError: null, notice: null }); try { const payload = await request('saveSettings', { patch: settings }); acceptServer(payload); set({ busyAction: null, notice: '设置已保存。重新体检后生效。' }); return true; } catch (error) { set({ busyAction: null, actionError: String(error.message || error) }); return false; } }
      function openTrash() { set({ trashOpen: true, actionError: null }); } function closeTrash() { set({ trashOpen: false, actionError: null }); }
      function openConfirmClean() { set({ confirmClean: true, actionError: null }); } function closeConfirmClean() { set({ confirmClean: false, actionError: null }); }
      function openDeleteDialog(sessionId, displayTitle) { set({ deleteDialog: { sessionId, displayTitle: displayTitle || '', loading: true, info: null, error: null }, actionError: null }); void (async () => { try { const payload = await request('sessionInfo', { sessionId }); if (snapshot.deleteDialog && snapshot.deleteDialog.sessionId === sessionId) set({ deleteDialog: { ...snapshot.deleteDialog, loading: false, info: payload.info } }); } catch (error) { if (snapshot.deleteDialog && snapshot.deleteDialog.sessionId === sessionId) set({ deleteDialog: { ...snapshot.deleteDialog, loading: false, error: String(error.message || error) } }); } })(); }
      function closeDeleteDialog() { set({ deleteDialog: null, actionError: null }); }
      async function deleteSession(mode, confirm) { const dialog = snapshot.deleteDialog; if (!dialog) return false; set({ busyAction: 'delete', actionError: null, notice: null }); try { const payload = await request('sessionDelete', { sessionId: dialog.sessionId, mode, confirm: confirm === true }); acceptServer(payload); const r = payload.result || {}; if (mode === 'trash') { if (r.batchId && r.movedCount > 0) set({ busyAction: null, deleteDialog: null, toast: { batchId: r.batchId, movedCount: r.movedCount, bytes: r.bytes } }); else set({ busyAction: null, deleteDialog: null, notice: '会话已移入回收站。' }); } else set({ busyAction: null, deleteDialog: null, notice: '会话已彻底删除。' }); return true; } catch (error) { set({ busyAction: null, actionError: String(error.message || error) }); return false; } }
      function clearToast() { set({ toast: null }); }
      function setPanelMounted(value) { set({ panelMounted: Boolean(value) }); }
      return { getSnapshot, subscribe, start, refresh, toggle, setSelected, toggleDisk, setDiskSelected, diskReveal, diskScan, diskClean, scan, cancelScan, clean, restoreBatch, purgeBatch, saveSettings, openTrash, closeTrash, openConfirmClean, closeConfirmClean, openDeleteDialog, closeDeleteDialog, deleteSession, clearToast, setPanelMounted };
    }

    function useTidy(store) { return React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot); }
    function tr(t, key, fallback) { try { const v = typeof t === 'function' ? t(key) : undefined; if (typeof v === 'string' && v.length > 0) return v; } catch {} return zh[key] || fallback || key; }

    function SettingsForm({ server, store, t }) {
      const snap = useTidy(store); const T = (k) => tr(t, k);
      const json = JSON.stringify(server?.settings || {});
      const [draft, setDraft] = React.useState(() => server?.settings || {});
      React.useEffect(() => { try { setDraft(JSON.parse(json)); } catch {} }, [json]);
      if (!draft || !draft.adapters) return null;
      const busy = snap.busyAction === 'settings'; const dirty = JSON.stringify(draft) !== json;
      const check = (key, label) => h('label', { key, className: 'st-field' }, h('input', { type: 'checkbox', 'aria-label': T(label), checked: Boolean(draft[key]), onChange: (e) => setDraft({ ...draft, [key]: e.target.checked }) }), h('span', null, T(label)));
      const adapter = (key) => {
        const label = 'adapter' + key.charAt(0).toUpperCase() + key.slice(1);
        return h('label', { key, className: 'st-field' }, h('input', { type: 'checkbox', 'aria-label': T(label), checked: Boolean(draft.adapters[key]), onChange: (e) => setDraft({ ...draft, adapters: { ...draft.adapters, [key]: e.target.checked } }) }), h('span', null, T(label)));
      };
      const number = (key, label, attrs) => h('label', { className: 'st-field' }, h('span', null, T(label)), h('input', { className: 'st-number', 'aria-label': T(label), type: 'number', value: draft[key], onChange: (e) => setDraft({ ...draft, [key]: Number(e.target.value) || 1 }), ...attrs }));
      return h('div', { className: 'st-settings-block' },
        h('p', { className: 'st-muted' }, T('advancedHint')),
        h('h2', { className: 'st-settings-sub' }, T('settingsGroupGeneral')),
        h('div', { className: 'st-card' },
          check('autoCleanAfterPurge', 'settingAutoCleanAfterPurge'),
          check('autoCleanOrphans', 'settingAutoCleanOrphans'),
          check('autoPurgeExpiredTrash', 'settingAutoPurge'),
          number('trashRetentionDays', 'settingRetention', { min: 1, max: 3650 }),
          number('bootDelayMs', 'settingBootDelay', { min: 5000, max: 8000, step: 500 })),
        h('h2', { className: 'st-settings-sub' }, T('adaptersTitle')),
        h('div', { className: 'st-card' }, adapter('billionContext'), adapter('costMeter'), adapter('dshContext'), adapter('archiveProjcache')),
        h('div', { className: 'st-actions' }, h('button', { type: 'button', className: 'st-btn st-btn-primary', disabled: busy, onClick: () => store.saveSettings(draft) }, busy ? '…' : T('saveSettings')), h('span', { className: 'st-muted', role: 'status' }, dirty ? T('settingsDirty') : T('settingsInSync'))));
    }

    function FindingRow({ finding: f, checked, disabled, onToggle, t }) {
      const T = (k) => tr(t, k);
      return h('label', { className: 'st-finding', 'data-risk': f.risk },
        h('input', { type: 'checkbox', className: 'st-check', checked: Boolean(checked), disabled: disabled || f.risk === 'protected', 'aria-label': f.title, onChange: onToggle }),
        h('div', null,
          h('div', { className: 'st-finding-top' }, h('span', { className: 'st-finding-title' }, f.title), h('span', { className: 'st-risk', 'data-risk': f.risk }, T(riskKey(f.risk)))),
          h('div', { className: 'st-meta' }, h('span', null, T('source') + ' · ' + f.source), h('span', null, T('size') + ' · ' + formatBytes(f.bytes))),
          h('p', { className: 'st-why' }, f.why)));
    }

    function PanelPage({ t, store }) {
      const snap = useTidy(store); const T = (k) => tr(t, k); const server = snap.server; const scan = server?.scan;
      React.useEffect(() => { store.setPanelMounted(true); return () => store.setPanelMounted(false); }, [store]);
      const [view, setView] = React.useState('clean');
      const scanning = server?.scanState?.status === 'scanning'; const busy = Boolean(snap.busyAction) || scanning;
      if (!server && snap.loading) return h('section', { className: 'st-page' }, h(Styles), h('h1', null, T('title')), h('p', { className: 'st-muted', role: 'status' }, T('loading')));
      if (!server && snap.fetchError) return h('section', { className: 'st-page' }, h(Styles), h('h1', null, T('title')), h('div', { className: 'st-error', role: 'alert' }, T('fetchError') + ' ' + snap.fetchError), h('button', { type: 'button', className: 'st-btn', onClick: () => store.refresh() }, T('retry')));
      if (!server) return h('section', { className: 'st-page' }, h(Styles), h('h1', null, T('title')));
      const selectedSet = new Set(snap.selected);
      const selectedFindings = scan ? scan.findings.filter((f) => selectedSet.has(f.id) && f.risk !== 'protected') : [];
      const selectedBytes = selectedFindings.reduce((n, f) => n + (f.bytes || 0), 0);
      const groups = [['residual', 'groupResidual'], ['orphanAttachments', 'groupOrphanAttachments'], ['orphanSessions', 'groupOrphanSessions']];
      const trash = server.trash || { batches: [], totalBytes: 0, totalItems: 0 };
      const stat = (label, value) => h('div', { className: 'st-stat' }, h('div', { className: 'st-stat-label' }, label), h('div', { className: 'st-stat-value' }, value));
      const actions = scanning
        ? [h('div', { key: 'progress', style: { flex: '1 1 100%' } }, h('div', { className: 'st-progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': server.scanState.percent || 0 }, h('div', { className: 'st-progress-bar', style: { width: (server.scanState.percent || 0) + '%' } })), h('p', { className: 'st-muted', role: 'status' }, T('scanning') + ' ' + (server.scanState.percent || 0) + '%' + (server.scanState.message ? ' · ' + server.scanState.message : ''))), h('button', { key: 'cancel', type: 'button', className: 'st-btn', onClick: () => store.cancelScan() }, T('cancelScan'))]
        : !scan ? [h('button', { key: 'scan', type: 'button', className: 'st-btn st-btn-primary', disabled: busy, onClick: () => store.scan() }, T('startScan'))]
        : [h('button', { key: 'clean', type: 'button', className: 'st-btn st-btn-primary', disabled: busy || selectedFindings.length === 0, onClick: () => store.openConfirmClean() }, T('cleanSelected') + '（' + selectedFindings.length + ' 项 · ' + formatBytes(selectedBytes) + '）'), h('button', { key: 'rescan', type: 'button', className: 'st-btn', disabled: busy, onClick: () => store.scan() }, T('rescan'))];
      const result = scan ? h(React.Fragment, null,
        scan.findings.length === 0 ? h('div', { className: 'st-group' }, h('div', { className: 'st-card' }, h('p', { style: { fontWeight: 600, paddingTop: '14px' } }, T('emptyTitle')), h('p', { className: 'st-muted', style: { paddingBottom: '14px' } }, T('emptyHint')))) : null,
        scan.warnings && scan.warnings.length > 0 ? h('div', { className: 'st-warn', role: 'status' }, h('strong', null, T('warnings')), h('ul', { className: 'st-list' }, scan.warnings.map((w, i) => h('li', { key: i }, w)))) : null,
        groups.map(([group, label]) => {
          const list = scan.findings.filter((f) => f.group === group); const bytes = list.reduce((n, f) => n + (f.bytes || 0), 0);
          return h('div', { key: group, className: 'st-group' }, h('div', { className: 'st-group-head' }, h('span', { className: 'st-group-title' }, T(label)), h('span', { className: 'st-muted' }, list.length + ' 项 · ' + formatBytes(bytes))),
            h('div', { className: 'st-card' }, list.length === 0 ? h('p', { className: 'st-muted', style: { padding: '14px 0' } }, T('noFindings')) : list.map((f) => h(FindingRow, { key: f.id, finding: f, checked: selectedSet.has(f.id), disabled: busy, onToggle: () => store.toggle(f.id), t }))));
        }),
        scan.notes && scan.notes.length > 0 ? h('details', { className: 'st-advanced' }, h('summary', null, T('notes')), h('ul', { className: 'st-list' }, scan.notes.map((n, i) => h('li', { key: i }, n)))) : null
      ) : null;
      const cleanPanel = h(React.Fragment, null,
        h('div', { className: 'st-stats' }, stat(T('statReclaimable'), scan ? formatBytes(scan.summary.availableBytes) : '—'), stat(T('statCount'), scan ? String(scan.summary.availableCount) : '—'), stat(T('statTrash'), formatBytes(trash.totalBytes))),
        h('div', { className: 'st-actions' }, actions, h('span', { className: 'st-muted' }, scan ? T('selectedHint') : '')),
        scan ? h('p', { className: 'st-muted' }, '上次体检：' + new Date(scan.at).toLocaleString('zh-CN')) : null,
        result);
      const trashPanel = h('div', { className: 'st-group' },
        h('div', { className: 'st-group-head' }, h('span', { className: 'st-group-title' }, T('groupTrash')), h('span', { className: 'st-muted' }, trash.batches.length + ' 个批次 · ' + formatBytes(trash.totalBytes))),
        h('div', { className: 'st-card' },
          trash.batches.length === 0 ? h('p', { className: 'st-muted', style: { padding: '14px 0' } }, T('trashEmpty')) : h('p', { className: 'st-muted', style: { padding: '14px 0' } }, T('trashHint')),
          trash.batches.length > 0 ? h('div', { className: 'st-actions' }, h('button', { type: 'button', className: 'st-btn', onClick: () => store.openTrash() }, T('openTrash'))) : null));
      const tabDefs = [['clean', 'tabClean'], ['disk', 'tabDisk'], ['trash', 'tabTrash'], ['settings', 'tabSettings']];
      const moveTab = (delta) => { const i = tabDefs.findIndex(([id]) => id === view); const next = tabDefs[(i + delta + tabDefs.length) % tabDefs.length][0]; setView(next); try { document.getElementById('st-tab-' + next)?.focus(); } catch {} };
      const tabList = h('div', { className: 'st-tabs', role: 'tablist', 'aria-label': T('tabLabel') },
        tabDefs.map(([id, key]) => h('button', { key: id, type: 'button', role: 'tab', id: 'st-tab-' + id, 'aria-selected': view === id, 'aria-controls': 'st-panel-' + id, tabIndex: view === id ? 0 : -1, className: 'st-tab', onClick: () => setView(id), onKeyDown: (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); moveTab(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); moveTab(-1); } } }, T(key))));
      const panelWrap = (id, content) => h('div', { role: 'tabpanel', id: 'st-panel-' + id, 'aria-labelledby': 'st-tab-' + id, hidden: view !== id, className: 'st-tabpanel' }, content);
      return h('section', { className: 'st-page' },
        h(Styles),
        h('h1', null, T('title')), h('p', { className: 'st-intro' }, T('intro')),
        snap.fetchError ? h('div', { className: 'st-warn', role: 'status' }, T('fetchError') + ' ' + snap.fetchError + ' ', h('button', { type: 'button', className: 'st-btn st-btn-small', onClick: () => store.refresh() }, T('retry'))) : null,
        snap.notice ? h('div', { className: 'st-warn', role: 'status' }, snap.notice) : null,
        snap.actionError ? h('div', { className: 'st-error', role: 'alert' }, snap.actionError) : null,
        server.scanError ? h('div', { className: 'st-error', role: 'alert' }, T('scanError') + ' ' + server.scanError + ' ', h('button', { type: 'button', className: 'st-btn st-btn-small', onClick: () => store.scan() }, T('retry'))) : null,
        server.externalDeleteActive ? h('p', { className: 'st-warn' }, T('externalDeleteNote')) : null,
        tabList,
        panelWrap('clean', cleanPanel),
        panelWrap('disk', h(DiskPanel, { server, store, t, snapshot: snap })),
        panelWrap('trash', trashPanel),
        panelWrap('settings', h(SettingsForm, { server, store, t })),
        h(OverlayContent, { store, t, snapshot: snap }));
    }

    function DiskRow({ item: c, checked, disabled, onToggle, t }) {
      const T = (k) => tr(t, k);
      return h('label', { className: 'st-finding', 'data-risk': c.risk },
        h('input', { type: 'checkbox', className: 'st-check', checked: Boolean(checked), disabled, 'aria-label': c.title, onChange: onToggle }),
        h('div', null,
          h('div', { className: 'st-finding-top' }, h('span', { className: 'st-finding-title' }, c.title), h('span', { className: 'st-risk', 'data-risk': c.risk }, T(riskKey(c.risk)))),
          h('div', { className: 'st-meta' }, h('span', null, formatBytes(c.bytes)), h('span', null, c.files + ' 个文件'), c.source ? h('span', null, c.source) : null),
          h('div', { className: 'st-disk-path' }, c.path),
          h('p', { className: 'st-why' }, c.why)));
    }

    function DiskPanel({ server, store, t, snapshot }) {
      const T = (k) => tr(t, k);
      const scan = server.diskScan; const busy = snapshot.busyAction === 'diskScan' || snapshot.busyAction === 'diskClean' || Boolean(server.diskBusy);
      const selected = new Set(snapshot.diskSelected || []);
      const candidates = scan?.candidates || [];
      const selectedItems = candidates.filter((c) => selected.has(c.id));
      const selectedBytes = selectedItems.reduce((n, c) => n + (c.bytes || 0), 0);
      const [confirming, setConfirming] = React.useState(false);
      const [filter, setFilter] = React.useState('all');
      const [showAll, setShowAll] = React.useState(false);
      const categories = [['temp', 'diskCatTemp'], ['devCache', 'diskCatDevCache'], ['browserCache', 'diskCatBrowserCache'], ['crash', 'diskCatCrash'], ['duplicate', 'diskCatDuplicate'], ['leftover', 'diskCatLeftover']];
      const presentCats = categories.filter(([cat]) => candidates.some((c) => c.category === cat));
      const safeIds = candidates.filter((c) => c.risk === 'safe').map((c) => c.id);
      const scanButton = h('button', { type: 'button', className: 'st-btn st-btn-primary', disabled: busy, onClick: () => store.diskScan() }, busy ? '…' : (scan ? T('diskRescan') : T('diskScanStart')));
      const filterBar = scan ? h('div', { className: 'st-disk-toolbar' },
        h('button', { type: 'button', className: 'st-btn st-btn-small', disabled: busy || safeIds.length === 0, onClick: () => store.setDiskSelected(safeIds) }, T('diskSelectSafe')),
        h('button', { type: 'button', className: 'st-btn st-btn-small', disabled: busy || selectedItems.length === 0, onClick: () => store.setDiskSelected([]) }, T('diskClearSelect')),
        h('select', { className: 'st-select', 'aria-label': T('diskFilterLabel'), value: filter, onChange: (e) => setFilter(e.target.value) },
          h('option', { value: 'all' }, T('diskFilterAll') + ' · ' + candidates.length),
          presentCats.map(([cat, labelKey]) => h('option', { key: cat, value: cat }, T(labelKey) + ' · ' + candidates.filter((c) => c.category === cat).length))),
        h('span', { className: 'st-muted' }, T('diskSelectHint'))) : null;
      const groupList = scan ? categories.map(([cat, labelKey]) => {
        const all = candidates.filter((c) => c.category === cat); if (all.length === 0) return null; if (filter !== 'all' && filter !== cat) return null;
        const list = showAll ? all : all.slice(0, 12);
        const bytes = all.reduce((n, c) => n + (c.bytes || 0), 0);
        return h('div', { key: cat, className: 'st-group' },
          h('div', { className: 'st-group-head' }, h('span', { className: 'st-group-title' }, T(labelKey)), h('span', { className: 'st-muted' }, all.length + ' 项 · ' + formatBytes(bytes))),
          cat === 'duplicate' ? h('p', { className: 'st-muted st-disk-group-hint' }, T('diskDuplicatesHint')) : null,
          cat === 'leftover' ? h('p', { className: 'st-muted st-disk-group-hint' }, T('diskLeftoversHint') + '（' + (scan.installedAppCount || 0) + ' 个已安装程序）') : null,
          h('div', { className: 'st-card' }, list.map((c) => h(DiskRow, { key: c.id, item: c, checked: selected.has(c.id), disabled: busy, onToggle: () => store.toggleDisk(c.id), t }))),
          all.length > list.length ? h('div', { className: 'st-actions' }, h('button', { type: 'button', className: 'st-btn st-btn-small', onClick: () => setShowAll(true) }, T('diskShowAll') + '（' + all.length + ' 项）'), h('span', { className: 'st-muted' }, T('diskShowing') + ' ' + list.length + ' 项')) : null);
      }) : null;
      const last = server.diskLastCleanup;
      const lastReport = last ? h('div', { className: 'st-disk-last' },
        h('div', { className: 'st-group-head' }, h('span', { className: 'st-group-title' }, T('diskLastReport')), h('span', { className: 'st-muted' }, new Date(last.at).toLocaleString())),
        h('div', { className: 'st-card' },
          h('p', null, T('diskLastMoved') + ' ' + last.movedCount + ' 项 · ' + formatBytes(last.bytes || 0) + (last.skipped ? ' · ' + T('diskLastSkipped') + ' ' + last.skipped : '')),
          last.movedItems && last.movedItems.length > 0 ? h('ul', { className: 'st-list' }, last.movedItems.slice(0, 8).map((i) => h('li', { key: i.id }, i.title + ' · ' + formatBytes(i.bytes)))) : null,
          last.failures && last.failures.length > 0 ? h('ul', { className: 'st-list' }, last.failures.slice(0, 8).map((f, i) => h('li', { key: i }, (f.title || f.id) + ' · ' + f.error))) : null,
          h('p', { className: 'st-muted' }, T('diskLastReportHint')))) : null;
      const appUsage = scan?.appUsage || [];
      const usageBlock = appUsage.length > 0 ? h('div', { className: 'st-group' },
        h('div', { className: 'st-group-head' }, h('span', { className: 'st-group-title' }, T('diskAppUsage')), h('span', { className: 'st-muted' }, appUsage.length + ' 项 · ' + formatBytes(appUsage.reduce((n, a) => n + a.bytes, 0)))),
        h('p', { className: 'st-muted' }, T('diskAppUsageHint')),
        h('div', { className: 'st-card' }, appUsage.map((a) => h('div', { key: a.id, className: 'st-report-row' },
          h('div', { className: 'st-finding-top' }, h('span', { className: 'st-finding-title' }, a.app + ' · ' + a.what), h('span', { className: 'st-risk', 'data-risk': 'protected' }, T('diskAppReadOnly'))),
          h('div', { className: 'st-meta' }, h('span', null, formatBytes(a.bytes)), h('span', null, a.files + ' 个文件')),
          h('div', { className: 'st-report-path' }, a.path),
          h('p', { className: 'st-why' }, a.label),
          h('button', { type: 'button', className: 'st-btn st-btn-small', onClick: () => store.diskReveal(a.path) }, T('diskReveal')))))) : null;
      const sys = scan?.systemReport || [];
      const sysBlock = sys.length > 0 ? h('details', { className: 'st-advanced', open: true },
        h('summary', null, T('diskSystem') + ' · ' + sys.length + ' 项'),
        h('p', { className: 'st-muted' }, T('diskSystemHint')),
        h('div', { className: 'st-card' }, sys.map((s) => h('div', { key: s.id, className: 'st-report-row' },
          h('div', { className: 'st-finding-top' }, h('span', { className: 'st-finding-title' }, s.label), h('span', { className: 'st-muted' }, s.bytes != null ? formatBytes(s.bytes) + (s.partial ? ' · 部分' : '') : (s.available === false ? T('diskSystemUnavailable') : T('diskSystemNoBytes')))),
          h('p', { className: 'st-muted' }, s.detail))))) : null;
      const env = scan?.envReport || { deadPathEntries: [], deadVars: [] };
      const envDead = [...(env.deadPathEntries || []), ...(env.deadVars || [])];
      const envBlock = scan ? h('details', { className: 'st-advanced', open: true },
        h('summary', null, T('diskEnv') + ' · ' + envDead.length + ' 项'),
        h('p', { className: 'st-muted' }, T('diskEnvHint')),
        envDead.length === 0 ? h('p', { className: 'st-muted' }, T('diskEnvNone')) : h('div', { className: 'st-card' }, envDead.map((d, i) => h('div', { key: i, className: 'st-report-row' },
          h('div', { className: 'st-finding-top' }, h('span', { className: 'st-finding-title' }, d.kind + ' · ' + d.name), h('span', { className: 'st-muted' }, d.reason)),
          h('div', { className: 'st-report-path' }, d.value))))) : null;
      const mig = scan?.migrationPlan || [];
      const migBlock = scan ? h('details', { className: 'st-advanced', open: true },
        h('summary', null, T('diskMigration') + ' · ' + mig.length + ' 项'),
        h('p', { className: 'st-muted' }, T('diskMigrationHint')),
        mig.length === 0 ? h('p', { className: 'st-muted' }, T('diskMigrationNoTarget')) : h('div', { className: 'st-card' }, mig.map((m) => h('div', { key: m.id, className: 'st-report-row' },
          h('div', { className: 'st-finding-top' }, h('span', { className: 'st-finding-title' }, m.label), h('span', { className: 'st-muted' }, formatBytes(m.bytes))),
          m.targetPath ? h('div', null,
            h('div', { className: 'st-report-path' }, T('diskMigrationSource') + '：' + m.source),
            h('div', { className: 'st-report-path' }, T('diskMigrationTarget') + '：' + m.targetPath),
            h('p', { className: m.enough ? 'st-muted' : 'st-warn-text' }, m.targetDrive + ' · ' + (m.enough ? T('diskMigrationEnough') : T('diskMigrationNotEnough')))) : h('p', { className: 'st-muted' }, T('diskMigrationNoTarget')))))) : null;
      const large = scan?.largeFiles || [];
      const sep = String.fromCharCode(92); const byDir = {};
      for (const f of large) { const dir = f.path.split(sep).slice(0, -1).join(sep) || sep; if (!byDir[dir]) byDir[dir] = []; byDir[dir].push(f); }
      const largeBlock = scan ? h('details', { className: 'st-advanced' },
        h('summary', null, T('diskLarge') + ' · ' + large.length + ' 项 · ' + formatBytes(scan.summary.largeBytes)),
        h('p', { className: 'st-muted' }, T('diskLargeHint')),
        Object.keys(byDir).map((dir) => h('div', { key: dir, className: 'st-large-folder' },
          h('div', { className: 'st-large-folder-title' }, T('diskFolder') + ' · ' + dir),
          h('div', { className: 'st-card' }, byDir[dir].map((f) => h('div', { key: f.id, className: 'st-report-row' },
            h('div', { className: 'st-finding-top' }, h('span', { className: 'st-finding-title' }, f.title), h('span', { className: 'st-muted' }, formatBytes(f.bytes))),
            h('div', { className: 'st-meta' }, h('span', null, T('diskModified') + ' ' + new Date(f.mtimeMs).toLocaleString())),
            h('button', { type: 'button', className: 'st-btn st-btn-small', onClick: () => store.diskReveal(f.path) }, T('diskReveal')))))))) : null;
      return h('div', { className: 'st-group st-disk' },
        h('div', { className: 'st-group-head' }, h('span', { className: 'st-group-title' }, T('diskTitle'))),
        h('p', { className: 'st-muted' }, T('diskIntro')),
        h('div', { className: 'st-actions' }, scanButton),
        lastReport,
        scan ? h(React.Fragment, null,
          h('div', { className: 'st-stats st-disk-summary' },
            h('div', { className: 'st-stat' }, h('div', { className: 'st-stat-label' }, T('diskSummary')), h('div', { className: 'st-stat-value' }, formatBytes(scan.summary.totalBytes))),
            h('div', { className: 'st-stat' }, h('div', { className: 'st-stat-label' }, T('diskCount')), h('div', { className: 'st-stat-value' }, String(scan.summary.candidateCount))),
            h('div', { className: 'st-stat' }, h('div', { className: 'st-stat-label' }, T('diskLargeCount')), h('div', { className: 'st-stat-value' }, String(scan.summary.largeCount)))),
          h('div', { className: 'st-card' }, (scan.drives || []).length === 0 ? h('p', { className: 'st-muted', style: { padding: '14px 0' } }, T('diskNoDrives')) : (scan.drives || []).map((d) => h('div', { key: d.root, className: 'st-drive-row' },
            h('div', { className: 'st-drive-name' }, d.label),
            h('div', { className: 'st-drive-bar' }, h('div', { className: 'st-drive-used', style: { width: d.usedPercent + '%' } })),
            h('span', { className: d.low ? 'st-warn-text' : 'st-muted' }, T('diskFree') + ' ' + formatBytes(d.freeBytes) + ' / ' + formatBytes(d.totalBytes) + ' · ' + d.usedPercent + '%')))),
          scan.partial ? h('p', { className: 'st-warn' }, T('diskPartial')) : null,
          filterBar,
          groupList,
          h('div', { className: 'st-actions' }, h('button', { type: 'button', className: 'st-btn st-btn-primary', disabled: busy || selectedItems.length === 0, onClick: () => setConfirming(true) }, T('diskMoveBtn') + '（' + selectedItems.length + ' 项 · ' + formatBytes(selectedBytes) + '）'), h('span', { className: 'st-muted' }, T('diskHint'))),
          usageBlock, sysBlock, envBlock, migBlock, largeBlock,
          scan.warnings && scan.warnings.length > 0 ? h('details', { className: 'st-advanced' }, h('summary', null, T('warnings')), h('ul', { className: 'st-list' }, scan.warnings.map((w, i) => h('li', { key: i }, w)))) : null,
          h('details', { className: 'st-advanced' }, h('summary', null, T('notes')), h('ul', { className: 'st-list' }, (scan.notes || []).map((n, i) => h('li', { key: i }, n))))
        ) : null,
        confirming ? h(Modal, { title: T('diskConfirmTitle'), onClose: busy ? null : () => setConfirming(false), t },
          h('p', null, T('diskConfirmBody')),
          h('ul', { className: 'st-list' }, selectedItems.slice(0, 12).map((c) => h('li', { key: c.id }, c.title + ' · ' + formatBytes(c.bytes)))),
          selectedItems.length > 12 ? h('p', { className: 'st-muted' }, '…') : null,
          h('div', { className: 'st-modal-actions' }, h('button', { type: 'button', className: 'st-btn', disabled: busy, onClick: () => setConfirming(false) }, T('cancel')), h('button', { type: 'button', className: 'st-btn st-btn-primary', disabled: busy, onClick: async () => { const ok = await store.diskClean(selectedItems.map((c) => c.id)); if (ok) setConfirming(false); } }, busy ? '…' : T('diskConfirm')))) : null);
    }

    function SectionIcon({ size, t, store }) {
      const snap = useTidy(store); const count = snap.server?.scan?.summary?.availableCount ?? snap.server?.boot?.badge ?? 0;
      const label = count > 0 ? tr(t, 'nav') + '：' + count + ' 项可清理' : tr(t, 'nav');
      return h('span', { title: label, 'aria-label': label, style: { position: 'relative', display: 'inline-flex', width: size, height: size, alignItems: 'center', justifyContent: 'center' } },
        h('svg', { viewBox: '0 0 36 36', width: size, height: size, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' },
          h('path', { d: 'M10 13h16l-1.5 16h-13z' }), h('path', { d: 'M8 13h20' }), h('path', { d: 'M14 13V9h8v4' }), h('path', { d: 'M15 19l6 6M21 19l-6 6' })),
        count > 0 ? h('span', { style: { position: 'absolute', top: '-4px', right: '-6px', minWidth: '15px', height: '15px', padding: '0 3px', borderRadius: '999px', background: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-bg-base)', fontSize: '10px', lineHeight: '15px', textAlign: 'center', fontWeight: 700 } }, count > 99 ? '99+' : String(count)) : null);
    }

    function hasOtherDeleteEntry(ctx) {
      try {
        const entries = ctx.slots.entriesOfSlot('sidebar.workspaces.session.menu.item') || [];
        return entries.some((entry) => {
          const options = entry?.options || {};
          const id = String(options.id || entry?.id || '');
          if (!entry || id === 'session-tidy-delete') return false;
          let label = '';
          try { label = typeof options.label === 'function' ? String(options.label() || '') : String(options.label || entry?.label || ''); } catch {}
          return /(delete|remove|trash|purge|删除|移除|清理)/i.test([id, label, entry.registrant || '', entry.module || ''].join(' '));
        });
      } catch { return false; }
    }

    function SessionMenuDelete({ sessionId, displayTitle, useMenuOpenState, store, t, hasOtherDelete }) {
      const snap = useTidy(store); const T = (k) => tr(t, k);
      if (!snap.server || snap.server.externalDeleteActive) return null;
      if (typeof hasOtherDelete === 'function' && hasOtherDelete()) return null;
      const pair = typeof useMenuOpenState === 'function' ? useMenuOpenState() : [false, () => {}];
      return h('button', { type: 'button', role: 'menuitem', className: 'st-menu-item', onClick: () => { try { pair[1](false); } catch {} store.openDeleteDialog(sessionId, displayTitle); } },
        h('span', { className: 'st-menu-icon', 'aria-hidden': 'true' }, h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6' }))),
        h('span', null, T('deleteMenu')));
    }

    function Toast({ store, t, snapshot }) {
      const T = (k) => tr(t, k); const toast = snapshot.toast; const busy = Boolean(snapshot.busyAction);
      if (!toast) return null;
      return h('div', { className: 'st-toast', role: 'status', 'aria-live': 'polite' },
        h('span', null, T('toastMovedPrefix') + toast.movedCount + T('toastMovedMid') + formatBytes(toast.bytes)),
        h('button', { type: 'button', className: 'st-btn st-btn-small', disabled: busy, onClick: () => store.restoreBatch(toast.batchId) }, T('undo')),
        h('button', { type: 'button', className: 'st-btn st-btn-small', onClick: () => { store.clearToast(); store.openTrash(); } }, T('viewTrash')),
        h('button', { type: 'button', className: 'st-icon-btn', 'aria-label': T('dismiss'), onClick: () => store.clearToast() }, '×'));
    }

    function ConfirmCleanDialog({ store, t, snapshot }) {
      const T = (k) => tr(t, k); const scan = snapshot.server?.scan; const selected = new Set(snapshot.selected);
      const items = scan ? scan.findings.filter((f) => selected.has(f.id) && f.risk !== 'protected') : [];
      const bytes = items.reduce((n, f) => n + (f.bytes || 0), 0); const busy = snapshot.busyAction === 'clean';
      if (items.length === 0) return null;
      return h(Modal, { title: T('confirmTitle'), onClose: busy ? null : () => store.closeConfirmClean(), t },
        h('p', null, '将把 ' + items.length + ' 项（' + formatBytes(bytes) + '）移动到可恢复的回收站：'),
        h('p', null, h('code', { className: 'st-code' }, '$DSH_HOME/storages/session-tidy/trash/')),
        snapshot.actionError ? h('div', { className: 'st-error', role: 'alert' }, snapshot.actionError) : null,
        h('div', { className: 'st-modal-actions' }, h('button', { type: 'button', className: 'st-btn', disabled: busy, onClick: () => store.closeConfirmClean() }, T('cancel')), h('button', { type: 'button', className: 'st-btn st-btn-primary', disabled: busy, onClick: () => store.clean(snapshot.selected) }, busy ? '…' : T('confirmMove'))));
    }

    function TrashModal({ store, t, snapshot }) {
      const T = (k) => tr(t, k); const [purgeTarget, setPurgeTarget] = React.useState(null); const busy = Boolean(snapshot.busyAction);
      const batches = snapshot.server?.trash?.batches || [];
      if (purgeTarget) {
        return h(Modal, { title: T('purgeConfirmTitle'), onClose: busy ? null : () => setPurgeTarget(null), t },
          h('p', null, T('purgeConfirmBody')), h('p', { className: 'st-muted' }, purgeTarget),
          snapshot.actionError ? h('div', { className: 'st-error', role: 'alert' }, snapshot.actionError) : null,
          h('div', { className: 'st-modal-actions' }, h('button', { type: 'button', className: 'st-btn', disabled: busy, onClick: () => setPurgeTarget(null) }, T('back')), h('button', { type: 'button', className: 'st-btn st-btn-danger', disabled: busy, onClick: async () => { const ok = await store.purgeBatch(purgeTarget); if (ok) setPurgeTarget(null); } }, busy ? '…' : T('confirmPurge'))));
      }
      return h(Modal, { title: T('trashTitle'), onClose: () => store.closeTrash(), t },
        h('p', { className: 'st-muted' }, T('trashHint')),
        snapshot.actionError ? h('div', { className: 'st-error', role: 'alert' }, snapshot.actionError) : null,
        batches.length === 0 ? h('p', null, T('trashEmpty')) : batches.map((b) => h('div', { key: b.batchId, className: 'st-trash-batch' },
          h('div', { className: 'st-trash-batch-head' }, h('strong', null, (reasonKey(b.reason) ? T(reasonKey(b.reason)) : b.reason) + ' · ' + new Date(b.createdAt).toLocaleString('zh-CN')), h('span', { className: 'st-muted' }, b.itemCount + ' 项 · ' + formatBytes(b.bytes))),
          h('p', { className: 'st-muted' }, '批次 ' + b.batchId + (b.status !== 'complete' ? ' · ' + b.status : '')), b.status === 'damaged' ? h('p', { className: 'st-warn' }, T('trashDamagedHint')) : null, b.status === 'restore-incomplete' ? h('p', { className: 'st-warn' }, T('trashRestoreIncompleteHint')) : null,
          h('details', null, h('summary', { className: 'st-muted' }, '项目明细（' + b.itemCount + '）'), h('ul', { className: 'st-batch-items' }, b.items.slice(0, 100).map((item, i) => h('li', { key: i }, item.title + ' · ' + formatBytes(item.bytes || 0))))),
          h('div', { className: 'st-actions' }, h('button', { type: 'button', className: 'st-btn st-btn-small', disabled: busy || !b.restorable, onClick: () => store.restoreBatch(b.batchId) }, T('restore')), h('button', { type: 'button', className: 'st-btn st-btn-small st-btn-danger', disabled: busy || b.status === 'applying', onClick: () => { snapshot.actionError = null; setPurgeTarget(b.batchId); } }, T('purge'))))));
    }

    function DeleteDialog({ store, t, snapshot }) {
      const T = (k) => tr(t, k); const dialog = snapshot.deleteDialog; const [confirmPurge, setConfirmPurge] = React.useState(false);
      React.useEffect(() => { setConfirmPurge(false); }, [dialog?.sessionId]);
      if (!dialog) return null; const busy = snapshot.busyAction === 'delete' || dialog.loading; const info = dialog.info;
      if (confirmPurge) {
        return h(Modal, { title: T('deletePurgeTitle'), onClose: busy ? null : () => setConfirmPurge(false), t, variant: 'card' },
          h('div', { className: 'st-card-body' }, h('p', null, dialog.displayTitle || ''), h('p', { className: 'st-warn' }, T('deletePurgeWarning')),
            snapshot.actionError ? h('div', { className: 'st-error', role: 'alert' }, snapshot.actionError) : null),
          h('div', { className: 'st-modal-actions' }, h('button', { type: 'button', className: 'st-card-item', disabled: busy, onClick: () => setConfirmPurge(false) }, T('cancel')), h('button', { type: 'button', className: 'st-card-item st-card-item-danger', disabled: busy, onClick: () => store.deleteSession('purge', true) }, busy ? '…' : T('deletePurgeConfirm'))));
      }
      let body;
      if (dialog.loading) body = h('div', { className: 'st-card-body' }, h('p', { className: 'st-muted' }, T('deleteBusy')));
      else if (dialog.error) body = h('div', { className: 'st-card-body' }, h('div', { className: 'st-error' }, dialog.error));
      else if (info && !info.allowed) body = h('div', { className: 'st-card-body' }, h('div', { className: 'st-error' }, info.code === 'ACTIVE_SESSION' ? T('deleteProtected') : (info.message || info.code || T('deleteFailed'))));
      else if (info) body = h(React.Fragment, null,
        h('div', { className: 'st-card-body' },
          h('p', null, h('strong', null, dialog.displayTitle || dialog.sessionId)),
          h('p', null, T('deleteIntro') + ' ' + info.sessionCount + T('deleteSessionCount') + (info.childCount > 0 ? '（' + T('deleteSubagents') + ' · ' + info.childCount + '）' : '') + ' · ' + formatBytes(info.sessionBytes)),
          h('p', { className: 'st-muted' }, T('deleteResidual') + info.residualCount + ' 项 · ' + formatBytes(info.residualBytes) + ' · ' + T('deleteBytes') + ' ' + formatBytes(info.totalBytes)),
          h('p', { className: 'st-muted' }, T('deleteTrashHint')),
          snapshot.actionError ? h('div', { className: 'st-error', role: 'alert' }, snapshot.actionError) : null),
        h('div', { className: 'st-modal-actions' }, h('button', { type: 'button', className: 'st-card-item', disabled: busy, onClick: () => store.closeDeleteDialog() }, T('cancel')), h('button', { type: 'button', className: 'st-card-item', disabled: busy, onClick: () => store.deleteSession('trash', false) }, busy ? '…' : T('deleteTrashBtn')), h('button', { type: 'button', className: 'st-card-item st-card-item-danger', disabled: busy, onClick: () => setConfirmPurge(true) }, T('deletePurgeBtn'))));
      else body = h('div', { className: 'st-card-body' }, h('p', { className: 'st-muted' }, T('deleteBusy')));
      return h(Modal, { title: T('deleteTitle'), onClose: busy ? null : () => store.closeDeleteDialog(), t, variant: 'card' }, body);
    }

    function OverlayContent({ store, t, snapshot }) {
      const snap = snapshot;
      const modal = snap.trashOpen ? h(TrashModal, { key: 'trash', store, t, snapshot: snap }) : snap.deleteDialog ? h(DeleteDialog, { key: 'delete', store, t, snapshot: snap }) : snap.confirmClean ? h(ConfirmCleanDialog, { key: 'confirm', store, t, snapshot: snap }) : null;
      return h(React.Fragment, null, snap.toast ? h(Toast, { store, t, snapshot: snap }) : null, modal);
    }

    function OverlayRoot({ store, t }) {
      const snap = useTidy(store);
      return h(React.Fragment, null, h(Styles), snap.panelMounted ? null : h(OverlayContent, { store, t, snapshot: snap }));
    }

    function apply(ctx) {
      const store = createTidyStore();
      ctx.effect(() => ctx.locale.register(NS, { zh: zh, en: zh }), 'session-tidy: client locale');
      ctx.effect(() => store.start(), 'session-tidy: client store');
      const translate = (key) => ctx.locale.bind(NS)(key);
      const injected = () => ({ t: translate, store, hasOtherDelete: () => hasOtherDeleteEntry(ctx) });
      ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'session-tidy', order: 70, label: () => translate('nav'), inject: injected }, PanelPage));
      ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: 'session-tidy', order: 70, inject: injected }, SectionIcon));
      ctx.slots.inject('sidebar.workspaces.session.menu.item', () => ctx.slots.register({ name: 'sidebar.workspaces.session.menu.item', id: 'session-tidy-delete', order: 450, inject: injected }, SessionMenuDelete));
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'session-tidy-overlay', order: 100, inject: injected }, OverlayRoot));
    }

    return { name: 'dsh-session-tidy-recovery', inject: ['slots', 'locale'], apply };
  },
});
