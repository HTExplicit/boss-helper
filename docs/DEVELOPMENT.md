# BossHelper 开发与发布

## 环境准备

需要 Git、PowerShell 7（Windows）和 Bun。首次进入仓库运行：

```powershell
bun install
```

`postinstall` 会执行 `wxt prepare` 并生成 WXT 类型与缓存。不要手工编辑 `.wxt/`、`.output/` 或生成的声明文件。

## 本地开发

| 命令                  | 用途                                   |
| --------------------- | -------------------------------------- |
| `bun run dev`         | Chrome 开发模式                        |
| `bun run dev:edge`    | Edge 开发模式                          |
| `bun run dev:firefox` | Firefox 开发模式                       |
| `bun run ui:preview`  | 启动可注入模拟服务的 UI 场景预览       |
| `bun run ui:test`     | 运行 Playwright 场景、Axe 与响应式检查 |
| `bun run test`        | 运行全部 Vitest 测试                   |
| `bun run check`       | Vue/TypeScript 类型检查                |
| `bun run fmt:check`   | 格式检查                               |
| `bun run lint`        | Type-aware Oxlint 检查                 |
| `bun run build`       | 构建 Chrome、Edge、Firefox             |
| `bun run zip`         | 生成三个浏览器的提交压缩包             |

按风险选择验证范围：纯文档改动检查 Markdown、格式和差异；领域或运行时改动先跑对应 Vitest，再跑完整质量门；发布必须运行表中全部检查和构建。

## 测试地图

- `tests/filtering.test.ts`：岗位方向、最高薪资与期望起薪、四态结果、原因证据、指纹和复核决定。
- `tests/delivery-session.test.ts`：投递队列选择、状态机、配额、失败暂停和刷新恢复。
- `tests/delivery-runtime.test.ts`：筛选/投递编排、队列持久化、分页、并发失效和 V4 缓存。
- `tests/task-workspace.test.ts`：任务阶段矩阵、规则草稿事务、一次 revision、重置影响和新任务。
- `tests/workbench-ui.test.ts`、`tests/job-cards.test.ts`、`tests/screening-audit-ui.test.ts`：分步岗位流程、结果名单、规则审计与投递预检。
- `tests/direction-rule-field.test.ts`、`tests/salary-expectation-field.test.ts`、`tests/screening-rules-ui.test.ts`：岗位方向、单一期望起薪和规则入口。
- `tests/workspace-mount.test.ts`、`tests/use-vue.test.ts`、`tests/boss-context-lifecycle.test.ts`：单例挂载、同路由通知去重、后台详情请求限速与来源切换清理。
- `tests/settings.test.ts`、`tests/settings-ui.test.ts`：V2 设置、迁移、脱敏导出、自动保存和清理。
- `tests/boss-requests.test.ts`、`tests/boss-job-adapter.test.ts`：BOSS 请求分类与真实标识映射。
- `tests/e2e/ui-scenarios.spec.ts`：三种视口下的场景截图、Axe、键盘、焦点恢复、44px 目标、减少动态和横向溢出。

本地场景使用与扩展相同的 `App`、任务、设置、日志和 AI 记录组件，只替换可注入的 Helper/Runtime/存储服务：

```powershell
bun run ui:preview
# 浏览 http://127.0.0.1:4178/preview/?scenario=config
```

可用场景包括 `source`、`empty`、`config`、`review`、`confirm`、`running`、`completed`、`error`、`settings` 和 `ai`。Playwright 截图写入已忽略的 `artifacts/ui`。

## 构建与分发

`bun run build` 会先完成三个浏览器构建，再自动同步到规范分发目录：

| 浏览器      | WXT 输出              | 规范分发目录                         |
| ----------- | --------------------- | ------------------------------------ |
| Chrome MV3  | `.output/chrome-mv3`  | `dist/BossHelper-v<version>/Chrome`  |
| Edge MV3    | `.output/edge-mv3`    | `dist/BossHelper-v<version>/Edge`    |
| Firefox MV2 | `.output/firefox-mv2` | `dist/BossHelper-v<version>/Firefox` |

只需要重新同步现有 `.output` 时运行：

```powershell
bun run release:sync
```

同步脚本会先清理当前版本的三个浏览器子目录再复制，避免旧构建文件残留；其他版本目录不会被修改。

`.github/workflows/main.yml` 和 `scripts/submit.sh` 仍是旧 pnpm/旧产物流程，当前 0.7.0 发布以 `package.json` 的 Bun/WXT 命令和上述目录契约为准，不能直接把旧工作流成功视为当前发布验证。

## 0.7.0 验证记录

截至 2026-07-31，当前 0.7.0 工作树已完成：

- Vitest `186/186`（29 个测试文件）；
- Playwright `22/22`，覆盖三种视口场景截图、Axe、键盘导航、焦点恢复、44px 目标、减少动态和横向溢出；
- 类型检查和格式检查通过；
- lint 为 0 error、0 warning；
- Chrome MV3、Edge MV3、Firefox MV2 构建通过；
- 构建产物已同步到 `dist/BossHelper-v0.7.0/{Chrome,Edge,Firefox}`，每个目标 13 个文件，代表性 `boss.js` SHA-256 为 `E3812E1AC3A9119CEECA819E74D9922E6406157463DCAD612AD00708F93D890B`，且与对应 `.output` 逐文件哈希一致。

这些结果对应本次工作树，不代表商店版本或已登录 BOSS 页面的运行验收。

## 真人页面验收

发布前应在已登录 BOSS 推荐页和搜索页确认：

1. 浏览器实际加载的扩展版本与待发布版本一致。
2. 悬浮入口、独立全屏工作台、三项主导航和响应式布局正常。
3. 统一岗位方向要求标题命中目标词，排除词按标题、技能和详情的已选范围生效。
4. 期望起薪按岗位最高薪资判断，例如期望 `20K` 时 `15-25K` 通过、`10-19K` 被排除。
5. 明确不匹配、无法判断和配置错误分别进入排除、待复核和错误，判定矩阵显示实际值、期望值与原因。
6. 修改设置后旧结果显示待更新且投递不可用，重新筛选后恢复。
7. 人工复核在刷新后保留，并在重新筛选或指纹变化后失效。
8. 合格岗位默认进入队列，可逐项剔除；确认页只列出当前已选岗位和实际启用的硬规则。
9. 首次确认后的后续分页自动继续，投递倒计时、暂停和复核后继续符合状态机；避免在非测试账号上做不可逆投递。

自动化场景预览、Playwright 和截图结果只证明模拟服务下的组件行为；后续文档或报告必须单独记录已登录真人页面是否完成，不能用静态测试或模拟场景替代。

## 提交检查

```powershell
git status --short
git diff --check
git diff --stat
```

只暂存本次相关文件。`artifacts/**`、本地构建目录和用户现有无关改动不得混入提交。
