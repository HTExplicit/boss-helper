import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const viewports = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
] as const

const scenarios = ['empty', 'config', 'review', 'running', 'error', 'settings', 'ai'] as const

async function openScenario(page: Page, scenario: (typeof scenarios)[number]): Promise<void> {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await page.goto(`/preview/?scenario=${scenario}`)
  await expect(page.locator('.bh-workspace')).toBeVisible()
  if (scenario === 'settings') {
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await expect(page.locator('[data-task-view="settings"]')).toBeVisible()
  }
  if (scenario === 'ai') {
    await expect(page.locator('.bh-ai-record')).toBeVisible()
  }
}

for (const viewport of viewports) {
  for (const scenario of scenarios) {
    test(`${scenario} at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await openScenario(page, scenario)

      const overflow = await page.locator('.bh-workspace-main').evaluate((element) => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      }))
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1)

      const results = await new AxeBuilder({ page }).analyze()
      const blocking = results.violations.filter((item) =>
        ['serious', 'critical'].includes(item.impact ?? ''),
      )
      expect(blocking, blocking.map((item) => `${item.id}: ${item.help}`).join('\n')).toEqual([])

      await page.screenshot({
        path: `artifacts/ui/${scenario}-${viewport.width}x${viewport.height}.png`,
        fullPage: true,
        animations: 'disabled',
      })
    })
  }
}

test('keyboard navigation, focus restoration and reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openScenario(page, 'config')

  const settingsNavigation = page.getByRole('button', { name: '设置', exact: true })
  await settingsNavigation.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-task-view="settings"]')).toBeVisible()

  await page.getByRole('button', { name: '最小化工作台' }).click()
  const launcher = page.getByRole('button', { name: '打开 BossHelper 工作台' })
  await expect(launcher).toBeFocused()
  await launcher.press('Enter')
  await expect(page.locator('.bh-workspace')).toBeFocused()

  const minimumTargets = await page
    .locator('.bh-workspace button:visible')
    .evaluateAll((buttons) =>
      buttons.map((button) =>
        Math.min(button.getBoundingClientRect().width, button.getBoundingClientRect().height),
      ),
    )
  expect(minimumTargets.every((size) => size >= 43.5)).toBe(true)

  const motion = await page.locator('.bh-workspace').evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      animationDuration: style.animationDuration,
      transitionDuration: style.transitionDuration,
    }
  })
  expect(['0s', '0.00001s', '1e-05s']).toContain(motion.animationDuration)
  expect(['0s', '0.00001s', '1e-05s']).toContain(motion.transitionDuration)
})
