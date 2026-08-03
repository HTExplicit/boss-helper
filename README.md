# BossHelper

BossHelper 是运行在 BOSS 直聘网页中的求职辅助浏览器扩展。当前版本为 **0.7.0**，使用 WXT、Vue 3、Nuxt UI 4 和 Tailwind CSS 4 构建。

> [!CAUTION]
> 自动筛选和投递可能触发平台限制。请先检查筛选结果与投递上限，并自行控制使用频率。

> [!IMPORTANT]
> 当前维护仓库为 <https://github.com/HTExplicit/boss-helper>，项目基于 [Ocyss/boss-helper](https://github.com/Ocyss/boss-helper) 持续开发并保留 MIT 许可与上游署名。

## 0.7.0 工作流

页面默认只显示悬浮入口；手动打开后进入独立全屏工作台，最小化时完整恢复 BOSS 页面滚动。主流程一次只展示一个任务步骤：

1. **设置目标**：先配置岗位方向和期望起薪，再按需添加公司、招聘者、详情、地图或 AI 硬条件。
2. **检查名单**：默认只显示真正会投递的岗位，支持处理待复核项以及逐项或批量剔除。
3. **确认投递**：从已检查名单直接打开确认面板，之后查看倒计时、队列、配额、暂停、继续和终止状态。
4. **运行记录**：集中查看投递日志和统计。
5. **设置**：管理投递、招呼语、AI 模型、隐私与界面以及数据。

岗位来源仍使用 BOSS 原生筛选结果，但扩展不会搬移或删除原页面节点。筛选规则先保存在本地草稿；取消修改不影响现有快照，点击“应用条件并筛选”才会一次更新 revision、持久化并启动筛选。配置、所引用的 AI 模型或岗位变化会让旧结果失效。右侧 **AI 记录** 面板只读展示无记录、处理中、完成和失败状态，不提供会误导为可发送消息的输入框。

只有启用了岗位详情类高级规则时才会读取详情；读取通过后台单通道请求完成，不点击岗位卡片、不切换 BOSS 路由，并保持至少 2.5 秒的请求间隔。遇到频率限制或安全验证会立即停止剩余筛选，不自动重试。

统一岗位方向规则要求岗位标题至少命中一个目标词；排除词默认同时检查岗位标题、技能标签和完整岗位详情，任意命中即排除。原有岗位名、技能和详情关键词仍作为可选的精细硬条件保留，不会因升级丢失已有 V2 设置。

薪资只设置一个“期望起薪”，界面按“元/月”输入并换算为月薪 K。只要岗位**最高薪资**达到该期望就通过：设置 `20000` 时，`15-25K`、`20-25K` 和 `30-40K` 合格，`10-19K` 排除。相等边界视为匹配；面议、无法可靠换算，或最高值无法确认且已知最低值仍未达到期望的格式进入待复核。

筛选结果有四种状态：

| 状态            | 含义                                        | 是否自动投递         |
| --------------- | ------------------------------------------- | -------------------- |
| 合格 `pass`     | 所有启用规则均明确通过                      | 默认加入队列，可剔除 |
| 排除 `exclude`  | 至少一项硬条件明确不满足                    | 否                   |
| 待复核 `review` | 字段缺失、无法解析或单岗位详情/地图/AI 失败 | 否，必须人工决定     |
| 错误 `error`    | 启用规则配置不完整                          | 否，并阻止本次筛选   |

默认排除已沟通岗位和历史投递过的 HR。明确合格岗位默认全选进入首批投递队列，确认前可逐项或批量剔除；首次确认后，后续分页继续按相同硬条件自动筛选。人工放行、人工排除和队列剔除只对当前筛选批次有效；页面刷新会保留决定，重新筛选以及规则或岗位变化会使其失效。

## 安装

- [Chrome 应用商店](https://chromewebstore.google.com/detail/ogkmgjbagackkdlcibcailacnncgonbn)
- [Edge 加载项](https://microsoftedge.microsoft.com/addons/detail/jcllnbjfeamhihjpfjlclhdnjmggbgal)
- [Firefox 附加组件](https://addons.mozilla.org/zh-CN/firefox/addon/boss-helper/)
- [GitHub Releases](https://github.com/HTExplicit/boss-helper/releases/latest)

本地构建后的规范分发目录为：

```text
dist/BossHelper-v0.7.0/
├── Chrome/
├── Edge/
└── Firefox/
```

## 快速开发

```powershell
bun install
bun run dev
```

提交前的主要检查：

```powershell
bun run test
bun run check
bun run fmt:check
bun run lint
bun run build
```

完整说明见 [开发与发布](docs/DEVELOPMENT.md)。

## 项目文档

- [新对话项目入口](AGENTS.md)
- [运行架构](docs/ARCHITECTURE.md)
- [开发、验证与发布](docs/DEVELOPMENT.md)
- [隐私政策](PRIVACY.md)

## 反馈与贡献

- 问题反馈：<https://github.com/HTExplicit/boss-helper/issues>
- 上游仓库：<https://github.com/Ocyss/boss-helper>
- 许可协议：[MIT](LICENSE)

贡献前请创建独立分支，保持变更范围集中，并明确区分自动化验证与未执行的已登录真人页面验收。
