import { expect, test } from '@playwright/test'

test('모바일 하루 시간표의 입력·행 배치와 추가·수정·삭제', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '설정 열기' }).click()
  await expect(page.locator('.app-version')).toContainText(/빌드 .* KST/)
  await page.getByRole('button', { name: '내 학교 열기' }).click()
  await page.getByRole('button', { name: '내 시간표 편집' }).click()
  await expect(page.getByRole('group', { name: '요일 선택' })).toHaveCount(0)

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
  await page.getByRole('button', { name: '내 학교 열기' }).click()
  await page.getByRole('button', { name: '내 시간표 편집' }).click()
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
  const switchButton = page.getByRole('button', { name: '가로 보기' })
  await expect(switchButton.locator('svg rect')).toHaveAttribute('width', '22')
  const buttonBox = await switchButton.boundingBox()
  expect(buttonBox?.width).toBe(44)
  expect(buttonBox?.height).toBe(44)
  expect(buttonBox!.x + buttonBox!.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  await page.getByRole('button', { name: '가로 보기' }).click()
  await expect(page.locator('.clock-page')).toHaveClass(/view-landscape/)
  await page.reload()
  await expect(page.locator('.clock-page')).toHaveClass(/view-landscape/)
  await expect(page.getByRole('button', { name: '세로 보기' })).toBeVisible()
})

test('시계 표시를 AM/PM과 24시간제로 바꾸고 저장한다', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-09-24T06:04:05Z') })
  await page.goto('/')
  await expect(page.locator('.clock-time')).toHaveText(/^03:04:\d{2}$/)
  await expect(page.locator('.meridiem')).toHaveText('PM')
  await page.getByRole('button', { name: '설정 열기' }).click()
  await page.getByLabel('시계 표시').selectOption('24h')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
  await page.getByRole('button', { name: '시계', exact: true }).click()
  await expect(page.locator('.clock-time')).toHaveText(/^15:04:\d{2}$/)
  await expect(page.locator('.meridiem')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.clock-time')).toHaveText(/^15:04:\d{2}$/)
})

test('기존 데이터를 옮긴 가로 시계에서 수업 정보와 카운트다운이 겹치지 않는다', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-09-24T01:30:00Z') })
  await page.addInitScript(() => {
    localStorage.setItem('school-clock-data', JSON.stringify({
      version: 1,
      settings: { activePresetId: 'test', theme: 'light', wakeLockEnabled: false, showRemainingTime: true, clockOrientation: 'landscape' },
      presets: [{ id: 'test', name: '테스트', schedules: {
        monday: [], tuesday: [], wednesday: [], thursday: [{ id: 'lesson', label: '1교시', type: 'class', startTime: '10:00', endTime: '11:00' }], friday: []
      } }]
    }))
  })
  await page.goto('/')
  for (const size of [page.viewportSize()!, { width: 844, height: 390 }]) {
    await page.setViewportSize(size)
    await expect(page.locator('.status-main')).toContainText('1교시')
    await expect(page.locator('.remaining')).toContainText('종료까지 30:00')
    const metrics = await page.evaluate(() => {
      const main = document.querySelector('.status-main')!
      const remaining = document.querySelector('.remaining')!
      const clock = document.querySelector('.clock-display')!
      const a = main.getBoundingClientRect()
      const b = remaining.getBoundingClientRect()
      const c = clock.getBoundingClientRect()
      const separate = (x: DOMRect, y: DOMRect) => x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top
      return { mainSize: parseFloat(getComputedStyle(main).fontSize), remainingSize: parseFloat(getComputedStyle(remaining).fontSize), noOverlap: separate(a, c) && separate(b, c) }
    })
    expect(metrics.mainSize).toBeGreaterThanOrEqual(24)
    expect(metrics.remainingSize).toBeGreaterThanOrEqual(20)
    expect(metrics.noOverlap).toBe(true)
  }
})

test('위아래 버튼으로 교시를 옮겨도 시간 칸이 유지된다', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('school-clock-data')!)
    data.presets[0].items = [
      { id: 'first', label: '1교시', type: 'class', startTime: '09:00', endTime: '09:50' },
      { id: 'lunch', label: '점심', type: 'break', startTime: '09:51', endTime: '10:10' },
      { id: 'second', label: '2교시', type: 'class', startTime: '10:11', endTime: '11:00' }
    ]
    localStorage.setItem('school-clock-data', JSON.stringify(data))
  })
  await page.reload()
  await page.getByRole('button', { name: '설정 열기' }).click()
  await page.getByRole('button', { name: '내 학교 열기' }).click()
  await page.getByRole('button', { name: '내 시간표 편집' }).click()
  await page.getByRole('button', { name: '순서 변경', exact: true }).click()
  await expect(page.getByRole('button', { name: '1교시 위로 이동' })).toBeDisabled()
  await expect(page.getByRole('button', { name: '2교시 아래로 이동' })).toBeDisabled()
  await page.getByRole('button', { name: '점심 아래로 이동' }).click()
  await expect(page.locator('.item-row strong')).toHaveText(['1교시', '2교시', '점심'])
  await expect(page.locator('.item-row time')).toHaveText(['09:00–09:50', '09:51–10:10', '10:11–11:00'])
  await page.getByRole('button', { name: '2교시 위로 이동' }).click()
  await expect(page.locator('.item-row strong')).toHaveText(['2교시', '1교시', '점심'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
  await page.reload()
  await page.getByRole('button', { name: '설정 열기' }).click()
  await page.getByRole('button', { name: '내 학교 열기' }).click()
  await page.getByRole('button', { name: '내 시간표 편집' }).click()
  await expect(page.locator('.item-row strong')).toHaveText(['2교시', '1교시', '점심'])
})

test('한글 제목을 그대로 저장하고 학교별 주간 세트를 직접 전환한다', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-09-29T00:00:00Z') })
  await page.goto('/')
  await page.getByRole('button', { name: '설정 열기' }).click()
  await expect(page.getByRole('heading', { name: '하루 시간표' })).toHaveCount(0)
  await page.getByRole('button', { name: '내 학교 열기' }).click()
  await page.getByRole('textbox', { name: '내 시간표 이름' }).fill('월요일')
  await page.getByRole('textbox', { name: '내 시간표 이름' }).press('Enter')
  await expect(page.getByRole('textbox', { name: '월요일 이름' })).toHaveValue('월요일')
  await page.reload()
  await page.getByRole('button', { name: '설정 열기' }).click()
  await page.getByRole('button', { name: '내 학교 열기' }).click()
  await expect(page.getByRole('textbox', { name: '월요일 이름' })).toHaveValue('월요일')
  await page.getByLabel('학교 이름').fill('A학교')
  await page.getByRole('heading', { name: '하루 시간표' }).click()
  await page.getByRole('textbox', { name: '월요일 이름' }).fill('45분')
  await page.getByRole('heading', { name: 'A학교' }).click()
  await page.getByRole('button', { name: '45분 편집' }).click()
  await page.getByRole('textbox', { name: '이름' }).fill('1교시')
  await page.getByLabel('시작').fill('09:00')
  await page.getByLabel('종료').fill('09:45')
  await page.getByRole('button', { name: '항목 추가' }).click()
  await page.getByRole('button', { name: 'A학교', exact: true }).click()
  await page.getByRole('button', { name: '+ 하루 시간표 만들기' }).click()
  await page.getByRole('button', { name: 'A학교', exact: true }).click()
  await page.getByRole('textbox', { name: '새 하루 시간표 이름' }).fill('40분')
  await page.getByRole('heading', { name: 'A학교' }).click()
  await page.getByRole('button', { name: '40분 편집' }).click()
  await page.getByRole('textbox', { name: '이름' }).fill('단축')
  await page.getByLabel('시작').fill('09:00')
  await page.getByLabel('종료').fill('09:40')
  await page.getByRole('button', { name: '항목 추가' }).click()
  await page.getByRole('button', { name: 'A학교', exact: true }).click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)

  await page.getByRole('button', { name: '기본 세트 요일 배치' }).click()
  await expect(page.getByLabel('월요일 하루 시간표')).toHaveValue(await page.getByLabel('화요일 하루 시간표').inputValue())
  await page.getByLabel('목요일 하루 시간표').selectOption({ label: '40분' })
  await page.getByLabel('금요일 하루 시간표').selectOption({ label: '40분' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
  await page.getByRole('button', { name: 'A학교', exact: true }).click()
  await page.getByRole('button', { name: '설정', exact: true }).click()
  await page.getByRole('button', { name: '시계', exact: true }).click()
  await expect(page.locator('.status-main')).toContainText('1교시')
  await expect(page.locator('.plan-context')).toContainText('A학교 · 기본 세트 · 45분')

  await page.getByRole('button', { name: '설정 열기' }).click()
  await page.getByRole('button', { name: 'A학교 열기' }).click()
  await page.getByRole('button', { name: '+ 주간 세트 만들기' }).click()
  await page.getByLabel('세트 이름').fill('단축 주')
  await page.getByLabel('월요일 하루 시간표').selectOption({ label: '40분' })
  await page.getByLabel('화요일 하루 시간표').selectOption({ label: '40분' })
  await page.getByLabel('수요일 하루 시간표').selectOption({ label: '40분' })
  await page.getByRole('button', { name: 'A학교', exact: true }).click()
  await expect(page.getByLabel('시간표 적용 방식')).toHaveCount(0)
  await page.getByLabel('현재 사용할 주간 세트').selectOption({ label: '단축 주' })
  await page.getByRole('button', { name: '설정', exact: true }).click()
  await page.getByRole('button', { name: '시계', exact: true }).click()
  await expect(page.locator('.status-main')).toContainText('단축')
  await expect(page.locator('.plan-context')).toContainText('A학교 · 단축 주 · 40분')
  await page.reload()
  await expect(page.locator('.plan-context')).toContainText('A학교 · 단축 주 · 40분')

  await page.getByRole('button', { name: '설정 열기' }).click()
  await page.getByRole('button', { name: '+ 학교 만들기' }).click()
  await page.getByLabel('학교 이름').fill('B학교')
  await page.getByRole('heading', { name: '하루 시간표' }).click()
  await page.getByRole('button', { name: '설정', exact: true }).click()
  await page.getByRole('button', { name: '시계', exact: true }).click()
  await expect(page.locator('.plan-context')).toContainText('B학교')
  await page.getByRole('button', { name: '설정 열기' }).click()
  await page.getByRole('button', { name: 'A학교 열기' }).click()
  await page.getByRole('button', { name: '설정', exact: true }).click()
  await page.getByRole('button', { name: '시계', exact: true }).click()
  await expect(page.locator('.plan-context')).toContainText('A학교 · 단축 주 · 40분')
})
