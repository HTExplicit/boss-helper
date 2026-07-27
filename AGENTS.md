# BossHelper Agent Guide

本文件是新 Codex 对话进入仓库时的项目速览。实现细节以当前源码和测试为准；发现文档与运行行为冲突时，先验证运行行为再同步文档。

## 项目快照

- 产品：注入 BOSS 直聘网页的求职辅助浏览器扩展。
- 当前版本：`0.7.0`。
- 技术栈：WXT、Vue 3、TypeScript、Nuxt UI 4、Tailwind CSS 4、Bun、Vitest。
- 浏览器目标：Chrome MV3、Edge MV3、Firefox MV2。
- 主流程：岗位来源 -> 严格筛选 -> 结果与投递。

先读 [README.md](README.md)，再按任务查看 [架构](docs/ARCHITECTURE.md)、[开发与发布](docs/DEVELOPMENT.md) 或 [隐私政策](PRIVACY.md)。

## 关键入口

| 文件                                    | 职责                                               |
| --------------------------------------- | -------------------------------------------------- |
| `src/entrypoints/content.ts`            | 在 `zhipin.com` 注入主世界脚本并建立扩展消息桥     |
| `src/entrypoints/boss/index.ts`         | `BossHelperCtx`、BOSS 页面数据接入、投递与消息适配 |
| `src/composables/useDeliveryRuntime.ts` | 筛选、复核、投递、翻页与缓存恢复编排               |
| `src/domain/filtering.ts`               | 硬条件判断、四态结果、指纹和人工复核决定           |
| `src/domain/delivery.ts`                | 投递状态机、失败暂停、配额和去重写入               |
| `src/domain/settings.ts`                | V2 设置结构、迁移、校验、导出脱敏和分类清理        |
| `src/components/Tabs/Workbench.vue`     | 三步工作台入口                                     |
| `src/services/advancedScreening.ts`     | 岗位详情后的地图、AI 筛选与 AI 招呼语              |
| `wxt.config.ts`                         | 浏览器清单、权限和构建目标                         |
| `tests/`                                | 领域、运行时、请求和界面回归测试                   |

## 不变量

- 所有启用筛选规则都是硬条件，不自动放宽，也不使用偏好评分替代。
- `pass` 表示明确合格；`exclude` 表示明确不满足；`review` 表示无法可靠判断；`error` 表示全局配置错误。
- 待复核岗位不会自动投递。人工决定保存在当前 V3 筛选快照中，只对相同账号、配置指纹和岗位指纹有效。
- 设置自动保存；设置或岗位变化后旧筛选结果标记为失效，必须重新筛选才能投递。
- 投递先处理明确合格岗位，再在未处理复核项处进入 `reviewing`；处理完成后才可继续人工放行项和后续分页。
- 只有明确投递成功后才写入公司/HR 去重记录。配额、限流、未知结果或连续普通失败会暂停任务。
- 已有 V2 设置、消息、AI Key、统计和去重记录不得因无关改动被重置。

## 核心存储

- 设置：`local:boss-helper:settings:v2`
- 筛选快照：`local:boss-helper:screening:v3:<accountId>`
- 投递会话：`local:boss-helper:delivery-session:v3:<accountId>`
- 公司去重：`local:boss-helper:dedupe:company:v2`
- HR 去重：`local:boss-helper:dedupe:hr:v2`

旧筛选/任务 V2 缓存会在恢复时清理；不要把设置 V2 与任务缓存 V2 混为一谈。

## 常用命令

```powershell
bun install
bun run dev
bun run test
bun run check
bun run fmt:check
bun run lint
bun run build
```

Windows 原生操作使用 PowerShell 7。按变更风险运行聚焦测试；发布前运行全部质量门和三个浏览器构建。

## 修改边界

- 不编辑 `.claude/skills/**` 第三方参考，也不提交 `node_modules/`、`.output/`、`.wxt/`、`dist/` 或 `artifacts/` 中的本地产物，除非发布任务明确要求。
- 不重写无关旧模块，不清理用户未要求的数据，不覆盖工作区中来源不明的现有改动。
- 版本和分发目录从 `package.json` 推导，规范名称为 `dist/BossHelper-v<version>/{Chrome,Edge,Firefox}`。
- 静态测试、类型检查和构建不能替代已登录 BOSS 页面的真人验收；未执行时必须明确记录。
- 完成前检查 `git status`、`git diff --check` 和实际执行过的验证结果。
