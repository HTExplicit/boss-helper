> [!CAUTION]
> 本项目仅供学习交流，禁止用于商业用途
>
> 使用该脚本有一定风险(如黑号,封号,权重降低等)，本项目不承担任何责任

> [!IMPORTANT]
> 当前维护仓库为 <https://github.com/z1990700333/boss-helper>，基于
> [Ocyss/boss-helper](https://github.com/Ocyss/boss-helper) 持续开发，并保留 MIT 许可与上游署名。

| Chrome                                                                                                                                                                                             | Crx搜搜                                                                                                                                           | Edge                                                                                                                                                                                                                                                                                                                           | FireFox                                                                                                                                   | Github                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| [![Chrome Web Store](https://img.shields.io/chrome-web-store/v/ogkmgjbagackkdlcibcailacnncgonbn?label=Chrome插件商店)](https://chrome.google.com/webstore/detail/ogkmgjbagackkdlcibcailacnncgonbn) | [![Crx 搜搜](https://img.shields.io/badge/Crx搜索-v%3F.%3F.%3F-EF7C3D)](https://www.crxsoso.com/webstore/detail/ogkmgjbagackkdlcibcailacnncgonbn) | [![Edge Web Store](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fmicrosoftedge.microsoft.com%2Faddons%2Fgetproductdetailsbycrxid%2Fjcllnbjfeamhihjpfjlclhdnjmggbgal&query=version&prefix=v&label=Edge插件商店&color=EF7C3D)](https://microsoftedge.microsoft.com/addons/detail/jcllnbjfeamhihjpfjlclhdnjmggbgal) | [![Firefox](https://img.shields.io/amo/v/boss-helper?label=Mozilla插件商店)](https://addons.mozilla.org/zh-TW/firefox/addon/boss-helper/) | [![GitHub Release](https://img.shields.io/github/v/release/z1990700333/boss-helper)](https://github.com/z1990700333/boss-helper/releases/latest/) |

> **国内**: 如果无法访问 `Chrome插件商店` , 请使用 `Crx搜搜` 或 `Edge插件商店` 安装

## 项目介绍

Boss 直聘求职助手，使用 WXT、Vue 3、Nuxt UI 4 与 Tailwind CSS 4。BossHelper 0.7.0 将岗位来源、严格筛选、人工复核和实际投递整合为可检查、可确认、可暂停的任务流程。

### 0.7.0 严格筛选工作台

- 所有启用规则均为硬条件，默认排除已沟通岗位和历史投递过的 HR。
- 筛选结果区分合格、待复核、排除和配置错误，并展示首要原因排行。
- 字段缺失、数值无法解析以及详情、地图或 AI 的单岗位失败进入待复核，不会自动投递。
- 人工放行或排除仅作用于当前筛选批次；页面刷新保留，重新筛选或岗位、规则变化后失效。
- 投递先处理明确合格岗位，遇到未处理复核项后暂停；全部处理后可继续投递人工放行项并翻页。
- 设置继续自动保存。规则修改后旧结果标记为待更新，必须重新筛选才能继续投递。

## 使用流程

1. 在“岗位来源”中使用 BOSS 页面原生条件取得当前岗位。
2. 在“严格筛选”中配置常用或高级硬规则，然后运行筛选。
3. 在“结果与投递”中查看实际值、规则期望和排除原因，处理待复核岗位后开始或继续投递。

## 构建与交付

```bash
bun run test
bun run check
bun run fmt:check
bun run lint
bun run build
```

0.7.0 的可分发目录固定为：

```text
dist/BossHelper-v0.7.0/
├── Chrome/
├── Edge/
└── Firefox/
```

> 本项目处于积极维护状态, 一直很忙所以拖了比较久才开源，抱歉了~

## 相关链接

唯一交流群:
微信麻烦, 飞书人数限制, 所以只开tg一个~

<img alt="交流群" src="./docs/img/tg.png" height="200" />

维护仓库: <https://github.com/z1990700333/boss-helper>

问题反馈: <https://github.com/z1990700333/boss-helper/issues>

上游仓库: <https://github.com/Ocyss/boss-helper>

greasyfork地址(0.2旧版本): <https://greasyfork.org/zh-CN/scripts/491340>

## 项目预览

[![卡片状态](docs/img/shot_2024-04-14_23-08-03.png)](docs/img/shot_2024-04-14_23-08-03.png)
[![账户配置](docs/img/shot_2024-04-14_23-09-05.png)](docs/img/shot_2024-04-14_23-09-05.png)
[![统计界面](docs/img/shot_2024-04-02_22-25-25.png)](docs/img/shot_2024-04-02_22-25-25.png)
[![配置界面](docs/img/shot_2024-04-02_22-26-54.png)](docs/img/shot_2024-04-02_22-26-54.png)
[![日志界面](docs/img/shot_2024-04-02_22-32-25.png)](docs/img/shot_2024-04-02_22-32-25.png)

## TODO

- [x] 两阶段预筛选与排除原因展示
- [x] 合格、待复核、排除和配置错误四态结果
- [x] 本次人工复核决定与复核后继续投递
- [x] 岗位来源、严格筛选、结果与投递三步工作台
- [x] 投递前确认、倒计时、暂停、继续和刷新恢复
- [x] V2 自动保存设置与分类数据清理

- [x] 优化UI去除广告
- [x] 批量投递简历
- 高级筛选
  - [x] 薪资,公司名,工作名,人数,内容简单筛选
  - 公司地址相关
    > 使用高德api，需要自行申请，或者使用关键字筛选, 暂时只有驾车和步行
    - [x] 驾车/步行距离
    - [x] 驾车/步行时间
  - [ ] 公司风险评控
  - [x] AI筛选
- 自动打招呼
  - [x] 模板语言
  - [x] 支持chatGPT
- AI赋能
  - [ ] 自动回复聊天
  - [x] 多模型管理
- 额外功能(有时间会写)
  - [x] 自适应UI适配手机
  - [ ] 黑名单
  - [x] 多账号管理 (废弃, 改为多配置切换)
  - [ ] 聊天阻止发送已读
  - [ ] boss消息弹窗

## 参与贡献

1. Fork 本仓库并克隆到本地。
2. 在新分支上进行您的更改：`git checkout -b 您的分支名称`
3. 提交更改：`git commit -am '描述您的更改'`
4. 推送更改到您的 Fork：`git push origin 您的分支名称`
5. 提交 Pull 请求。

## 鸣谢

- 原项目与作者: <https://github.com/Ocyss/boss-helper>

- <https://github.com/yangfeng20/boss_batch_push>
- <https://github.com/lisonge/vite-plugin-monkey>
- <https://github.com/chatanywhere/GPT_API_free>

- <https://uiverse.io/>
- <https://www.runoob.com/manual/mqtt/protocol/MQTT-3.1.1-CN.pdf>

## 类似项目

- <https://github.com/Frrrrrrrrank/auto_job__find__chatgpt__rpa>
- <https://github.com/noBaldAaa/find-job>

## 最后

嗯...

## Star 趋势

<a href="https://star-history.com/#z1990700333/boss-helper&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=z1990700333/boss-helper&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=z1990700333/boss-helper&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=z1990700333/boss-helper&type=Date" />
 </picture>
</a>
