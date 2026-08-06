# BossHelper 架构与运行链路

本文描述当前 `0.7.1` 源码，不沿用历史版本中已经移除的 SettingsV2、四态复核或 V4 会话缓存架构。

## 技术栈与构建目标

- WXT `0.20`
- Vue 3 + TypeScript
- Nuxt UI 4 + Tailwind CSS 4
- Bun test runner
- Chrome MV3、Edge MV3、Firefox MV2

## 运行边界

```mermaid
flowchart LR
  Page["BOSS 页面与页面 Vue 状态"]
  Main["boss.js 主世界脚本"]
  Content["content.ts 隔离世界桥"]
  Background["background.ts 扩展后台"]
  Storage["扩展 storage / IndexedDB"]
  BossAPI["BOSS 接口"]
  External["用户配置的 AI / 高德 / CDN"]

  Page <--> Main
  Main <--> Content
  Content <--> Background
  Content <--> Storage
  Background <--> Storage
  Main --> BossAPI
  Main --> External
  Background --> External
```

### 入口

| 文件                            | 职责                                                                |
| ------------------------------- | ------------------------------------------------------------------- |
| `src/entrypoints/content.ts`    | 在 `zhipin.com` 注入 `/boss.js`，建立主世界与扩展环境之间的消息桥   |
| `src/entrypoints/background.ts` | 提供扩展后台请求、通知和图片 IndexedDB 访问                         |
| `src/entrypoints/boss/index.ts` | 创建 `BossHelperCtx`，绑定 BOSS 页面 Vue 状态、路由、岗位列表和详情 |
| `src/entrypoints/boss/mount.ts` | 限制支持的岗位路由，并串行协调挂载，避免重复界面和监听器            |
| `src/index.ts`                  | 初始化配置、模型、统计与主界面                                      |

主世界脚本可以读取 BOSS 页面已经存在的状态和 Cookie 辅助对象；扩展存储由 content/background 消息代理访问。不要把两层的对象生命周期或权限视为相同。

## 岗位数据来源

`BossHelperCtx` 从 BOSS 页面 Vue 状态取得岗位列表和分页方法，将每个卡片转换为内部 `JobData`。列表层提供：

- `jobName`、薪资、标签、地址；
- 公司名称、规模和行业；
- 招聘者名称、标题、在线状态和猎头标识；
- `securityId`、`encryptJobId`、`encryptBossId` 和 `lid` 等接口参数。

岗位描述不在列表卡片中。工作流执行到“岗位详情获取”任务时，`src/entrypoints/boss/requests.ts` 直接请求：

```text
GET /wapi/zpgeek/job/detail.json?securityId=...&lid=...
```

成功后由 `src/entrypoints/boss/index.ts` 把 `jobInfo.postDescription` 写入 `jobDescription`。该流程不点击岗位卡片，也不依赖页面右侧详情面板。

## 配置模型

配置定义位于 `src/composables/conf/info.ts`，状态管理位于 `src/composables/conf/index.ts` 与 `state.ts`。

- 当前配置 schema 版本为日期字符串 `20260718`。
- 读取时以默认配置为基底合并已有数据，并按 `FROM_VERSION` 顺序迁移旧字段。
- 保存是显式操作；推荐配置、清空和导入只修改内存状态，界面会提示用户再次保存。
- 默认预设使用 `local:web-geek-job-FormData`，其他预设追加时间戳后缀。
- 配置更新使用同一个响应式对象，避免组件持有失效引用。

## 筛选与投递管线

`src/entrypoints/boss/delivery.ts` 定义固定顺序的任务管线，`src/composables/useApplying/index.ts` 负责编排当前页、岗位间隔和翻页：

1. 跳过已沟通岗位。
2. 检查相同公司和相同 HR 去重。
3. 执行列表层硬筛选：岗位名、公司、薪资、公司规模和猎头。
4. 获取岗位详情。
5. 执行详情层筛选：活跃度、HR 职位、地址、好友状态、工作内容和金牌面试官。
6. 执行可选高德地图和 AI 筛选。
7. 发起投递。
8. 平台明确成功后立即累计成功数，并按启用项写公司/HR 去重。
9. 获取 Boss 信息并执行可选自定义或 AI 招呼语。
10. 当前页完成后等待并调用页面分页函数继续下一页。

“开始”是筛选和投递合一的写操作，当前没有独立的只读复核队列。

## 关键词筛选不变量

`findMatchingKeyword` 的规则为：忽略非字符串文本；关键词去首尾空格；空关键词跳过；文本和关键词转小写后执行 `includes`。关键词不会被解释为正则表达式。

岗位名使用列表卡片的 `jobName`。工作内容只使用详情接口的 `jobInfo.postDescription`：

- 排除模式：任一关键词命中即跳过。
- 包含模式：任一关键词命中即继续，否则跳过。
- 详情中工作内容缺失或为空：跳过并显示“无法可靠筛选”。

## 请求风控与停止语义

`src/entrypoints/boss/riskControl.ts` 为扩展主动发起的 BOSS 请求提供页面级闸门：

- 所有受管请求串行执行，相邻请求开始时间至少间隔 3 秒。
- 识别 HTTP 403/429、其他非成功响应、验证码或安全检查跳转、风险提示文本和非 JSON 响应。
- 首次风险信号会锁定当前页面闸门，排队中的后续请求在发送前失败。
- 岗位详情网络异常会按风险错误处理并停止，不自动重试。
- 投递响应无法确认时产生终止错误，不自动重试。
- 收到 120 次沟通提醒且仍有剩余额度时，先按网页原生协议确认，再用 `cid=1` 只重试当前岗位一次；二次响应仍未确认时终止整批任务。
- 同一页面重复启动复用正在执行的 Promise，不创建第二条工作流。

闸门只覆盖扩展代码经过 `requestBossJson` 或显式 `bossRequestGate.run` 发起的请求，不能控制 BOSS 页面自身的网络行为。页面刷新后会创建新的主世界运行实例；用户仍应先确认账号状态正常再继续。

每日投递上限由 `getEffectiveDeliveryLimit` 归一化：默认 100，最小 1，硬上限 150。平台返回沟通上限、操作频繁或风控提示时，即使配置尚未达到 150 也会停止；120 次提醒只有在当前岗位二次投递明确成功后才继续后续岗位。

## 存储

| Key                                    | 内容                                   |
| -------------------------------------- | -------------------------------------- |
| `local:web-geek-job-FormData`          | 默认配置                               |
| `local:web-geek-job-FormData-<preset>` | 其他配置预设                           |
| `local:FormDataPrese`                  | 当前预设标识；名称为兼容历史数据而保留 |
| `local:FormDataPreses`                 | 预设列表；名称为兼容历史数据而保留     |
| `local:web-geek-job-Today`             | 当日统计                               |
| `local:web-geek-job-Statistics`        | 历史统计                               |
| `local:sameCompany`                    | 按 BOSS 账号标识分组的公司去重记录     |
| `local:sameHr`                         | 按 BOSS 账号标识分组的 HR 去重记录     |
| `local:pipeline-cache`                 | 岗位处理缓存                           |
| `conf-model`                           | AI 模型配置                            |
| `appearance-conf`                      | 外观配置                               |
| `boss-protocol`                        | 已确认的使用提示版本                   |
| `local:netConf-<key>`                  | 远程通知的本地关闭期限                 |

自定义招呼语图片保存在扩展 IndexedDB 的 `ExtensionGlobalDB/images` 对象存储中。

## 错误与统计

- 普通筛选跳过使用 `warn` 状态，明确完成投递使用 `success`。
- 请求、配置或处理器异常使用 `error`，终止错误会中断当前整批任务。
- 当日 `success` 只在 `sendPublishReq` 明确返回成功后增加。
- 每个尝试岗位在流程结束时增加总处理数；展示百分比时对零分母返回 `0.0`。

## 测试边界

`tests/*.test.mjs` 目前覆盖关键词、配置状态、请求上下文、消息事件、挂载生命周期、投递停止、风控闸门和统计百分比。测试大量使用源码提取与轻量运行夹具，不能替代已登录 BOSS 页面的运行验收。
