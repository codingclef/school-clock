import { expect, test, type Page } from '@playwright/test'

async function expectReadableOptions(page: Page, selectCount: number) {
  const styles = await page.locator('select:visible').evaluateAll(selects => selects.map(select =>
    [...(select as HTMLSelectElement).options].map(option => {
      const { color, backgroundColor } = getComputedStyle(option)
      return { color, backgroundColor }
    })
  ))
  expect(styles).toHaveLength(selectCount)
  const luminance = (color: string) => {
    const channels = color.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? []
    expect(channels).toHaveLength(3)
    const [r, g, b] = channels.map(value => {
      const channel = value / 255
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  for (const options of styles) for (const { color, backgroundColor } of options) {
    expect(backgroundColor).not.toBe('rgba(0, 0, 0, 0)')
    const foreground = luminance(color)
    const background = luminance(backgroundColor)
    expect((Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05)).toBeGreaterThanOrEqual(4.5)
  }
}

test('PC에서 모든 기본 드롭다운 옵션이 다크·라이트 모드에 읽힌다', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, isMobile: false, baseURL: 'http://127.0.0.1:4173' })
  await page.goto('/')
  await page.getByRole('button', { name: '설정 열기' }).click()
  await page.getByRole('tab', { name: '앱 설정' }).click()
  await page.getByLabel('테마').selectOption('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expectReadableOptions(page, 2) // 테마, 시간 형식

  await page.getByRole('tab', { name: '시간표' }).click()
  await page.getByRole('button', { name: '기본 세트 요일 배치' }).click()
  await expectReadableOptions(page, 5) // 월~금

  await page.getByRole('button', { name: '설정', exact: true }).click()
  await page.getByRole('button', { name: '내 시간표 편집' }).click()
  await page.getByRole('button', { name: '＋ 학교 추가' }).click()
  await page.getByRole('textbox', { name: '새 학교 이름' }).fill('A학교')
  await page.getByRole('button', { name: '추가', exact: true }).click()
  await expectReadableOptions(page, 1) // 학교

  await page.getByRole('button', { name: '설정', exact: true }).click()
  await page.getByRole('tab', { name: '앱 설정' }).click()
  await page.getByLabel('테마').selectOption('light')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expectReadableOptions(page, 2)
  await page.close()
})
