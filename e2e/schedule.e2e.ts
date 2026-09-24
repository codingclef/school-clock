import { expect, test } from '@playwright/test'

test('모바일 시간표의 입력·행 배치와 추가·수정·삭제', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '설정 열기' }).click()
  await page.getByRole('button', { name: '편집' }).click()

  const form = page.locator('.item-form')
  const formBox = await form.boundingBox()
  expect(formBox).not.toBeNull()
  await expect(form.locator('.time-field')).toHaveCount(2)
  for (const field of await form.locator('.time-field').all()) {
    await expect(field).toContainText('시간 선택')
    const box = await field.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(formBox!.x)
    expect(box!.x + box!.width).toBeLessThanOrEqual(formBox!.x + formBox!.width + 1)
  }

  const longName = '1교시 수학과 체험활동 프로젝트'
  await form.getByRole('textbox', { name: '이름' }).fill(longName)
  await form.getByLabel('시작').fill('09:00')
  await form.getByLabel('종료').fill('10:38')
  await form.getByRole('button', { name: '항목 추가' }).click()

  let row = page.locator('.item-row').filter({ hasText: longName })
  await expect(row.locator('time')).toHaveText('09:00–10:38')
  const summary = await row.locator('.item-summary').boundingBox()
  const time = await row.locator('time').boundingBox()
  const actions = await row.locator('.row-actions').boundingBox()
  expect(summary && time && actions).toBeTruthy()
  expect(Math.abs(summary!.y + summary!.height / 2 - (time!.y + time!.height / 2))).toBeLessThan(12)
  expect(summary!.x + summary!.width).toBeLessThanOrEqual(time!.x + 1)
  expect(time!.x + time!.width).toBeLessThanOrEqual(actions!.x + 1)
  expect(actions!.x + actions!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)

  await page.reload()
  await page.getByRole('button', { name: '설정 열기' }).click()
  await page.getByRole('button', { name: '편집' }).click()
  row = page.locator('.item-row').filter({ hasText: longName })
  await row.getByRole('button', { name: `${longName} 수정` }).click()
  await form.getByRole('textbox', { name: '이름' }).fill('1교시')
  await form.getByLabel('종료').fill('10:30')
  await form.getByRole('button', { name: '변경 저장' }).click()
  row = page.locator('.item-row').filter({ hasText: '1교시' })
  await expect(row.locator('time')).toHaveText('09:00–10:30')
  await row.getByRole('button', { name: '1교시 삭제' }).click()
  await expect(page.locator('.item-row')).toHaveCount(0)
})

test('시계 보기 방향이 새로고침 후 유지된다', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '가로 보기' }).click()
  await expect(page.locator('.clock-page')).toHaveClass(/view-landscape/)
  await page.reload()
  await expect(page.locator('.clock-page')).toHaveClass(/view-landscape/)
  await expect(page.getByRole('button', { name: '세로 보기' })).toBeVisible()
})
