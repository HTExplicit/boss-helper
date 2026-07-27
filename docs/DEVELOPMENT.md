# BossHelper 开发与发布

## 环境准备

需要 Git、PowerShell 7（Windows）和 Bun。首次进入仓库运行：

```powershell
bun install
```

`postinstall` 会执行 `wxt prepare` 并生成 WXT 类型与缓存。不要手工编辑 `.wxt/`、`.output/` 或生成的声明文件。

## 本地开发

| 命令                  | 用途                       |
| --------------------- | -------------------------- |
| `bun run dev`         | Chrome 开发模式            |
| `bun run dev:edge`    | Edge 开发模式              |
| `bun run dev:firefox` | Firefox 开发模式           |
| `bun run test`        | 运行全部 Vitest 测试       |
| `bun run check`       | Vue/TypeScript 类型检查    |
| `bun run fmt:check`   | 格式检查                   |
| `bun run lint`        | Type-aware Oxlint 检查     |
| `bun run build`       | 构建 Chrome、Edge、Firefox |
| `bun run zip`         | 生成三个浏览器的提交压缩包 |

按风险选择验证范围：纯文档改动检查 Markdown、格式和差异；领域或运行时改动先跑对应 Vitest，再跑完整质量门；发布必须运行表中全部检查和构建。

## 测试地图

- `tests/filtering.test.ts`：硬条件、四态结果、原因证据、指纹和复核决定。
- `tests/delivery-session.test.ts`：投递状态机、配额、失败暂停和刷新恢复。
- `tests/delivery-runtime.test.ts`：筛选/投递编排、分页、并发失效和 V3 缓存。
- `tests/workbench-ui.test.ts`、`tests/job-cards.test.ts`：三步工作台、结果分段、原因与控制状态。
- `tests/settings.test.ts`、`tests/settings-ui.test.ts`：V2 设置、迁移、脱敏导出、自动保存和清理。
- `tests/boss-requests.test.ts`、`tests/boss-job-adapter.test.ts`：BOSS 请求分类与真实标识映射。

## 构建与分发

`bun run build` 生成：

| 浏览器      | WXT 输出              | 规范分发目录                         |
| ----------- | --------------------- | ------------------------------------ |
| Chrome MV3  | `.output/chrome-mv3`  | `dist/BossHelper-v<version>/Chrome`  |
| Edge MV3    | `.output/edge-mv3`    | `dist/BossHelper-v<version>/Edge`    |
| Firefox MV2 | `.output/firefox-mv2` | `dist/BossHelper-v<version>/Firefox` |

Windows 下可用以下 PowerShell 7 片段生成规范目录；它只复制构建结果，不修改 `.output`：

```powershell
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$releaseRoot = Join-Path 'dist' "BossHelper-v$version"
$targets = [ordered]@{
  Chrome = '.output/chrome-mv3'
  Edge = '.output/edge-mv3'
  Firefox = '.output/firefox-mv2'
}

New-Item -ItemType Directory -Force -Path $releaseRoot | Out-Null
foreach ($target in $targets.GetEnumerator()) {
  $destination = Join-Path $releaseRoot $target.Key
  New-Item -ItemType Directory -Force -Path $destination | Out-Null
  Copy-Item -Path (Join-Path $target.Value '*') -Destination $destination -Recurse -Force
}
```

`.github/workflows/main.yml` 和 `scripts/submit.sh` 仍是旧 pnpm/旧产物流程，当前 0.7.0 发布以 `package.json` 的 Bun/WXT 命令和上述目录契约为准，不能直接把旧工作流成功视为当前发布验证。

## 0.7.0 验证记录

截至 2026-07-27，0.7.0 已完成：

- Vitest `97/97`；
- 类型检查和格式检查通过；
- lint 为 0 error、18 warning；
- Chrome MV3、Edge MV3、Firefox MV2 构建通过；
- 分发目录为 `dist/BossHelper-v0.7.0/{Chrome,Edge,Firefox}`。

这些结果是发布时记录，不替代当前分支重新运行验证。

## 真人页面验收

发布前应在已登录 BOSS 推荐页和搜索页确认：

1. 浏览器实际加载的扩展版本与待发布版本一致。
2. 工作台能读取当前岗位，三步导航和响应式布局正常。
3. 明确不匹配、无法判断和配置错误分别进入排除、待复核和错误。
4. 修改设置后旧结果显示待更新且投递不可用，重新筛选后恢复。
5. 人工复核在刷新后保留，并在重新筛选或指纹变化后失效。
6. 投递确认、倒计时、暂停、复核后继续和分页符合状态机；避免在非测试账号上做不可逆投递。

0.7.0 的自动化与构建验证已经完成，但已登录真人页面验收尚未完成：此前受控浏览器页面变为空白，且无法确认实际加载的扩展版本。后续文档或报告必须保留这一边界，不能用静态测试替代。

## 提交检查

```powershell
git status --short
git diff --check
git diff --stat
```

只暂存本次相关文件。`artifacts/**`、本地构建目录和用户现有无关改动不得混入提交。
