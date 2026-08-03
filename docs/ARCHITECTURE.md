# BossHelper 运行架构

本文描述 0.7.0 当前实现。项目入口见 [README](../README.md)，开发与发布命令见 [DEVELOPMENT](DEVELOPMENT.md)。

## 执行边界

1. WXT 内容脚本 `src/entrypoints/content.ts` 在 `zhipin.com` 的 `document_start` 阶段加载。
2. 内容脚本注入未列入清单的 `/boss.js` 到页面主世界，使扩展能够读取 BOSS 页面 Vue 状态、岗位列表和路由变化。
3. `BossHelperCtx` 将页面岗位转换为稳定的 `JobData`，并向 `DeliveryRuntime` 提供详情加载、分页、地图/AI 判断和投递请求适配器。
4. Vue 界面以唯一的 `boss-helper-workspace` 自定义元素挂载到 `body` 级 Shadow DOM；默认只显示悬浮入口，打开后覆盖视口，不接管 BOSS 原生节点。
5. `comctx` 消息桥连接主世界、内容脚本和后台脚本；后台负责扩展存储、通知、跨域请求和自定义图片的 IndexedDB 存取。

## UI 控制器与阶段恢复

`src/features/task/useTaskWorkspace.ts` 是任务 UI 控制器层。它把 `BossHelperCtx`、`DeliveryRuntime` 和 V2 设置存储转换为稳定的 `TaskStage`、筛选草稿、锁定状态和页面动作；任务叶子组件只读取注入的控制器，不再自行获取全局单例。

`TaskStage` 由岗位来源、筛选快照与投递状态机推导为来源、配置、筛选中、名单、运行中、待复核、完成或错误。重新打开工作台时会恢复当前阶段，不依赖临时 Tab；有活动任务时应用壳自动返回“投递任务”。

`ScreeningConfigurationDraft` 只包含筛选规则以及本次 AI 筛选模型、提示词和阈值。应用草稿时先校验，再通过 `applyScreeningConfigurationDraft()` 一次更新 revision 和持久化，最后启动筛选。取消编辑只丢弃草稿；已有人工复核或队列剔除时，重新筛选前必须确认影响范围。

## 筛选数据流

`DeliveryRuntime` 负责两阶段筛选：

- 基础阶段使用岗位卡片字段，先检查统一岗位方向的标题目标词和标题/技能排除词，再处理岗位名、公司、薪资、规模、经验、学历、行业、融资、技能、福利、在线状态、猎头、已沟通和公司/HR 去重。
- 高级阶段只在需要时通过后台详情接口加载与岗位 `lid` 对应的数据，不再驱动 BOSS 岗位卡片点击或路由切换；详情请求使用单通道队列，起始间隔不少于 2.5 秒且不自动重试。完成统一方向的详情排除词检查后，再处理详情关键词、完整地址、招聘者职位、活跃时间、金牌 HR、地图和 AI 条件。

薪资先标准化为月薪 K 区间，再将岗位最高薪资与用户的单一期望起薪比较，岗位最高值大于或等于期望即通过。无法可靠换算时进入 `review`；没有明确最高值时，只有已知最低值本身已达到期望才能直接通过，否则进入 `review`，不会猜测上限。

单岗位最终结果优先级为 `error > exclude > review > pass`。配置不完整产生全局 `error` 并阻止筛选；字段缺失、解析失败或单岗位外部调用失败进入 `review`，不会被当成明确不合格。

每个 `ScreeningSnapshot` 保存：

- 设置 revision 与配置指纹；指纹覆盖全部筛选规则，以及 AI 筛选启用时的模型选择、提示词、阈值和所引用模型配置；
- 当前岗位列表指纹；
- 每个岗位的规则决定、实际值和期望值；
- 四态统计、首要原因聚合、`reviewOverrides` 和默认选中/用户剔除的投递队列状态。

人工复核只改变岗位的有效结果，不篡改原始 `review` 判断。相同快照可跨页面刷新恢复；重新筛选或账号、规则、岗位指纹变化后决定失效。

筛选中通过 `ScreeningProgress` 报告基础阶段、详情/地图/AI 阶段、完成数量和当前岗位。`cancelScreening()` 只在当前已发请求落定后停止扩展，不发布部分高级快照，因此未完成岗位不会被误判为合格。

BOSS 路由监听会忽略同一路径的重复通知，避免岗位详情状态变化重复解绑和重建来源。详情接口出现 HTTP 403/429 或明确的频率、验证、风控提示时，本批筛选立即进入错误态并停止剩余详情请求，不把受限岗位继续循环请求或错误地判为合格。

## 投递状态机

`src/domain/delivery.ts` 定义以下阶段：

```text
idle -> screening -> ready -> confirming -> countdown -> delivering
                                      |             |          |
                                      v             v          v
                                    ready         paused    reviewing
                                                               |
                                                               v
                                            delivering -> completed
```

任一阶段也可能因无效配置或运行失败进入 `error`。刷新时未完成任务只恢复为可检查的暂停状态，不会自动继续投递。

投递顺序与约束：

1. 创建会话时只收集当前快照中有效结果为 `pass` 且未被用户剔除的岗位，并受当日剩余配额限制。
2. 用户确认和倒计时结束后逐个投递；暂停或终止会等待正在进行的请求落定，不重复发送。
3. 当前页明确合格岗位完成后，存在未处理复核项则进入 `reviewing`。
4. 全部复核后加入人工放行且仍被选中的岗位；首次确认后，仍有配额时按配置等待并用同一规则自动筛选下一页。
5. 明确成功后才写公司与 HR 去重记录；配额、限流、未知结果和连续失败按状态机暂停。

## 设置与存储

主要扩展存储命名空间：

| 数据          | Key                                                         |
| ------------- | ----------------------------------------------------------- |
| V2 设置       | `local:boss-helper:settings:v2`                             |
| V4 筛选快照   | `local:boss-helper:screening:v4:<accountId>`                |
| V4 投递会话   | `local:boss-helper:delivery-session:v4:<accountId>`         |
| 公司去重      | `local:boss-helper:dedupe:company:v2`                       |
| HR 去重       | `local:boss-helper:dedupe:hr:v2`                            |
| 当日/历史统计 | `local:web-geek-job-Today`、`local:web-geek-job-Statistics` |

设置通过串行写入器自动保存，保证较旧写入不会覆盖最新 revision。导出默认移除地图和 AI API Key，只有用户显式开启敏感导出后才保留。

首次恢复会清理不兼容的 V2/V3 筛选快照和未完成会话；V2 设置、消息、AI Key、统计和去重记录保持不变。

筛选与任务缓存可单独清理，去重记录也可单独清理。自定义消息图片存放在扩展 IndexedDB `ExtensionGlobalDB/images` 中。

## 外部边界

- BOSS 直聘：岗位详情、投递、聊天与图片上传使用当前登录会话访问 `zhipin.com` 接口。
- 高德地图：仅在启用地图筛选时发送地址、路线参数和用户配置的 API Key。
- AI 服务：仅在启用 AI 筛选或招呼语时，将提示词与所需岗位字段发送到用户配置的 Base URL。
- 远程配置：启动后从 jsDelivr 获取仓库内 `net-conf.json` 的版本、通知和商店链接；失败时使用打包内副本。

清单声明 `storage`、`cookies`、`notifications` 和 HTTP/HTTPS 主机权限。当前脚本只注入 `zhipin.com`；广泛主机权限用于可配置的 AI 地址和跨域服务。详见 [隐私政策](../PRIVACY.md)。
