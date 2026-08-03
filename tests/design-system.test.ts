import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

const cssFiles = [
  'src/assets/main.css',
  'src/assets/ui/components.css',
  'src/assets/ui/tokens.css',
  'src/assets/ui/base.css',
  'src/assets/ui/shell.css',
  'src/assets/ui/task.css',
  'src/assets/ui/settings.css',
  'src/assets/ui/responsive.css',
]
const stylesheet = cssFiles.map((file) => readFileSync(file, 'utf8')).join('\n')
const app = readFileSync('src/App.vue', 'utf8')

describe('BossHelper fullscreen design system', () => {
  it('keeps the host click-through while the launcher and workspace stay interactive', () => {
    expect(stylesheet).toMatch(/:host\s*\{[\s\S]*?position:\s*fixed/)
    expect(stylesheet).toMatch(/:host\s*\{[\s\S]*?pointer-events:\s*none/)
    expect(stylesheet).toMatch(/\.bh-launcher\s*\{[\s\S]*?pointer-events:\s*auto/)
    expect(stylesheet).toMatch(/\.bh-workspace\s*\{[\s\S]*?pointer-events:\s*auto/)
    expect(app).toContain('aria-label="打开 BossHelper 工作台"')
    expect(app).toContain('aria-label="最小化工作台"')
  })

  it('uses the navy and cyan light-only token system without gradients', () => {
    expect(stylesheet).toContain('--bh-primary: #173b63')
    expect(stylesheet).toContain('--bh-accent: #0e7490')
    expect(stylesheet).toContain('--bh-canvas: #f4f7fb')
    expect(stylesheet).toContain('color-scheme: light')
    expect(stylesheet).not.toContain('prefers-color-scheme: dark')
    expect(stylesheet).not.toMatch(/linear-gradient|radial-gradient/)
    expect(app).not.toContain('>BH<')
    expect(app).toContain('bh-brand__mark')
  })

  it('uses one task flow, a 208px desktop sidebar and three-item compact navigation', () => {
    expect(stylesheet).toMatch(/\.bh-task-steps\s*\{[\s\S]*?grid-template-columns:\s*repeat\(3/)
    expect(stylesheet).toMatch(/\.bh-workspace-body\s*\{[\s\S]*?grid-template-columns:\s*13rem/)
    expect(stylesheet).toMatch(
      /@media \(max-width:\s*64rem\)[\s\S]*?\.bh-primary-nav\s*\{[\s\S]*?repeat\(3/,
    )
    expect(app.match(/data-app-nav/g)?.length).toBe(1)
  })

  it('keeps interactive controls on the 44px minimum target contract', () => {
    expect(stylesheet).toMatch(
      /#app-root :where\(button, \[role='button'\], input, select, textarea\)\s*\{[\s\S]*?min-block-size:\s*2\.75rem/,
    )
    expect(stylesheet).toMatch(/\.bh-primary-nav__item\s*\{[\s\S]*?min-block-size:\s*2\.75rem/)
  })

  it('keeps all production styling scoped away from the native BOSS page', () => {
    expect(stylesheet).not.toContain(':host-context')
    expect(stylesheet).not.toMatch(/(^|\n)body\s*\{/)
    expect(stylesheet).not.toContain('#header')
    expect(stylesheet).not.toContain('boss-helper-job-warp')
    expect(stylesheet).toContain('#app-root :where(h1, h2, h3)')
  })
})
