# BossHelper Project Documentation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立精简、准确、适合用户与新 Codex 对话快速上手的 0.7.0 项目文档。

**Architecture:** README 作为用户入口，AGENTS 作为对话入口，架构、开发和隐私说明各自独立。所有内容以当前源码、构建配置和已执行验证为准。

**Tech Stack:** Markdown、WXT、Vue 3、TypeScript、Bun、Vitest

## Global Constraints

- 当前版本为 0.7.0。
- 保留严格硬条件筛选与 `pass | exclude | review | error` 四态语义。
- 不编辑 `.claude/skills/**`、`artifacts/**`、构建缓存或第三方文档。
- 自动化验证与已登录 BOSS 真人页面验收必须分开表述。
- 隐私说明只记录当前代码可验证的数据和网络行为。

---

### Task 1: 建立分层项目文档

**Files:**

- Create: `AGENTS.md`
- Create: `docs/ARCHITECTURE.md`
- Create: `docs/DEVELOPMENT.md`
- Modify: `README.md`
- Modify: `PRIVACY.md`

**Interfaces:**

- Consumes: `package.json`、`wxt.config.ts`、`src/domain/**`、`src/composables/useDeliveryRuntime.ts`
- Produces: 用户入口、对话入口、架构说明、开发流程和准确隐私政策

- [x] **Step 1:** 精简 README，保留产品、安装、三步工作流、开发入口和文档索引。
- [x] **Step 2:** 新增 AGENTS，记录项目快照、关键入口、命令、状态语义和修改边界。
- [x] **Step 3:** 新增架构与开发文档，记录模块、数据流、存储命名空间、构建和验收边界。
- [x] **Step 4:** 按当前外部请求、本地存储和权限重写隐私政策。

### Task 2: 文档一致性验证

**Files:**

- Verify: `README.md`
- Verify: `AGENTS.md`
- Verify: `docs/ARCHITECTURE.md`
- Verify: `docs/DEVELOPMENT.md`
- Verify: `PRIVACY.md`

**Interfaces:**

- Consumes: Task 1 的五份文档
- Produces: 无失效相对链接、无旧版本误述、无格式错误的文档集

- [x] **Step 1:** 用 PowerShell 解析五份文档的本地 Markdown 链接并确认目标存在。
- [x] **Step 2:** 搜索旧版本、旧缓存命名空间、Cookie 保存和日活统计等错误表述。
- [x] **Step 3:** 运行 `bun run fmt:check` 与 `git diff --check`。
- [x] **Step 4:** 审阅最终差异，只提交项目文档，不提交 `artifacts/**`。
