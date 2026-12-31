import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright'

const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const legacyRoutePhoto = 'data:image/png;base64,ROUTEIMAGE123456'

async function startServer(t) {
  const directory = await mkdtemp(join(tmpdir(), 'invitation-'))
  const password = randomUUID()
  const port = String(20000 + Math.floor(Math.random() * 30000))
  const origin = 'http://127.0.0.1:' + port
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', port], {
    env: { ...process.env, ADMIN_PASSWORD: password, DATA_DIR: directory }, stdio: 'inherit'
  })
  t.after(async () => {
    if (server.exitCode === null) {
      const closed = once(server, 'exit')
      server.kill()
      await closed
    }
    await rm(directory, { recursive: true, force: true })
  })
  const api = origin + '/api/admin'
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) assert.fail('Máy chủ không khởi động được')
    if (await fetch(api).catch(() => null)) break
    await sleep(100)
  }
  return { origin, api, password }
}

async function checkInvitationLayout(root, label, desktop = false, campus = false) {
  const frame = await root.evaluate(async el => {
    await document.fonts.ready
    const bounds = node => {
      const { left, right, top, bottom, width, height } = node.getBoundingClientRect()
      return { left, right, top, bottom, width, height }
    }
    const poster = el.querySelector('.collage')
    const image = poster.querySelector('img')
    const name = poster.querySelector('.guest-name')
    const posterPane = el.querySelector('.posterPane')
    const letterPane = el.querySelector('.letterPane')
    const message = el.querySelector('.message')
    const meeting = el.querySelector('.meeting')
    const sheet = meeting.querySelector('.noteSheet')
    const sheetStyle = getComputedStyle(sheet)
    const petalsLayer = el.querySelector('.petals')
    const previous = poster.style.transform
    poster.style.transform = 'none'
    const imageRect = image.getBoundingClientRect()
    const nameRect = name.getBoundingClientRect()
    poster.style.transform = previous
    return {
      overflow: el.scrollWidth - el.clientWidth,
      paper: bounds(el),
      poster: bounds(poster),
      wishesShortcut: bounds(el.querySelector('.wishes-shortcut')),
      posterPane: bounds(posterPane),
      letterPane: bounds(letterPane),
      message: bounds(message),
      meeting: bounds(meeting),
      ratio: imageRect.width / imageRect.height,
      nameX: (nameRect.left + nameRect.width / 2 - imageRect.left) / imageRect.width,
      nameY: (nameRect.top + nameRect.height / 2 - imageRect.top) / imageRect.height,
      posterShadow: getComputedStyle(poster).boxShadow,
      notebookMargin: sheetStyle.borderLeftStyle === 'solid' && parseFloat(sheetStyle.borderLeftWidth) > 0
        && sheetStyle.borderLeftColor !== 'rgba(0, 0, 0, 0)',
      petalCount: el.querySelectorAll('.petal').length,
      petalAria: petalsLayer.getAttribute('aria-hidden'),
      petalPointer: getComputedStyle(petalsLayer).pointerEvents,
      hasSupper: el.querySelectorAll('.supper').length,
      hasCampus: el.querySelectorAll('.campus-guide,.walk,.campus-recap').length,
      routeImages: [...el.querySelectorAll('img[src*="campus-guide"]')].filter(img => !img.getAttribute('src').includes('so-do')).length,
      soDo: el.querySelectorAll('img[src*="so-do"]').length,
      placeMap: el.querySelectorAll('.place-map').length,
      sectionOrder: [...el.querySelectorAll('.wishes,.place-map,.nearby')].map(n => n.className.split(' ')[0]),
      wishes: el.querySelectorAll('.wishes').length,
      hasPolaroid: Boolean(el.querySelector('.polaroid')),
    }
  })
  assert.ok(frame.overflow <= 1, label + ': thiệp không tràn ngang')
  assert.ok(frame.poster.left >= frame.paper.left && frame.poster.right <= frame.paper.right, label + ': ảnh nằm trong thiệp')
  assert.ok(Math.abs(frame.ratio - 1414 / 2000) < 0.002, label + ': ảnh thiệp giữ đúng tỷ lệ')
  assert.ok(Math.abs(frame.nameX - 0.49) < 0.003, label + ': tên khách đúng vị trí ngang')
  assert.ok(Math.abs(frame.nameY - 0.634) < 0.003, label + ': tên khách đúng vị trí dọc')
  assert.notEqual(frame.posterShadow, 'none', label + ': ảnh thiệp có bóng đổ')
  assert.ok(frame.notebookMargin, label + ': lịch hẹn có đường kẻ lề')
  assert.equal(frame.hasSupper, 0, label + ': không còn phần tiệc tối')
  assert.equal(frame.hasCampus, 0, label + ': không còn trình chiếu ảnh đường đi')
  assert.equal(frame.routeImages, 0, label + ': không tải ảnh lộ trình cũ')
  assert.equal(frame.wishes, 1, label + ': có bảng lời chúc chung')
  assert.equal(frame.petalCount, 24, label + ': có 24 bông hoa trang trí')
  assert.equal(frame.placeMap, campus ? 1 : 0, label + ': bản đồ chỉ hiện ở trường HCMUTE')
  assert.equal(frame.soDo, campus ? 1 : 0, label + ': sơ đồ so-do chỉ hiện ở trường HCMUTE')
  assert.ok(frame.sectionOrder.indexOf('wishes') >= 0 && (frame.sectionOrder.indexOf('nearby') < 0 || frame.sectionOrder.indexOf('wishes') < frame.sectionOrder.indexOf('nearby')), label + ': bảng lời chúc trước mục quanh trường')
  assert.equal(frame.petalAria, 'true', label + ': lớp hoa ẩn với trình đọc màn hình')
  assert.equal(frame.petalPointer, 'none', label + ': lớp hoa không chặn thao tác')
  if (desktop) {
    assert.ok(frame.posterPane.right <= frame.letterPane.left + 1, label + ': ảnh và thư nằm cạnh nhau theo chiều ngang')
    const ratio = frame.posterPane.width / (frame.posterPane.width + frame.letterPane.width)
    assert.ok(ratio > 0.45 && ratio < 0.51, label + ': chia cột khoảng 48/52')
    assert.ok(frame.meeting.left >= frame.letterPane.left - 1 && frame.meeting.right <= frame.letterPane.right + 1,
      label + ': lịch hẹn nằm trong cột phải')
    assert.ok(frame.message.bottom <= frame.meeting.top + 1, label + ': thư nằm trên lịch hẹn trong cột phải')
  } else {
    assert.ok(frame.wishesShortcut.bottom <= frame.poster.top, label + ': nút bảng lời chúc nằm trên mặt thiệp')
    assert.ok(frame.letterPane.top >= frame.posterPane.bottom - 1, label + ': màn hẹp xếp một cột')
  }
  return frame
}

// Public views start behind the envelope: click "Mở thiệp" (retrying until
// hydration catches up) until it unmounts. Idempotent once opened.
async function openEnvelope(page) {
  const button = page.getByRole('button', { name: 'Mở thiệp', exact: true })
  for (let attempt = 0; attempt < 8; attempt++) {
    if (await button.count() === 0) return true
    await button.click().catch(() => {})
    for (let i = 0; i < 12 && await button.count() > 0; i++) await page.waitForTimeout(100)
  }
  return await button.count() === 0
}

async function assertGreetingFocused(page, greeting) {
  await page.waitForFunction((name) => {
    const h = [...document.querySelectorAll('h2')].find(el => el.textContent === name)
    return !!h && document.activeElement === h
  }, greeting, { timeout: 5000 })
}

async function createPosterChecks(browser, page, origin, linkA, longName) {
  assert.equal(await page.getByRole('link', { name: 'Tiệc tối' }).count(), 0)
  assert.equal(await page.getByText('Tiệc tối').count(), 0)
  assert.equal(await page.locator('#tiec-toi').count(), 0)
  assert.equal(await page.getByText('Ảnh chỉ đường').count(), 0)
  for (const label of ['Ảnh cổng vào', 'Ảnh mốc 1', 'Ảnh hội trường', 'Giờ hẹn ăn tối']) {
    assert.equal(await page.getByLabel(label, { exact: true }).count(), 0, 'Không còn ô ' + label)
  }
  await page.getByLabel(/Chỉ dẫn chữ/).waitFor()
  await page.getByLabel('Ngày lễ (trên thiệp)', { exact: true }).fill('2027-07-09')
  await page.getByLabel('Giờ bắt đầu lễ (trên thiệp)', { exact: true }).fill('08:45')
  await page.getByLabel('Giờ kết thúc lễ (không bắt buộc)', { exact: true }).fill('10:20')
  await page.getByLabel('Giờ hẹn', { exact: true }).fill('11:25')
  await page.getByLabel('Địa điểm gặp', { exact: true }).fill('Sân trước hội trường')
  await page.getByRole('button', { name: 'Thêm địa điểm' }).click()
  await page.getByLabel('Tên địa điểm', { exact: true }).fill('Ghế đá dưới sân')
  await page.getByRole('button', { name: 'Xem trước thông tin lễ' }).click()
  const dialog = page.locator('dialog[open]')
  await dialog.getByText('Chế độ xem trước: bảng lời chúc').waitFor()
  assert.equal(await dialog.locator('.wish-form').count(), 0, 'Xem trước không mở form gửi lời chúc')
  assert.equal(await dialog.locator('.wishes-open').count(), 0, 'Xem trước không có nút gửi lời chúc')
  assert.equal(await dialog.getByRole('button', { name: 'Mở thiệp', exact: true }).count(), 0, 'Xem trước mở thẳng, không qua phong bì')
  assert.equal(await dialog.locator('audio').count(), 0, 'Xem trước không phát nhạc')
  assert.ok(await dialog.locator('[data-chapter=schedule]').isVisible(), 'Xem trước thấy lịch hẹn ngay')
  assert.match(await dialog.locator('[data-chapter=schedule]').textContent(), /09\/07\/2027/)
  assert.match(await dialog.locator('[data-chapter=schedule]').textContent(), /08:45 AM[\s\S]*10:20 AM/)
  assert.match(await dialog.locator('[data-chapter=schedule]').textContent(), /11:25 AM/)
  assert.match(await dialog.locator('.poster-time').textContent(), /08:45 AM[\s\S]*10:20 AM/)
  assert.equal((await (await fetch(origin + '/api/wishes')).json()).wishes.length, 0,
    'Xem trước không đăng lời chúc thật')
  await page.getByRole('button', { name: 'Đóng xem trước' }).click()
  await page.getByRole('button', { name: 'Lưu thông tin lễ' }).click()
  await page.getByText('Đã cập nhật thông tin trên các thiệp.').first().waitFor()
  await page.reload()
  await page.getByLabel('Ngày lễ (trên thiệp)', { exact: true }).waitFor()
  assert.equal(await page.getByLabel('Ngày lễ (trên thiệp)', { exact: true }).inputValue(), '2027-07-09')
  assert.equal(await page.getByLabel('Giờ bắt đầu lễ (trên thiệp)', { exact: true }).inputValue(), '08:45')
  assert.equal(await page.getByLabel('Giờ kết thúc lễ (không bắt buộc)', { exact: true }).inputValue(), '10:20')
  assert.equal(await page.getByLabel('Giờ hẹn', { exact: true }).inputValue(), '11:25')
  assert.equal(await page.getByLabel(/Chỉ dẫn chữ/).inputValue(), 'Đi thẳng\nRẽ phải')

  const publicContext = await browser.newContext({ viewport: { width: 360, height: 800 }, reducedMotion: 'reduce' })
  try {
    const updatedInvitation = await publicContext.newPage()
    updatedInvitation.setDefaultTimeout(5000)
    await updatedInvitation.goto(linkA, { waitUntil: 'load', timeout: 8000 })
    assert.ok(await openEnvelope(updatedInvitation), 'Mở được thiệp công khai bằng nút Mở thiệp')
    const posterDate = updatedInvitation.locator('.collage .poster-date')
    const posterTime = updatedInvitation.locator('.collage .poster-time')
    await posterDate.waitFor({ state: 'visible' })
    await posterTime.waitFor({ state: 'visible' })
    assert.match(await posterDate.textContent(), /\b09\/07\/2027\b/)
    const time = await posterTime.textContent()
    assert.match(time, /08:45 AM[\s\S]*10:20 AM/)
    assert.doesNotMatch(time, /11:25/)
    assert.ok(await posterTime.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Giờ trên poster không bị cắt')
    const schedule = updatedInvitation.locator('[data-chapter=schedule]')
    assert.match(await schedule.textContent(), /11:25 AM/)
    const scheduleDate = schedule.locator('.dateLine')
    await scheduleDate.waitFor()
    assert.equal((await scheduleDate.textContent()).trim(), '09/07/2027')
    const headingBox = await schedule.locator('h2').boundingBox()
    const dateBox = await scheduleDate.boundingBox()
    assert.ok(dateBox.y >= headingBox.y + headingBox.height - 1, 'Ngày nằm sau tiêu đề hẹn gặp')
    const meetingSpot = schedule.locator('.details > div').filter({
      has: updatedInvitation.getByText('Địa điểm gặp', { exact: true }),
    })
    assert.equal(await meetingSpot.locator('dd').textContent(), 'Sân trước hội trường')
    assert.match(await schedule.textContent(), /Đi thẳng[\s\S]*Rẽ phải/)
    assert.equal(await updatedInvitation.locator('.walk,.campus-guide,.supper').count(), 0)
    assert.equal(await updatedInvitation.locator('.nearby h3').count(), 1)
    assert.equal(await updatedInvitation.locator('.nearby h3').textContent(), 'Ghế đá dưới sân')
    const maps = new URL(await schedule.locator('a.button').getAttribute('href'))
    assert.equal(maps.hostname, 'maps.google.com')
    await updatedInvitation.locator('.copy').click()
    await updatedInvitation.locator('.status').filter({ hasText: /Đã sao chép địa chỉ|bôi đen địa chỉ/ }).waitFor()
  } finally {
    await publicContext.close()
  }

  await page.getByLabel(/Người mời mặc định/).waitFor()
  await page.getByLabel(/Người gửi/).waitFor()
  const previewSender = 'Người Gửi Xem Trước'
  await page.locator('#guest-editor input:not([type=file])').first().fill(longName)
  await page.getByLabel(/Người gửi/).fill(previewSender)
  const previewGuest = page.locator('#guest-editor .guest-name')
  await previewGuest.filter({ hasText: longName }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert.ok(await previewGuest.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  await page.getByRole('button', { name: 'Xem trước thiệp', exact: true }).click()
  const guestDialog = page.locator('dialog[open]')
  assert.equal(await guestDialog.getByRole('button', { name: 'Mở thiệp', exact: true }).count(), 0, 'Xem trước thiệp không qua phong bì')
  assert.equal(await guestDialog.locator('audio').count(), 0, 'Xem trước thiệp không có nhạc')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await checkInvitationLayout(guestDialog.locator('article.paper'), 'Hộp xem trước trên mobile')
  assert.ok(await guestDialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1
    && el.getBoundingClientRect().width <= innerWidth))
  await page.setViewportSize({ width: 1280, height: 900 })
  assert.ok(Math.abs((await guestDialog.boundingBox()).width - 390) <= 1, 'Hộp xem trước giữ chiều rộng 390px')
  await checkInvitationLayout(guestDialog.locator('article.paper'), 'Hộp xem trước 390px trên desktop')
  assert.ok(await guestDialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  assert.equal(await guestDialog.locator('.signature').textContent(), previewSender, 'Xem trước thiệp hiển thị người gửi riêng')
  await page.getByRole('button', { name: 'Đóng xem trước' }).click()
  await page.getByLabel(/Người gửi/).fill('')
  await page.getByRole('button', { name: 'Xem trước thiệp', exact: true }).click()
  const fallbackDialog = page.locator('dialog[open]')
  assert.equal(await fallbackDialog.locator('.signature').textContent(), 'Lâm', 'Xóa người gửi trong xem trước trở về người mời mặc định')
  await page.getByRole('button', { name: 'Đóng xem trước' }).click()
  await page.getByLabel(/Người gửi/).fill(previewSender)
  await page.setViewportSize({ width: 360, height: 800 })
  await page.getByRole('button', { name: 'Tạo liên kết', exact: true }).click()
  await page.locator('#guest-editor input:not([type=file])').first().waitFor()
  await page.waitForFunction(() => document.querySelector('#guest-editor input').value === '', null, { timeout: 5000 })
  await page.getByRole('button', { name: 'Sửa', exact: true }).first().click()
  await page.waitForFunction(() => [...document.querySelectorAll('#guest-editor input')].some(el => el.value === 'Sender A XYZ'), null, { timeout: 5000 })
  assert.equal(await page.getByLabel(/Người gửi/).inputValue(), 'Sender A XYZ')
  await page.getByLabel(/Người gửi/).fill('Sender Dirty XYZ')
  let dirtyDialog = false
  page.once('dialog', async dialog => { dirtyDialog = true; await dialog.accept() })
  await page.getByRole('button', { name: 'Sửa', exact: true }).nth(1).click()
  for (let i = 0; i < 20 && !dirtyDialog; i++) await sleep(50)
  assert.ok(dirtyDialog, 'Đổi người gửi làm bẩn bản nháp và phải hỏi trước khi bỏ')
  await page.waitForFunction(() => [...document.querySelectorAll('#guest-editor input')].some(el => el.value === 'Sender B XYZ'), null, { timeout: 5000 })
  assert.equal(await page.getByLabel(/Người gửi/).inputValue(), 'Sender B XYZ')
  return longName
}

test('Quản lý thiệp, bố cục ngang, bảng lời chúc và thu hồi liên kết', async t => {
  const { origin, api, password } = await startServer(t)
  assert.equal((await fetch(api)).status, 401)
  let cookie = ''
  async function post(body, status = 200) {
    const res = await fetch(api, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json()
    assert.equal(res.status, status, data.error)
    if (body.action === 'login') cookie = res.headers.get('set-cookie').split(';')[0]
    return data
  }
  const initial = await post({ action: 'login', password })
  assert.deepEqual(initial.wishes, [])
  const event = {
    ...initial.event, host: 'Lâm', school: 'Trường Đại học Khoa học và Công nghệ Thành phố Hồ Chí Minh',
    date: '2027-06-20', ceremony: '08:00', meeting: '10:30', gate: 'Cổng chính', spot: 'Sân',
    address: 'Phố Viên', directions: 'Đi thẳng\nRẽ phải', mapUrl: 'https://maps.google.com/'
  }
  const legacyDinner = { venue: 'Quán Cũ', time: '18:30', address: '1 Đường Cũ', mapUrl: '', note: 'Lời cũ' }
  await post({ action: 'event', event: { ...event, places: [{ kind: 'food', name: 'A', mapUrl: 'javascript:alert(1)' }] } }, 400)
  for (const invalid of [
    { ceremony: '', ceremonyEnd: '09:00' },
    { ceremonyEnd: '07:59' },
    { ceremonyEnd: '08:00' },
    { ceremonyEnd: '24:00' },
    { ceremonyEnd: '9:00' },
  ]) {
    await post({ action: 'event', event: { ...event, ...invalid } }, 400)
  }
  const blankEnd = await post({ action: 'event', event: { ...event, ceremonyEnd: '' } })
  assert.equal(blankEnd.event.ceremonyEnd, '')
  const legacyPhoto = { gatePhoto: legacyRoutePhoto, stopPhotos: [legacyRoutePhoto], hallPhoto: legacyRoutePhoto }
  const savedLegacy = await post({ action: 'event', event: { ...event, ...legacyPhoto, dinner: legacyDinner } })
  assert.deepEqual(savedLegacy.event.dinner, legacyDinner)

  const add = (note, sender) => post({ action: 'save', guest: { id: '', name: 'An', photo: note === 'FIRST_PRIVATE' ? tinyPng : '', note, ...(sender === undefined ? {} : { sender }) } })
  await add('FIRST_PRIVATE', 'Sender A XYZ')
  const { guests: [a, b] } = await add('SECOND_PRIVATE', 'Sender B XYZ')
  assert.equal(a.sender, 'Sender A XYZ')
  assert.equal(b.sender, 'Sender B XYZ')
  assert.notEqual(a.token, b.token)
  const link = g => origin + '/moi/' + g.token
  const response = await fetch(link(a))
  assert.match(response.headers.get('cache-control'), /no-store/)
  const html = await response.text()
  assert.match(html, /FIRST_PRIVATE/)
  assert.match(html, /class="signature">Sender A XYZ</)
  assert.ok(!html.includes('Sender B XYZ') && !html.includes('SECOND_PRIVATE') && !html.includes(b.token))
  const htmlB = await (await fetch(link(b))).text()
  assert.match(htmlB, /class="signature">Sender B XYZ</)
  assert.ok(!htmlB.includes('Sender A XYZ'))
  assert.ok(!html.includes('Quán Cũ') && !html.includes('Lời cũ'), 'Không lộ dữ liệu tiệc tối cũ')
  assert.ok(!html.includes('campus-guide'), 'Không tải ảnh lộ trình cũ')
  assert.ok(!html.includes('ROUTEIMAGE') && !html.includes(legacyRoutePhoto), 'Không nhúng ảnh lộ trình cũ')
  assert.ok(html.includes(tinyPng), 'Vẫn giữ ảnh kỷ niệm của khách')
  assert.ok(!html.includes('Tiệc tối') && !html.includes('supper'))
  await post({ action: 'event', event: { ...event, meeting: '11:15' } })
  for (const guest of [a, b]) assert.match(await (await fetch(link(guest))).text(), /11:15 AM/)
  await post({ action: 'event', event: { ...event, ...legacyPhoto, dinner: legacyDinner } })

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 }, reducedMotion: 'reduce' })
    const errors = []
    page.setDefaultTimeout(5000)
    page.on('pageerror', e => errors.push(e.message))
    for (const path of [link(a), origin, origin + '/admin']) {
      await page.goto(path, { waitUntil: 'load', timeout: 8000 })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path)
      if (path === link(a)) {
        assert.equal(await page.locator('[data-chapter=schedule]').isVisible(), false, 'Lịch hẹn ẩn sau phong bì trước khi mở')
        assert.ok(await openEnvelope(page), 'Thiệp riêng mở bằng phong bì')
        await page.getByText('FIRST_PRIVATE').first().waitFor()
        const mobileFrame = await checkInvitationLayout(page.locator('article.paper'), 'Mobile 360px')
        assert.ok(mobileFrame.hasPolaroid, 'Ảnh kỷ niệm hiển thị cạnh thư')
        await page.setViewportSize({ width: 1366, height: 768 })
        await checkInvitationLayout(page.locator('article.paper'), 'Desktop 1366px', true)
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        await page.setViewportSize({ width: 360, height: 800 })
        assert.equal(await page.locator('.collage .guest-name').textContent(), 'An')
        await checkInvitationLayout(page.locator('article.paper'), 'Mobile 360px lần hai')
      } else if (path === origin) {
        await page.setViewportSize({ width: 1366, height: 768 })
        await page.emulateMedia({ reducedMotion: 'reduce' })
        assert.ok(await openEnvelope(page), 'Trang chủ (thiệp chung) mở bằng phong bì')
        assert.equal(await page.locator('.demo').count(), 0, 'Trang chủ không còn khung thiệp mẫu')
        assert.equal(await page.getByText('Thiệp mẫu').count(), 0, 'Trang chủ không còn chữ thiệp mẫu')
        assert.equal(await page.getByRole('link', { name: 'Quản lý thiệp' }).count(), 0, 'Trang chủ không còn chân trang mẫu')
        assert.equal(await page.locator('.collage .guest-name').textContent(), 'My friend.', 'Trang chủ là thiệp chung')
        assert.equal((await page.locator('[data-chapter=schedule] .dateLine').textContent()).trim(), '20/06/2027', 'Trang chủ dùng ngày lễ thật, không phải ngày mẫu')
        assert.match(await page.locator('[data-chapter=schedule]').textContent(), /10:30 AM/, 'Trang chủ dùng giờ hẹn thật')
        await page.locator('article.paper .collage').waitFor()
        await checkInvitationLayout(page.locator('article.paper'), 'Trang chủ 1366px', true, false)
        const bottom = await page.locator('[data-chapter=schedule]').evaluate(el => el.getBoundingClientRect().bottom)
        assert.ok(bottom <= 768 + 1, 'Trang chủ 1366×768 đọc được lời mời và giờ hẹn ngay')
        const sampleHeadingBox = await page.getByRole('heading', { name: 'Hẹn gặp bạn' }).boundingBox()
        const sampleDateBox = await page.locator('[data-chapter=schedule] .dateLine').boundingBox()
        assert.ok(sampleDateBox.y >= sampleHeadingBox.y + sampleHeadingBox.height - 1, 'Trang chủ: ngày nằm sau tiêu đề hẹn gặp')
        assert.ok(sampleDateBox.y + sampleDateBox.height <= 768 + 1, 'Trang chủ 1366×768 thấy ngày ngay sau tiêu đề')
        await page.setViewportSize({ width: 360, height: 800 })
        await page.emulateMedia({ reducedMotion: 'no-preference' })
        await page.locator('article.paper .collage').waitFor()
        const visible = selector => page.locator('.petal').evaluateAll(els => els.filter(el => getComputedStyle(el).display !== 'none').length)
        assert.equal(await visible('.petal'), 12, 'Mobile có 12 bông hoa')
        await checkInvitationLayout(page.locator('article.paper'), 'Trang chủ 360px có chuyển động', false, false)
        await page.getByRole('link', { name: 'Bảng lời chúc ↓', exact: true }).click()
        await page.waitForURL('**/#wishes')
        await page.setViewportSize({ width: 1280, height: 900 })
        assert.equal(await visible('.petal'), 24, 'Desktop có 24 bông hoa')
        await page.emulateMedia({ reducedMotion: 'reduce' })
        assert.equal(await visible('.petal'), 0, 'Giảm chuyển động ẩn hoa')
        await page.setViewportSize({ width: 360, height: 800 })
      }
    }

    const opened = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })
    opened.setDefaultTimeout(5000)
    opened.on('pageerror', e => errors.push(e.message))
    await opened.goto(origin + '/admin', { waitUntil: 'load', timeout: 8000 })
    await opened.locator('input[type=password]').fill(password)
    await opened.locator('input[type=password]').press('Enter')
    await opened.locator('input[type=password]').waitFor({ state: 'hidden', timeout: 5000 })
    const seeded = await fetch(origin + '/api/wishes', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ requestId: 'admin-remove-test-001', name: 'Khách', message: 'WISH_TO_REMOVE' })
    })
    assert.equal(seeded.status, 201)
    await opened.reload()
    await opened.getByText('WISH_TO_REMOVE').waitFor()
    opened.once('dialog', d => d.accept())
    await opened.getByRole('button', { name: 'Gỡ lời chúc' }).click()
    await opened.getByText('Đã gỡ lời chúc.').waitFor()
    assert.equal((await (await fetch(origin + '/api/wishes')).json()).wishes.length, 0)
    await opened.close()

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 360, height: 800 })
    await page.locator('input[type=password]').fill(password)
    await page.locator('input[type=password]').press('Enter')
    await page.locator('input[type=password]').waitFor({ state: 'hidden', timeout: 5000 })
    const longName = 'Nguyễn Hoàng Phương Thảo Trâm'
    await createPosterChecks(browser, page, origin, link(a), longName)
    const saved = await (await fetch(api, { headers: { cookie } })).json()
    const newGuest = saved.guests.find(g => g.name === longName)
    assert.ok(newGuest)
    assert.equal(newGuest.sender, 'Người Gửi Xem Trước')
    await page.goto(link(newGuest))
    assert.ok(await openEnvelope(page), 'Thiệp khách mới mở bằng phong bì')
    assert.equal(await page.locator('.collage .guest-name').textContent(), longName)
    assert.equal(await page.locator('.signature').textContent(), 'Người Gửi Xem Trước')
    await page.locator('.nearby h3').waitFor()
    assert.equal(await page.locator('.nearby h3').textContent(), 'Ghế đá dưới sân')
    assert.equal(await page.locator('.supper,.campus-guide,.walk').count(), 0)
    assert.deepEqual(errors, [])
  } finally { await browser.close() }

  const savedAfter = await (await fetch(api, { headers: { cookie } })).json()
  assert.deepEqual(savedAfter.event.dinner, legacyDinner, 'Dữ liệu tiệc tối cũ được giữ nguyên')
  assert.equal(savedAfter.event.gatePhoto, legacyRoutePhoto)
  await post({ action: 'event', event })
  assert.equal((await post({ action: 'event', event })).event.dinner, undefined)
  const preserved = await post({ action: 'save', guest: { id: b.id, name: b.name, note: 'SECOND_PRIVATE', photo: '' } })
  assert.equal(preserved.guests.find(g => g.id === b.id).sender, 'Sender B XYZ', 'Client cũ bỏ qua người gửi không làm mất người gửi riêng khi sửa')
  assert.match(await (await fetch(link(b))).text(), /class="signature">Sender B XYZ</)
  const cleared = await post({ action: 'save', guest: { id: b.id, name: b.name, note: 'SECOND_PRIVATE', photo: '', sender: '   ' } })
  assert.equal(cleared.guests.find(g => g.id === b.id).sender, '')
  assert.match(await (await fetch(link(b))).text(), /class="signature">Lâm</, 'Xóa người gửi trở về người mời mặc định')
  const legacySaved = await post({ action: 'save', guest: { id: '', name: 'Legacy', note: 'LEGACY_PRIVATE', photo: '' } })
  const legacyGuest = legacySaved.guests.find(g => g.name === 'Legacy')
  assert.equal(legacyGuest.sender, '', 'Khách cũ không có người gửi dùng mặc định trống')
  assert.match(await (await fetch(link(legacyGuest))).text(), /class="signature">Lâm</)
  await post({ action: 'save', guest: { id: b.id, name: b.name, note: 'SECOND_PRIVATE', photo: '', sender: 'x'.repeat(301) } }, 400)
  const restored = await post({ action: 'save', guest: { id: b.id, name: b.name, note: 'SECOND_PRIVATE', photo: '', sender: '  Sender B XYZ  ' } })
  assert.equal(restored.guests.find(g => g.id === b.id).sender, 'Sender B XYZ')
  await post({ action: 'revoke', id: a.id })
  assert.doesNotMatch(await (await fetch(link(a))).text(), /FIRST_PRIVATE/)
  const rotated = await post({ action: 'rotate', id: a.id })
  assert.notEqual(rotated.guests.find(g => g.id === a.id).token, a.token)
  assert.match(await (await fetch(link(b))).text(), /SECOND_PRIVATE/)
  await post({ action: 'logout' })
  assert.equal((await fetch(api, { headers: { cookie } })).status, 401)
})

test('Bảng lời chúc công khai: lưu, đọc, dữ liệu sai, phân trang và quyền gỡ', async t => {
  const { origin, api, password } = await startServer(t)
  const wishesUrl = origin + '/api/wishes'
  const initial = await fetch(wishesUrl)
  assert.equal(initial.status, 200)
  assert.match(initial.headers.get('cache-control'), /no-store/)
  assert.deepEqual(await initial.json(), { wishes: [], nextCursor: null })

  let cookie = ''
  async function admin(body, status = 200) {
    const res = await fetch(api, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json()
    assert.equal(res.status, status, data.error)
    if (body.action === 'login') cookie = res.headers.get('set-cookie').split(';')[0]
    return data
  }
  async function wish(payload, status = 201, headers = {}) {
    const res = await fetch(wishesUrl, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', ...headers },
      body: JSON.stringify(payload)
    })
    return { res, data: await res.json() }
  }
  await admin({ action: 'login', password })
  const { guests: [privateGuest] } = await admin({ action: 'save', guest: { id: '', name: 'Tên Riêng Tư', note: 'PRIVATE_NOTE_XYZ', photo: tinyPng } })
  assert.ok(privateGuest.token)

  const noOrigin = await fetch(wishesUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ requestId: 'request-00001', message: 'x' }) })
  assert.equal(noOrigin.status, 403)
  const crossOrigin = await fetch(wishesUrl, { method: 'POST', headers: { origin: 'http://evil.example', 'content-type': 'application/json' }, body: JSON.stringify({ requestId: 'request-00001', message: 'x' }) })
  assert.equal(crossOrigin.status, 403)
  const wrongType = await fetch(wishesUrl, { method: 'POST', headers: { origin, 'content-type': 'text/plain' }, body: JSON.stringify({ requestId: 'request-00001', message: 'x' }) })
  assert.equal(wrongType.status, 415)
  const badJson = await fetch(wishesUrl, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{' })
  assert.equal(badJson.status, 400)
  const tooLarge = await wish({ requestId: 'request-00001', message: 'x'.repeat(9000) }, 400)
  assert.ok(tooLarge.data.error)
  for (const invalid of [
    { requestId: 'request-00001' },
    { requestId: 'request-00001', message: '   ' },
    { requestId: 'request-00001', message: 'x'.repeat(501) },
    { requestId: 'request-00001', name: 'x'.repeat(51), message: 'Lời chúc' },
    { requestId: 'request-00001', name: 123, message: 'Lời chúc' },
    { requestId: 'request-00001', message: 123 },
    { requestId: 'abc', message: 'Lời chúc' },
    { requestId: 'request-00001', message: 'Lời\0chúc' },
  ]) {
    const { res } = await wish(invalid, 400)
    assert.equal(res.status, 400)
  }
  assert.equal((await (await fetch(wishesUrl)).json()).wishes.length, 0, 'Dữ liệu sai không được lưu')

  const first = await wish({ requestId: 'request-00001', name: '', message: '  Chúc mừng tốt nghiệp!  ' })
  assert.equal(first.res.status, 201)
  assert.equal(first.data.wish.name, 'Ẩn danh')
  assert.equal(first.data.wish.message, 'Chúc mừng tốt nghiệp!')
  assert.equal(typeof first.data.wish.id, 'number')
  assert.equal(typeof first.data.wish.createdAt, 'number')
  assert.ok(!('requestId' in first.data.wish) && !JSON.stringify(first.data).includes('request-00001'))
  assert.ok(!JSON.stringify(first.data).includes('PRIVATE_NOTE_XYZ') && !JSON.stringify(first.data).includes('Tên Riêng Tư'))
  const retry = await wish({ requestId: 'request-00001', name: '', message: 'Chúc mừng tốt nghiệp!' }, 200)
  assert.equal(retry.data.wish.id, first.data.wish.id)
  assert.equal((await (await fetch(wishesUrl)).json()).wishes.length, 1, 'Gửi lại cùng yêu cầu không nhân đôi')

  const createdIds = [first.data.wish.id]
  for (let i = 2; i <= 5; i++) {
    const created = await wish({ requestId: 'request-0000' + i, name: 'Khách ' + i, message: 'Lời chúc ' + i })
    assert.equal(created.res.status, 201)
    createdIds.push(created.data.wish.id)
  }
  assert.equal((await wish({ requestId: 'request-00005', name: 'Khách 5', message: 'Lời chúc 5' }, 200)).res.status, 200)
  assert.equal((await (await fetch(wishesUrl)).json()).wishes.length, 5)

  const page1 = await (await fetch(wishesUrl + '?limit=2')).json()
  assert.equal(page1.wishes.length, 2)
  assert.ok(page1.wishes[0].id > page1.wishes[1].id)
  assert.equal(page1.wishes[0].id, createdIds[4])
  assert.equal(typeof page1.nextCursor, 'number')
  const seen = page1.wishes.map(w => w.id)
  let cursor = page1.nextCursor
  while (cursor) {
    const nextResponse = await fetch(wishesUrl + '?limit=2&before=' + cursor)
    assert.equal(nextResponse.status, 200)
    assert.match(nextResponse.headers.get('cache-control'), /no-store/)
    const next = await nextResponse.json()
    assert.ok(next.wishes.every(w => w.id < cursor))
    for (const item of next.wishes) {
      assert.ok(!seen.includes(item.id), 'Phân trang không trùng lặp')
      seen.push(item.id)
    }
    cursor = next.nextCursor
  }
  assert.deepEqual(seen, [...createdIds].sort((a, b) => b - a))
  for (const query of ['?limit=0', '?limit=31', '?limit=1.5', '?before=abc', '?before=-1']) {
    assert.equal((await fetch(wishesUrl + query)).status, 400)
  }

  const deleteNoAuth = await fetch(api, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'deleteWish', id: first.data.wish.id })
  })
  assert.equal(deleteNoAuth.status, 401)
  await admin({ action: 'deleteWish', id: 'bad' }, 400)
  await admin({ action: 'deleteWish', id: 999999 }, 404)
  const removed = await admin({ action: 'deleteWish', id: first.data.wish.id })
  assert.ok(!removed.wishes.some(w => w.id === first.data.wish.id))
  assert.ok(removed.wishes.length === 4)
  const removedRetry = await wish({ requestId: 'request-00001', name: '', message: 'Chúc mừng tốt nghiệp!' }, 410)
  assert.equal(removedRetry.res.status, 410)
  assert.equal(removedRetry.data.wish, undefined)
  const publicAfterDelete = await (await fetch(wishesUrl)).json()
  assert.ok(!publicAfterDelete.wishes.some(w => w.id === first.data.wish.id))
  assert.equal(publicAfterDelete.wishes.length, 4)
  await admin({ action: 'logout' })
  const oldCookieDelete = await fetch(api, {
    method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'deleteWish', id: createdIds[1] })
  })
  assert.equal(oldCookieDelete.status, 401)
  assert.equal((await fetch(wishesUrl)).status, 200)
  const publicCreate = await wish({ requestId: 'request-00006', name: 'Khách vãng lai', message: 'Không cần đăng nhập' })
  assert.equal(publicCreate.res.status, 201)

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 }, reducedMotion: 'reduce', hasTouch: true })
    const errors = []
    page.setDefaultTimeout(5000)
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(origin, { waitUntil: 'load', timeout: 8000 })
    assert.ok(await openEnvelope(page), 'Trang chủ mở thiệp trước bảng lời chúc')
    assert.equal(await page.locator('.demo').count(), 0, 'Trang chủ không còn giao diện mẫu ở bảng lời chúc')
    await page.locator('.wishes-board .wish').first().waitFor()
    await page.getByText('Lời chúc hiển thị công khai').waitFor()
    await page.getByRole('button', { name: 'Viết lời chúc' }).click()
    await page.getByLabel(/Tên hiển thị/).waitFor()
    assert.equal(await page.getByLabel(/Tên hiển thị/).getAttribute('maxlength'), '50')
    assert.equal(await page.getByLabel('Lời chúc', { exact: true }).getAttribute('maxlength'), '500')
    await page.getByLabel('Lời chúc', { exact: true }).fill('   ')
    await page.getByRole('button', { name: 'Dán lên bảng' }).click()
    await page.getByText('Hãy nhập lời chúc trước khi dán lên bảng.').waitFor()
    assert.equal(await page.getByLabel('Lời chúc', { exact: true }).inputValue(), '   ')
    await page.getByLabel(/Tên hiển thị/).fill('Bạn Mới')
    await page.getByLabel('Lời chúc', { exact: true }).fill('Lời chúc từ giao diện')
    await page.getByRole('button', { name: 'Dán lên bảng' }).click()
    const newest = page.locator('.wishes-board .wish').first()
    await newest.getByText('Lời chúc từ giao diện').waitFor()
    assert.equal(await newest.locator('.wish-name').textContent(), 'Bạn Mới')
    assert.equal(await page.locator('.wish-form').count(), 0)
    const apiList = await (await fetch(wishesUrl)).json()
    assert.equal(apiList.wishes[0].message, 'Lời chúc từ giao diện')

    await page.getByRole('button', { name: 'Viết lời chúc' }).click()
    await page.getByLabel('Lời chúc', { exact: true }).fill('Giữ bản nháp')
    await page.route('**/api/wishes', route => {
      if (route.request().method() === 'POST') {
        return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Lỗi thử nghiệm.' }) })
      }
      return route.continue()
    })
    await page.getByRole('button', { name: 'Dán lên bảng' }).click()
    await page.getByText('Lỗi thử nghiệm.').waitFor()
    assert.equal(await page.getByLabel('Lời chúc', { exact: true }).inputValue(), 'Giữ bản nháp')
    await page.unroute('**/api/wishes')
    await page.getByRole('button', { name: 'Dán lên bảng' }).click()
    await page.locator('.wishes-board .wish').first().getByText('Giữ bản nháp').waitFor()

    await admin({ action: 'login', password })
    const beforePaging = await (await fetch(wishesUrl)).json()
    const longWish = 'Chúc mừng tốt nghiệp!\n' + 'x'.repeat(450)
    for (let i = 0; i < 14; i++) {
      const { res } = await wish({
        requestId: 'pagination-test-' + i,
        name: i === 12 ? 'Bạn Có Lời Chúc Dài' : '',
        message: i === 12 ? longWish : 'Phân trang ' + i
      }, 201, { 'x-forwarded-for': 'pagination-test' })
      assert.equal(res.status, 201)
    }
    const refresh = page.getByRole('button', { name: 'Cập nhật lời mới' })
    const more = page.getByRole('button', { name: 'Tải thêm lời chúc' })
    const notes = page.locator('.wishes-board .wish-message')
    const board = page.getByRole('region', { name: 'Các lời chúc' })
    const initialHeight = await board.evaluate(el => el.getBoundingClientRect().height)
    // Regression: first mount auto-fetches every page and fits with no refresh/load-more click.
    const limitTwo = async route => {
      const url = new URL(route.request().url())
      if (url.searchParams.get('limit') !== '30') return route.continue()
      url.searchParams.set('limit', '2')
      return route.fulfill({ response: await route.fetch({ url: url.href }) })
    }
    await page.route('**/api/wishes?*', limitTwo)
    try {
      await page.reload({ waitUntil: 'load', timeout: 8000 })
      assert.ok(await openEnvelope(page), 'Tải ban đầu mở thiệp trước bảng lời chúc')
      await page.getByText('Phân trang 0', { exact: true }).waitFor()
      await page.locator('.wishes-refresh:not([disabled])').waitFor()
      assert.equal(await notes.count(), beforePaging.wishes.length + 14, 'Tải ban đầu tự tải toàn bộ bảng, không cần bấm cập nhật')
      assert.equal(await more.count(), 0, 'Tải ban đầu đã tải hết thì không còn nút tải thêm')
      await page.waitForFunction(() => {
        const frame = document.querySelector('.wishes-viewport')
        return frame && frame.scrollHeight <= frame.clientHeight + 1 && frame.scrollWidth <= frame.clientWidth + 1
      })
    } finally {
      await page.unroute('**/api/wishes?*', limitTwo)
    }
    await refresh.click()
    await page.getByText('Phân trang 13', { exact: true }).waitFor()
    await page.getByText('Phân trang 0', { exact: true }).waitFor()
    assert.equal(await notes.count(), beforePaging.wishes.length + 14, 'Cập nhật mặc định tải toàn bộ bảng, không chỉ một trang')
    assert.equal(await more.count(), 0, 'Đã tải hết thì không còn nút tải thêm')

    const newestPage = await (await fetch(wishesUrl)).json()
    await admin({ action: 'deleteWish', id: newestPage.wishes[0].id })
    await refresh.click()
    await page.getByText('Phân trang 13', { exact: true }).waitFor({ state: 'detached' })
    await page.getByText('Phân trang 0', { exact: true }).waitFor()
    assert.equal(await notes.count(), beforePaging.wishes.length + 13)
    assert.equal(await more.count(), 0, 'Cập nhật sau khi gỡ tải toàn bộ bảng còn lại')

    assert.equal(await page.getByRole('button', { name: 'Vừa bảng' }).count(), 0, 'Bảng không còn nút Vừa bảng')
    assert.equal(await page.locator('.wishes-zoom').count(), 0, 'Bảng không còn phần trăm thu phóng hiển thị')
    const boardScale = () => board.evaluate(el =>
      new DOMMatrix(getComputedStyle(el.querySelector('.wishes-board')).transform).a)
    const waitForScaleChange = previous => page.waitForFunction(
      value => Math.abs(new DOMMatrix(getComputedStyle(document.querySelector('.wishes-board')).transform).a - value) > 0.001,
      previous, { timeout: 5000 }
    )
    await board.scrollIntoViewIfNeeded()
    const box = await board.boundingBox()
    const x = Math.round(box.x + box.width * 0.4)
    const y = Math.round(box.y + box.height * 0.4)
    const pointOnBoard = point => board.evaluate((el, pt) => {
      const canvas = el.querySelector('.wishes-canvas').getBoundingClientRect()
      const transform = getComputedStyle(el.querySelector('.wishes-board')).transform
      const scale = new DOMMatrix(transform).a
      return { x: (pt.x - canvas.left) / scale, y: (pt.y - canvas.top) / scale }
    }, point)
    const initialPoint = await pointOnBoard({ x, y })
    const initialScale = await boardScale()
    await page.mouse.move(x, y)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -330)
    await page.keyboard.up('Control')
    await waitForScaleChange(initialScale)
    const wheelPoint = await pointOnBoard({ x, y })
    assert.ok(Math.abs(wheelPoint.x - initialPoint.x) < 3)
    assert.ok(Math.abs(wheelPoint.y - initialPoint.y) < 3)

    const wheelScale = await boardScale()
    const wheelScrollTop = await board.evaluate(el => el.scrollTop)
    await page.mouse.wheel(0, 55)
    await page.waitForFunction(top => document.querySelector('.wishes-viewport').scrollTop > top, wheelScrollTop)
    assert.equal(await boardScale(), wheelScale, 'Cuộn thường không đổi mức phóng')

    const dragScrollTop = await board.evaluate(el => el.scrollTop)
    await page.mouse.down()
    await page.mouse.move(x, y - 35, { steps: 3 })
    await page.mouse.up()
    assert.ok(await board.evaluate(el => el.scrollTop) > dragScrollTop)
    assert.equal(await page.getByRole('dialog').count(), 0)

    // Thu nhỏ bằng Ctrl+cuộn về gần mức vừa khung (không nút vừa bảng) để chụm có khoảng phóng.
    await board.scrollIntoViewIfNeeded()
    const resetBox = await board.boundingBox()
    await page.mouse.move(Math.round(resetBox.x + resetBox.width * 0.4), Math.round(resetBox.y + resetBox.height * 0.4))
    await page.keyboard.down('Control')
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 400)
    await page.keyboard.up('Control')
    await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.querySelector('.wishes-board')).transform).a < 0.5, null, { timeout: 5000 })
    await board.scrollIntoViewIfNeeded()
    const touchBox = await board.boundingBox()
    const tx = Math.round(touchBox.x + touchBox.width * 0.4)
    const ty = Math.round(touchBox.y + touchBox.height * 0.4)
    const baselineScale = await boardScale()
    const touchPoint = await pointOnBoard({ x: tx, y: ty })
    const client = await page.context().newCDPSession(page)
    const sendTouch = (type, offset) => client.send('Input.dispatchTouchEvent', {
      type, touchPoints: offset ? [{ x: tx - offset, y: ty, id: 1 }, { x: tx + offset, y: ty, id: 2 }] : []
    })
    await sendTouch('touchStart', 26)
    await sendTouch('touchMove', 78)
    await sendTouch('touchEnd')
    await waitForScaleChange(baselineScale)
    const pinchPoint = await pointOnBoard({ x: tx, y: ty })
    assert.ok(Math.abs(pinchPoint.x - touchPoint.x) < 3)
    assert.ok(Math.abs(pinchPoint.y - touchPoint.y) < 3)
    assert.equal(await page.getByRole('dialog').count(), 0)

    const pinchScale = await boardScale()
    const pinchScrollTop = await board.evaluate(el => el.scrollTop)
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty }] })
    for (const distance of [18, 36, 54]) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tx, y: ty - distance }] })
    }
    await sendTouch('touchEnd')
    await page.waitForFunction(top => document.querySelector('.wishes-viewport').scrollTop > top, pinchScrollTop)
    assert.equal(await boardScale(), pinchScale, 'Chạm một ngón cuộn bảng không đổi mức phóng')
    assert.equal(await page.getByRole('dialog').count(), 0)

    await board.focus()
    await page.keyboard.press('-')
    await waitForScaleChange(pinchScale)
    assert.equal(await page.getByRole('dialog').count(), 0, 'Phím thu nhỏ khi khung được chọn không mở thẻ')

    await refresh.click()
    await page.getByText('Phân trang 0', { exact: true }).waitFor()
    assert.equal(await notes.count(), beforePaging.wishes.length + 13, 'Cập nhật mặc định đã tải toàn bộ bảng')
    assert.equal(await board.evaluate(el => el.getBoundingClientRect().height), initialHeight)
    await page.waitForFunction(() => {
      const frame = document.querySelector('.wishes-viewport')
      return frame.scrollHeight <= frame.clientHeight + 1 && frame.scrollWidth <= frame.clientWidth + 1
    })
    const position = await board.evaluate(el => {
      const bounds = el.getBoundingClientRect()
      const cards = [...el.querySelectorAll('.wish')].map(card => card.getBoundingClientRect())
      return {
        inside: cards.every(card => card.left >= bounds.left && card.right <= bounds.right
          && card.top >= bounds.top && card.bottom <= bounds.bottom),
        overlap: cards.some((a, i) => cards.slice(i + 1).some(b => a.left < b.right && a.right > b.left
          && a.top < b.bottom && a.bottom > b.top))
      }
    })
    assert.deepEqual(position, { inside: true, overlap: false })
    const tones = await page.locator('.wishes-board .wish').evaluateAll(els => els.map(el => getComputedStyle(el).backgroundColor))
    assert.ok(new Set(tones).size >= 8, 'Mẩu giấy dùng ít nhất tám tông pastel, có ' + new Set(tones).size)
    assert.ok(tones.every(color => color !== 'rgba(0, 0, 0, 0)'), 'Mọi mẩu giấy đều có nền pastel đọc được')

    const card = board.getByRole('button', { name: 'Đọc lời chúc của Bạn Có Lời Chúc Dài' })
    await card.tap()
    const reader = page.getByRole('dialog', { name: 'Bạn Có Lời Chúc Dài' })
    await reader.waitFor()
    assert.equal(await reader.locator('.wish-message').textContent(), longWish)
    assert.equal(await reader.getByRole('button', { name: 'Đóng' }).evaluate(el => el === document.activeElement), true)
    await page.keyboard.press('Escape')
    await reader.waitFor({ state: 'hidden' })
    assert.equal(await card.evaluate(el => el === document.activeElement), true)

    const loadAll = page.getByRole('button', { name: 'Tải tất cả', exact: true })
    const requestedCursors = []
    await page.route('**/api/wishes?*', async route => {
      const url = new URL(route.request().url())
      if (url.searchParams.get('limit') !== '30') return route.continue()
      requestedCursors.push(url.searchParams.get('before'))
      if (requestedCursors.length === 2) {
        return route.fulfill({ status: 500, json: { error: 'Thử tải tiếp từ trang bị lỗi.' } })
      }
      url.searchParams.set('limit', '2')
      return route.fulfill({ response: await route.fetch({ url: url.href }) })
    })
    await refresh.click()
    await page.getByText('Thử tải tiếp từ trang bị lỗi.').waitFor()
    assert.equal(await notes.count(), 2, 'Trang tải được trước khi lỗi vẫn giữ trên bảng')
    await loadAll.click()
    await page.locator('.wishes-refresh:not([disabled])').waitFor()
    assert.equal(await loadAll.count(), 0)
    assert.equal(requestedCursors[2], requestedCursors[1])
    assert.equal(await notes.count(), beforePaging.wishes.length + 13)
    assert.deepEqual(errors, [])
  } finally { await browser.close() }
})

test('Thiệp chung / và /global: dữ liệu lễ hiện tại, không lộ khách riêng, nhạc nền tải lên', async t => {
  const { origin, api, password } = await startServer(t)
  let cookie = ''
  async function post(body, status = 200) {
    const res = await fetch(api, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json()
    assert.equal(res.status, status, data.error)
    if (body.action === 'login') cookie = res.headers.get('set-cookie').split(';')[0]
    return data
  }
  const initial = await post({ action: 'login', password })
  await post({ action: 'event', event: {
    ...initial.event, host: 'Lâm', date: '2027-07-09', ceremony: '08:45', ceremonyEnd: '10:20', meeting: '11:25',
    school: 'Trường Đại học Công nghệ Kỹ thuật Thành phố Hồ Chí Minh', address: 'Địa chỉ GlobalAddress',
    gate: 'Cổng GlobalGate', spot: 'Hội trường GlobalSpot', contact: 'SECRET_CONTACT_XYZ',
    mapUrl: 'https://maps.google.com/', directions: '', places: [],
    gatePhoto: legacyRoutePhoto, stopPhotos: [legacyRoutePhoto], hallPhoto: legacyRoutePhoto,
    dinner: { venue: 'LEGACY_DINNER_VENUE', time: '18:30', address: '1 Đường Cũ', mapUrl: '', note: 'LEGACY_DINNER_NOTE' },
  } })
  const { guests: [privateGuest] } = await post({ action: 'save', guest: { id: '', name: 'Private Person XYZ', sender: 'Private Sender XYZ', photo: tinyPng, note: 'PRIVATE_NOTE_GLOBAL_XYZ' } })
  assert.ok(privateGuest.token)

  const globalResponse = await fetch(origin + '/global')
  assert.equal(globalResponse.status, 200)
  const html = await globalResponse.text()
  assert.match(html, /Bạn ơi/)
  assert.match(html, /guest-name">My friend\.</)
  assert.match(html, /trân trọng mời bạn/)
  assert.match(html, /Sự hiện diện của bạn/)
  assert.match(html, /Hẹn gặp bạn/)
  assert.match(html, /class="signature">Lâm</)
  assert.match(html, /Thân mời mọi người đến dự lễ tốt nghiệp/, 'Metadata lời mời chung giữ nguyên')
  assert.doesNotMatch(html, /Mọi người ơi/)
  assert.match(html, /09\/07\/2027/)
  assert.match(html, /08:45 AM[\s\S]*10:20 AM/)
  assert.match(html, /11:25 AM/)
  assert.match(html, /Hội trường GlobalSpot/)
  assert.match(html, /Địa chỉ GlobalAddress/)
  for (const leaked of ['Private Person XYZ', 'Private Sender XYZ', 'PRIVATE_NOTE_GLOBAL_XYZ', privateGuest.token, 'SECRET_CONTACT_XYZ',
    'LEGACY_DINNER_VENUE', 'LEGACY_DINNER_NOTE', 'ROUTEIMAGE', tinyPng, 'Minh Anh']) {
    assert.ok(!html.includes(leaked), 'Trang chung không lộ: ' + leaked.slice(0, 24))
  }
  assert.ok(!html.includes('href="/admin"'), 'Trang chung không có liên kết quản trị')
  const rootResponse = await fetch(origin + '/')
  assert.equal(rootResponse.status, 200)
  const rootHtml = await rootResponse.text()
  assert.match(rootHtml, /Bạn ơi/)
  assert.match(rootHtml, /guest-name">My friend\./)
  assert.match(rootHtml, /trân trọng mời bạn/)
  assert.match(rootHtml, /Thân mời mọi người đến dự lễ tốt nghiệp/, 'Trang chủ dùng metadata thiệp chung')
  assert.ok(rootHtml.includes('property="og:image"') && rootHtml.includes(origin + '/lam.png'), 'Trang chủ dùng ảnh xem trước thiệp chung')
  assert.ok(!rootHtml.includes('Thiệp mẫu') && !rootHtml.includes('Minh Anh') && !rootHtml.includes('class="demo"'), 'Trang chủ không còn giao diện mẫu')
  assert.ok(!rootHtml.includes('href="/admin"'), 'Trang chủ không có liên kết quản trị')
  for (const leaked of ['Private Person XYZ', 'Private Sender XYZ', 'PRIVATE_NOTE_GLOBAL_XYZ', privateGuest.token, 'SECRET_CONTACT_XYZ',
    'LEGACY_DINNER_VENUE', 'LEGACY_DINNER_NOTE', 'ROUTEIMAGE', tinyPng, 'Minh Anh']) {
    assert.ok(!rootHtml.includes(leaked), 'Trang chủ không lộ: ' + leaked.slice(0, 24))
  }
  assert.match(html, /property="og:title"/)
  assert.match(html, /property="og:description"/)
  assert.ok(html.includes('property="og:image"') && html.includes(origin + '/lam.png'),
    'Ảnh xem trước dùng URL tuyệt đối từ máy chủ hiện tại')
  assert.ok(html.includes('nhac_nen_LE_TOT_NGHIEP.m4a'), 'Trang chung có tệp nhạc nền đã tải lên')
  assert.match(html, /class="envelope-open"[^>]*>Mở thiệp</, 'Trang chung có nút Mở thiệp trên phong bì')
  assert.match(html, /data-vinyl/, 'Nút nhạc có đĩa than trang trí')
  assert.match(html, /Bạn ơi/, 'Nội dung thiệp vẫn có trong HTML cho máy không chạy JS')
  assert.ok(!html.includes('src="/music.js"'), 'music.js không tải trước khi React thủy hợp (lỗi #418)')
  assert.match(globalResponse.headers.get('x-robots-tag') ?? '', /noindex/)
  assert.doesNotMatch(html, /name="robots" content="index/)
  const spoofed = await (await fetch(origin + '/global', { headers: { 'x-forwarded-host': 'evil.example' } })).text()
  assert.ok(!spoofed.includes('evil.example'), 'Không dùng X-Forwarded-Host chưa kiểm chứng cho URL xem trước')

  // Liên kết riêng vẫn giữ khách, lời nhắn và liên hệ như trước.
  const privateHtml = await (await fetch(origin + '/moi/' + privateGuest.token)).text()
  assert.match(privateHtml, /PRIVATE_NOTE_GLOBAL_XYZ/)
  assert.match(privateHtml, /class="signature">Private Sender XYZ</)
  assert.match(privateHtml, /SECRET_CONTACT_XYZ/)

  // Máy chủ phục vụ đúng từng byte của tệp nhạc trong public/.
  const publicAudio = await readFile('public/nhac_nen_LE_TOT_NGHIEP.m4a')
  const audioResponse = await fetch(origin + '/nhac_nen_LE_TOT_NGHIEP.m4a')
  assert.equal(audioResponse.status, 200)
  assert.deepEqual(Buffer.from(await audioResponse.arrayBuffer()), publicAudio)

  const demo = await readFile('demo.html', 'utf8')
  assert.ok(!/AudioContext|createOscillator/.test(demo), 'Demo không còn oscillator')
  assert.match(demo, /<audio[^>]*src="public\/nhac_nen_LE_TOT_NGHIEP\.m4a"[^>]*preload="none"[^>]*loop/)
  assert.match(demo, /data-music-label>Tắt nhạc</)
  assert.match(demo, /mountBackgroundMusic\(/, 'Demo tự gắn nhạc bằng bootstrap rõ ràng')
  assert.match(demo, /data-vinyl/, 'Demo dùng chung đĩa than với nút nhạc')
  assert.ok(!demo.includes('countdown') && !demo.includes('envelope-open'), 'Demo không đếm ngược giả và không phong bì')

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' })
    const errors = []
    page.setDefaultTimeout(5000)
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(origin + '/global', { waitUntil: 'load', timeout: 8000 })
    const toggle = page.getByRole('button', { name: /Bật nhạc|Tắt nhạc/ })
    await toggle.waitFor()
    const audio = page.locator('audio')
    assert.equal(await audio.getAttribute('preload'), 'none')
    assert.equal(await audio.evaluate(el => el.loop), true)
    assert.ok((await audio.getAttribute('src')).endsWith('/nhac_nen_LE_TOT_NGHIEP.m4a'))
    // Phong bì che thiệp cho tới khi mở; nút nhạc vẫn dùng được để tắt tiếng.
    const envelopeButton = page.getByRole('button', { name: 'Mở thiệp', exact: true })
    await envelopeButton.waitFor()
    assert.equal(await page.locator('[data-chapter=schedule]').isVisible(), false, 'Lịch hẹn ẩn sau phong bì trước khi mở')
    assert.equal(await page.locator('.music-toggle [data-vinyl]').count(), 1, 'Nút nhạc có đĩa than')
    assert.equal(await page.locator('[data-vinyl]').getAttribute('aria-hidden'), 'true', 'Đĩa than ẩn với trình đọc màn hình')

    // Nhạc bật mặc định: phát ngay, chờ lần chạm đầu tiên khi trình duyệt
    // chặn tự phát, hoặc báo lỗi thật khi không phát được tệp.
    const musicState = () => page.evaluate(() => ({
      paused: document.querySelector('audio').paused,
      label: document.querySelector('[data-music-label]').textContent,
      pressed: document.querySelector('[data-music-toggle]').getAttribute('aria-pressed'),
      status: document.querySelector('[data-music-error]').textContent,
    }))
    // Mọi waitForFunction đặt timeout rõ ràng: API này mặc định không giới hạn.
    const settleMusic = () => page.waitForFunction(() =>
      !document.querySelector('audio').paused || document.querySelector('[data-music-error]').textContent !== '',
      null, { timeout: 5000 })
    // Đếm lượt gọi play() để khẳng định "không tự bật lại" mà không chờ theo hẹn giờ dễ vỡ:
    // handler mở khoá chạy đồng bộ trong lần chạm, nên số lượt gọi không đổi ngay sau click là đủ.
    const instrumentMusic = () => page.evaluate(() => {
      window.__musicPlayAttempts = 0
      if (!window.__musicPlayOriginal) {
        window.__musicPlayOriginal = HTMLMediaElement.prototype.play
        HTMLMediaElement.prototype.play = function (...args) {
          window.__musicPlayAttempts++
          return window.__musicPlayOriginal.apply(this, args)
        }
      }
    })
    const musicPlayAttempts = () => page.evaluate(() => window.__musicPlayAttempts ?? 0)
    const vinylSpinning = () => page.locator('[data-vinyl]').evaluate(el => el.classList.contains('is-playing'))
    const heading = page.getByRole('heading', { name: 'Bạn ơi,' })
    await settleMusic()
    let music = await musicState()
    // Đĩa than quay đúng trạng thái phát thật (chờ phát/không phát được thì đứng yên).
    await page.waitForFunction(want =>
      document.querySelector('[data-vinyl]')?.classList.contains('is-playing') === want,
      !music.paused, { timeout: 5000 })
    if (music.status === 'Chạm vào trang để phát nhạc.') {
      assert.deepEqual([music.label, music.pressed], ['Tắt nhạc', 'true'])
      // Tắt nhạc lúc đang chờ huỷ lần phát chờ; mở thiệp (cử chỉ đầu tiên) không bật lại.
      await toggle.click()
      assert.deepEqual(await musicState(), { paused: true, label: 'Bật nhạc', pressed: 'false', status: '' })
      assert.equal(await vinylSpinning(), false, 'Đĩa than đứng yên khi đã tắt')
      await instrumentMusic()
      const attemptsBefore = await musicPlayAttempts()
      assert.ok(await openEnvelope(page), 'Mở thiệp bằng phong bì')
      await assertGreetingFocused(page, 'Bạn ơi,')
      assert.ok(await page.locator('a.button').isVisible(), 'Liên kết lịch hẹn dùng được sau khi mở thiệp')
      assert.equal(await musicPlayAttempts(), attemptsBefore, 'Tắt rõ ràng rồi mở thiệp không gọi phát lại')
      assert.equal((await musicState()).paused, true)
      // Tải lại trang: phím Enter trên nút Mở thiệp phát đợt phát đang chờ.
      await page.reload({ waitUntil: 'load' })
      await settleMusic()
      assert.equal((await musicState()).status, 'Chạm vào trang để phát nhạc.')
      const reopen = page.getByRole('button', { name: 'Mở thiệp', exact: true })
      await reopen.waitFor()
      await reopen.focus()
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => !document.querySelector('.envelope-open'), null, { timeout: 5000 })
      await assertGreetingFocused(page, 'Bạn ơi,')
      await page.waitForFunction(() => !document.querySelector('audio').paused ||
        document.querySelector('[data-music-error]').textContent === 'Không phát được nhạc.',
        null, { timeout: 5000 })
      music = await musicState()
    }
    if (!music.paused) {
      assert.deepEqual([music.label, music.pressed, music.status], ['Tắt nhạc', 'true', ''])
      assert.equal(await vinylSpinning(), true, 'Đĩa than quay khi đang phát')
      await toggle.click()
      assert.deepEqual(await musicState(), { paused: true, label: 'Bật nhạc', pressed: 'false', status: '' })
      assert.equal(await vinylSpinning(), false, 'Đĩa than dừng khi tạm dừng')
      await instrumentMusic()
      const attemptsBefore = await musicPlayAttempts()
      // Còn phong bì thì mở thiệp là cử chỉ thử; đã mở thì chạm tiêu đề chào.
      if (await page.getByRole('button', { name: 'Mở thiệp', exact: true }).count()) {
        assert.ok(await openEnvelope(page))
      } else {
        await heading.click()
      }
      assert.equal(await musicPlayAttempts(), attemptsBefore, 'Tắt rõ ràng rồi chạm nơi khác không gọi phát lại')
      assert.equal((await musicState()).paused, true)
      await toggle.click()
      await page.waitForFunction(() => !document.querySelector('audio').paused, null, { timeout: 5000 })
      music = await musicState()
      assert.deepEqual([music.label, music.pressed, music.status], ['Tắt nhạc', 'true', ''])
      await page.waitForFunction(() =>
        document.querySelector('[data-vinyl]')?.classList.contains('is-playing') === true,
        null, { timeout: 5000 })
    } else {
      assert.deepEqual([music.label, music.pressed, music.status], ['Bật nhạc', 'false', 'Không phát được nhạc.'])
      // Chỉ chấp nhận nhánh lỗi này khi trình duyệt thật sự không hỗ trợ định dạng nhạc;
      // lỗi vì lý do khác (mạng, logic phát đang chờ) phải làm test hỏng chứ không âm thầm bỏ qua.
      const media = await page.evaluate(() => ({
        errorCode: document.querySelector('audio').error?.code ?? null,
        canPlayMp4: document.querySelector('audio').canPlayType('audio/mp4'),
        canPlayAac: document.querySelector('audio').canPlayType('audio/mp4; codecs="mp4a.40.2"'),
      }))
      assert.ok(media.errorCode === 4 || (media.canPlayMp4 === '' && media.canPlayAac === ''),
        'Chỉ bỏ qua phát nhạc khi trình duyệt không hỗ trợ m4a/AAC: ' + JSON.stringify(media))
      assert.equal(await vinylSpinning(), false, 'Đĩa than đứng yên khi không phát được nhạc')
      await toggle.click()
      await page.waitForFunction(() =>
        document.querySelector('[data-music-label]').textContent === 'Bật nhạc' &&
        document.querySelector('[data-music-error]').textContent === 'Không phát được nhạc.',
        null, { timeout: 5000 })
      assert.equal(await vinylSpinning(), false, 'Đĩa than đứng yên sau lỗi phát')
    }
    assert.ok(await openEnvelope(page), 'Mở thiệp để đo poster và lịch hẹn')
    assert.equal(await heading.textContent(), 'Bạn ơi,')

    async function posterRatios() {
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(300)
      return page.evaluate(() => {
        const poster = document.querySelector('.collage')
        const ratio = selector => {
          const el = document.querySelector(selector)
          return { size: parseFloat(getComputedStyle(el).fontSize) / poster.clientWidth, fits: el.scrollWidth <= el.clientWidth + 1 }
        }
        return { name: ratio('.guest-name'), time: ratio('.poster-time'), date: ratio('.poster-date') }
      })
    }
    const desktop = await posterRatios()
    await page.setViewportSize({ width: 360, height: 800 })
    const mobile = await posterRatios()
    for (const part of ['name', 'time', 'date']) {
      assert.ok(desktop[part].fits && mobile[part].fits, 'Poster không bị cắt chữ: ' + part)
    }
    assert.ok(desktop.name.size > mobile.name.size, 'Tên trên poster lớn hơn ở desktop')
    assert.ok(desktop.time.size > mobile.time.size, 'Giờ lễ trên poster lớn hơn ở desktop')
    const globalDate = page.locator('[data-chapter=schedule] .dateLine')
    assert.equal((await globalDate.textContent()).trim(), '09/07/2027')
    const globalHeadingBox = await page.getByRole('heading', { name: 'Hẹn gặp bạn' }).boundingBox()
    const globalDateBox = await globalDate.boundingBox()
    assert.ok(globalDateBox.y >= globalHeadingBox.y + globalHeadingBox.height - 1, 'Thiệp chung: ngày nằm sau tiêu đề hẹn gặp bạn')

    // Không có JS vẫn đọc được thiệp: phong bì bị ẩn, nội dung hiện ra.
    const noJs = await browser.newContext({ viewport: { width: 360, height: 800 }, javaScriptEnabled: false })
    try {
      const noJsPage = await noJs.newPage()
      noJsPage.setDefaultTimeout(5000)
      await noJsPage.goto(origin + '/global', { waitUntil: 'load', timeout: 8000 })
      assert.ok(await noJsPage.getByRole('heading', { name: 'Bạn ơi,' }).isVisible(), 'Không JS vẫn thấy lời chào')
      assert.equal((await noJsPage.locator('[data-chapter=schedule] .dateLine').textContent()).trim(), '09/07/2027', 'Không JS vẫn thấy ngày lễ')
      assert.equal(await noJsPage.getByRole('button', { name: 'Mở thiệp', exact: true }).isVisible(), false, 'Không JS phong bì bị ẩn')
    } finally { await noJs.close() }

    // Đếm ngược theo giờ Việt Nam (UTC+07) dù khách ở múi giờ khác.
    const pad2 = n => String(n).padStart(2, '0')
    const targetMs = Date.now() + (((2 * 24 + 3) * 3600) + (4 * 60) + 30) * 1000
    const hcm = new Date(targetMs + 7 * 3600 * 1000)
    const futureDate = `${hcm.getUTCFullYear()}-${pad2(hcm.getUTCMonth() + 1)}-${pad2(hcm.getUTCDate())}`
    const futureTime = `${pad2(hcm.getUTCHours())}:${pad2(hcm.getUTCMinutes())}`
    const currentEvent = (await (await fetch(api, { headers: { cookie } })).json()).event
    await post({ action: 'event', event: { ...currentEvent, date: futureDate, ceremony: futureTime, ceremonyEnd: '' } })
    const elsewhere = await browser.newContext({ viewport: { width: 360, height: 800 }, reducedMotion: 'reduce', timezoneId: 'America/New_York' })
    try {
      const cdPage = await elsewhere.newPage()
      cdPage.setDefaultTimeout(5000)
      cdPage.on('pageerror', e => errors.push(e.message))
      await cdPage.goto(origin + '/global', { waitUntil: 'load', timeout: 8000 })
      assert.ok(await openEnvelope(cdPage), 'Mở thiệp ở múi giờ khách')
      const countdown = cdPage.locator('[data-chapter=schedule] .countdown')
      await countdown.waitFor()
      assert.equal(await countdown.getAttribute('aria-live'), null, 'Đếm ngược không phải vùng live')
      const units = (await countdown.locator('.countdown-unit strong').allTextContents()).map(Number)
      assert.equal(units.length, 4, 'Đếm ngược đủ ngày giờ phút giây')
      assert.equal(units[0], 2, 'Đếm ngược đúng số ngày theo giờ Việt Nam')
      const shownSeconds = units[0] * 86400 + units[1] * 3600 + units[2] * 60 + units[3]
      const expectedSeconds = Math.floor((targetMs - Date.now()) / 1000)
      assert.ok(Math.abs(shownSeconds - expectedSeconds) <= 180,
        `Đếm ngược độc lập múi giờ khách: hiện ${shownSeconds}s, đúng ${expectedSeconds}s`)
      // Ngày lễ đã qua: không hiện đếm ngược, không chạy hẹn giờ thừa.
      await post({ action: 'event', event: { ...currentEvent, date: '2020-01-01', ceremony: '08:00', ceremonyEnd: '' } })
      await cdPage.reload({ waitUntil: 'load' })
      assert.ok(await openEnvelope(cdPage), 'Mở thiệp sau khi ngày lễ đã qua')
      assert.equal(await cdPage.locator('[data-chapter=schedule] .countdown').count(), 0, 'Ngày lễ đã qua không hiện đếm ngược')
    } finally { await elsewhere.close() }
    assert.deepEqual(errors, [])
  } finally { await browser.close() }
})
