# BossHelper 运行架构

本文描述 0.7.0 当前实现。项目入口见 [README](../README.md)，开发与发布命令见 [DEVELOPMENT](DEVELOPMENT.md)。

## 执行边界

1. WXT 内容脚本 `src/entrypoints/content.ts` 在 `zhipin.com` 的 `document_start` 阶段加载。
2. 内容脚本注入未列入清单的 `/boss.js` 到页面主世界，使扩展能够读取 BOSS 页面 Vue 状态、岗位列表和路由变化。
3. `BossHelperCtx` 将页面岗位转换为稳定的 `JobData`，并向 `DeliveryRuntime` 提供详情加载、分页、地图/AI 判断和投递请求适配器。
4. Vue 界面以自定义元素挂载到 Shadow DOM，减少与站点样式互相影响。
5. `comctx` 消息桥连接主世界、内容脚本和后台脚本；后台负责扩展存储、通知、跨域请求和自定义图片的 IndexedDB 存取。

## 筛选数据流

`DeliveryRuntime` 负责两阶段筛选：

- 基础阶段使用岗位卡片字段，处理岗位名、公司、薪资、规模、经验、学历、行业、融资、技能、福利、在线状态、猎头、已沟通和公司/HR 去重。
- 高级阶段只在需要时加载岗位详情，再处理详情关键词、完整地址、招聘者职位、活跃时间、金牌 HR、地图和 AI 条件。

单岗位最终结果优先级为 `error > exclude > review > pass`。配置不完整产生全局 `error` 并阻止筛选；字段缺失、解析失败或单岗位外部调用失败进入 `review`，不会被当成明确不合格。

每个 `ScreeningSnapshot` 保存：

- 设置 revision 与配置指纹；
- 当前岗位列表指纹；
- 每个岗位的规则决定、实际值和期望值；
- 四态统计、首要原因聚合和 `reviewOverrides`。

人工复核只改变岗位的有效结果，不篡改原始 `review` 判断。相同快照可跨页面刷新恢复；重新筛选或账号、规则、岗位指纹变化后决定失效。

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

1. 创建会话时只收集当前快照中有效结果为 `pass` 的岗位，并受当日剩余配额限制。
2. 用户确认和倒计时结束后逐个投递；暂停或终止会等待正在进行的请求落定，不重复发送。
3. 当前页明确合格岗位完成后，存在未处理复核项则进入 `reviewing`。
4. 全部复核后加入人工放行项；仍有配额时按配置等待并筛选下一页。
5. 明确成功后才写公司与 HR 去重记录；配额、限流、未知结果和连续失败按状态机暂停。

## 设置与存储

主要扩展存储命名空间：

| 数据          | Key                                                         |
| ------------- | ----------------------------------------------------------- |
| V2 设置       | `local:boss-helper:settings:v2`                             |
| V3 筛选快照   | `local:boss-helper:screening:v3:<accountId>`                |
| V3 投递会话   | `local:boss-helper:delivery-session:v3:<accountId>`         |
| 公司去重      | `local:boss-helper:dedupe:company:v2`                       |
| HR 去重       | `local:boss-helper:dedupe:hr:v2`                            |
| 当日/历史统计 | `local:web-geek-job-Today`、`local:web-geek-job-Statistics` |

设置通过串行写入器自动保存，保证较旧写入不会覆盖最新 revision。导出默认移除地图和 AI API Key，只有用户显式开启敏感导出后才保留。

筛选与任务缓存可单独清理，去重记录也可单独清理。自定义消息图片存放在扩展 IndexedDB `ExtensionGlobalDB/images` 中。

## 外部边界

- BOSS 直聘：岗位详情、投递、聊天与图片上传使用当前登录会话访问 `zhipin.com` 接口。
- 高德地图：仅在启用地图筛选时发送地址、路线参数和用户配置的 API Key。
- AI 服务：仅在启用 AI 筛选或招呼语时，将提示词与所需岗位字段发送到用户配置的 Base URL。
- 远程配置：启动后从 jsDelivr 获取仓库内 `net-conf.json` 的版本、通知和商店链接；失败时使用打包内副本。

清单声明 `storage`、`cookies`、`notifications` 和 HTTP/HTTPS 主机权限。当前脚本只注入 `zhipin.com`；广泛主机权限用于可配置的 AI 地址和跨域服务。详见 [隐私政策](../PRIVACY.md)。
