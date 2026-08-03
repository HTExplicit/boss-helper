<script lang="ts" setup>
const projectLinks = [
  { label: '源代码', href: 'https://github.com/HTExplicit/boss-helper' },
  { label: '问题反馈', href: 'https://github.com/HTExplicit/boss-helper/issues' },
  { label: '版本发布', href: 'https://github.com/HTExplicit/boss-helper/releases' },
  {
    label: '隐私政策',
    href: 'https://github.com/HTExplicit/boss-helper/blob/main/PRIVACY.md',
  },
] as const
</script>

<template>
  <div class="bh-stack">
    <section class="bh-confirmation">
      <strong class="bh-confirmation__title">BossHelper 0.7.0 完全免费且开源</strong>
      <p>本项目不出售授权。如果你曾为扩展本体付费，请向付款渠道申请退款并举报相关页面。</p>
    </section>

    <section class="bh-section">
      <header class="bh-section__header">
        <span class="bh-brand__mark" aria-hidden="true">BH</span>
        <div>
          <h2 class="bh-section__title">项目与维护</h2>
          <p class="bh-section__description">
            BossHelper 是注入 BOSS 直聘网页的求职辅助扩展，提供严格筛选、人工复核和可暂停投递。
          </p>
        </div>
      </header>
      <div class="bh-section__body bh-stack">
        <dl class="bh-rule-grid">
          <div class="bh-fact">
            <dt>当前维护</dt>
            <dd>
              <a href="https://github.com/HTExplicit" target="_blank" rel="noopener noreferrer">
                <strong>HTExplicit</strong>
              </a>
            </dd>
          </div>
          <div class="bh-fact">
            <dt>原作者</dt>
            <dd>
              <a href="https://github.com/Ocyss" target="_blank" rel="noopener noreferrer">
                <strong>Ocyss_04</strong>
              </a>
            </dd>
          </div>
          <div class="bh-fact">
            <dt>开源许可</dt>
            <dd><strong>MIT License</strong></dd>
          </div>
        </dl>
        <nav class="bh-cluster" aria-label="项目链接">
          <a
            v-for="link in projectLinks"
            :key="link.href"
            class="bh-button"
            :href="link.href"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ link.label }}
          </a>
        </nav>
      </div>
    </section>

    <section class="bh-section">
      <header class="bh-section__header">
        <span class="bh-step-marker" aria-hidden="true">谢</span>
        <div>
          <h2 class="bh-section__title">开源致谢</h2>
          <p class="bh-section__description">感谢上游项目与所有参与代码、测试和反馈的贡献者。</p>
        </div>
      </header>
      <div class="bh-section__body bh-stack">
        <div class="bh-cluster">
          <a
            class="bh-button"
            href="https://github.com/Ocyss/boss-helper"
            target="_blank"
            rel="noopener noreferrer"
          >
            上游仓库
          </a>
          <a
            class="bh-button"
            href="https://github.com/yangfeng20"
            target="_blank"
            rel="noopener noreferrer"
          >
            yangfeng20
          </a>
          <a
            class="bh-button"
            href="https://github.com/engvuchen"
            target="_blank"
            rel="noopener noreferrer"
          >
            engvuchen
          </a>
        </div>
        <details class="bh-rule-group">
          <summary>支持项目维护</summary>
          <div class="bh-stack">
            <p class="bh-muted">赞赏完全自愿，不影响任何功能或更新。</p>
            <img
              src="https://qiu-config.oss-cn-beijing.aliyuncs.com/reward.png"
              alt="项目维护者的赞赏码"
              width="280"
              height="280"
              loading="lazy"
            />
          </div>
        </details>
      </div>
    </section>
  </div>
</template>
