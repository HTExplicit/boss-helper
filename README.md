# BossHelper

BossHelper 是运行在 BOSS 直聘网页中的求职辅助浏览器扩展。当前版本为 **0.7.0**，使用 WXT、Vue 3、Nuxt UI 4 和 Tailwind CSS 4 构建。

> [!CAUTION]
> 自动筛选和投递可能触发平台限制。请先检查筛选结果与投递上限，并自行控制使用频率。

> [!IMPORTANT]
> 当前维护仓库为 <https://github.com/z1990700333/boss-helper>，项目基于 [Ocyss/boss-helper](https://github.com/Ocyss/boss-helper) 持续开发并保留 MIT 许可与上游署名。

## 0.7.0 工作流

工作台按顺序组织为三个步骤：

1. **岗位来源**：使用 BOSS 页面原生条件取得当前页岗位。
2. **严格筛选**：配置硬条件并运行筛选；规则修改会让旧结果进入“待更新”。
3. **结果与投递**：核对实际值、规则期望和首要原因，处理待复核岗位后开始或继续投递。

筛选结果有四种状态：

| 状态            | 含义                                        | 是否自动投递       |
| --------------- | ------------------------------------------- | ------------------ |
| 合格 `pass`     | 所有启用规则均明确通过                      | 是                 |
| 排除 `exclude`  | 至少一项硬条件明确不满足                    | 否                 |
| 待复核 `review` | 字段缺失、无法解析或单岗位详情/地图/AI 失败 | 否，必须人工决定   |
| 错误 `error`    | 启用规则配置不完整                          | 否，并阻止本次筛选 |

默认排除已沟通岗位和历史投递过的 HR。人工放行或排除只对当前筛选批次有效；页面刷新会保留决定，重新筛选以及规则或岗位变化会使其失效。

## 安装

- [Chrome 应用商店](https://chromewebstore.google.com/detail/ogkmgjbagackkdlcibcailacnncgonbn)
- [Edge 加载项](https://microsoftedge.microsoft.com/addons/detail/jcllnbjfeamhihjpfjlclhdnjmggbgal)
- [Firefox 附加组件](https://addons.mozilla.org/zh-CN/firefox/addon/boss-helper/)
- [GitHub Releases](https://github.com/z1990700333/boss-helper/releases/latest)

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

- 问题反馈：<https://github.com/z1990700333/boss-helper/issues>
- 上游仓库：<https://github.com/Ocyss/boss-helper>
- 许可协议：[MIT](LICENSE)

贡献前请创建独立分支，保持变更范围集中，并明确区分自动化验证与未执行的已登录真人页面验收。
