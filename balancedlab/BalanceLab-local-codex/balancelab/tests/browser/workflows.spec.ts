import { test, expect, type Page, type WebSocketRoute } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function navigate(page: Page, name: string) {
  await page.getByRole('navigation', {name: 'Workspace sections'}).getByRole('button', {name, exact:true}).click();
}
async function tool(page: Page, name: string) {
  await page.locator('.section-tools').getByRole('button', {name,exact:true}).click();
}
async function downloadedText(page: Page, action: () => Promise<unknown>) {
  const event = page.waitForEvent('download');
  await action();
  const download = await event;
  const path = await download.path();
  expect(path).toBeTruthy();
  return readFile(path!, 'utf8');
}

test('section navigation preserves the PID draft, applied gains and continuous recording', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.connection')).toHaveText('Connected');
  await page.locator('#friendly-kp').fill('40');
  await expect(page.locator('.student-controls')).toContainText('Applied: 32.0');
  await page.getByRole('button', { name: 'Apply settings', exact: true }).click();
  await expect(page.locator('.student-controls')).toContainText('Applied: 40.0');
  await page.locator('#friendly-kp').fill('43');
  await page.locator('.record-top').click();
  for (const mode of ['Guided Learning', 'Advanced Control', 'Real-time Telemetry', 'Overview']) {
    await navigate(page, mode);
    await expect(page.locator('.recording-float')).toBeVisible();
    if (mode !== 'Advanced Control') await expect(page.locator(mode === 'Real-time Telemetry' ? '#kp-number' : '#friendly-kp')).toHaveValue('43');
  }
  await expect(page.locator('.recording-float')).toContainText('s');
  await page.locator('.record-top').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Save experiment', exact: true }).click();
  const [saved] = await page.evaluate(() => JSON.parse(localStorage.getItem('balancelab.sessions.v1')!));
  expect(saved.pid.kp).toBe(40);
  const timestamps = saved.samples.map((sample: { timestamp_ms: number }) => sample.timestamp_ms) as number[];
  expect(timestamps.length).toBeGreaterThan(2);
  expect(timestamps.slice(1).every((time, i) => Math.abs(time - timestamps[i] - 50) < 0.01)).toBe(true);
  await page.reload();
  await navigate(page, 'Guided Learning'); await tool(page, 'My discoveries');
  await expect(page.locator('.student-results')).toContainText('Run 1');
});

test('completed and interrupted challenges, saved results and exports', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await expect(page.locator('.connection')).toHaveText('Connected');
  await navigate(page, 'Guided Learning'); await tool(page, 'Challenges');
  await page.getByRole('button', { name: 'Start challenge', exact: true }).click();
  await page.clock.runFor(12200);
  await expect(page.getByRole('dialog')).toContainText('Full 12-second test');
  await page.getByRole('button', { name: 'Save experiment', exact: true }).click();
  await page.getByRole('button', { name: 'Retry this challenge', exact: true }).click();
  await page.clock.runFor(500);
  await page.locator('.topbar').getByRole('button', { name: 'Emergency stop', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Incomplete or interrupted');
  const csv = await downloadedText(page, () => page.getByRole('dialog').getByRole('button', { name: 'Export CSV', exact: true }).click());
  expect(csv).toMatch(/^timestamp_ms,angle_deg,target_deg,/);
  expect(csv.trim().split('\n').length).toBeGreaterThan(2);
  await page.getByRole('button', { name: 'Save experiment', exact: true }).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('balancelab.sessions.v1')!));
  expect(saved).toHaveLength(2);
  expect(saved[0].completed).toBe(true);
  expect(saved[1].completed).toBe(false);
  await navigate(page, 'Real-time Telemetry'); await tool(page, 'Recordings');
  await expect(page.locator('.results-table tbody tr')).toHaveCount(2);
  const summary = await downloadedText(page, () => page.getByTitle('Export experiment summary', { exact: true }).first().click());
  expect(summary).toContain('Settling time: N/A');
  expect(summary).toContain('PID:');
});

test('storage failure preserves pending recording and malformed storage can be backed up', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('balancelab.sessions.v1', '[null]');
  });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('unreadable');
  const backup = await downloadedText(page, () => page.getByRole('button', { name: 'Export original recordings backup' }).click());
  expect(backup).toBe('[null]');
  await page.locator('.record-top').click();
  await expect(page.locator('.recording-float')).toBeVisible();
  await page.waitForTimeout(200);
  await page.locator('.record-top').click();
  await page.getByRole('button', { name: 'Save experiment', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('balancelab.sessions.v1'))).toBe('[null]');
  const csv = await downloadedText(page, () => page.getByRole('dialog').getByRole('button', { name: 'Export CSV', exact: true }).click());
  expect(csv).toContain('timestamp_ms,angle_deg');
});

test('quota failure leaves a persistent recovery message and exportable pending data', async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'balancelab.sessions.v1') throw new DOMException('Storage quota exceeded.', 'QuotaExceededError');
      original.call(this, key, value);
    };
  });
  await page.goto('/');
  await expect(page.locator('.connection')).toHaveText('Connected');
  await page.locator('.record-top').click();
  await page.waitForTimeout(200);
  await page.locator('.record-top').click();
  await page.getByRole('button', { name: 'Save experiment', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Export this recording as CSV');
  await expect(page.getByRole('dialog')).toBeVisible();
  const csv = await downloadedText(page, () => page.getByRole('dialog').getByRole('button', { name: 'Export CSV', exact: true }).click());
  expect(csv.trim().split('\n').length).toBeGreaterThan(2);
  expect(await page.evaluate(() => localStorage.getItem('balancelab.sessions.v1'))).toBeNull();
});

test('one live bench socket retains history across sections and never sends a control command', async ({ page }) => {
  const connections: WebSocketRoute[] = [];
  const sent: string[] = [];
  await page.routeWebSocket('ws://192.168.4.1:81/ws', ws => {
    connections.push(ws); ws.onMessage(message => sent.push(String(message)));
  });
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('button',{name:'Live bench Read-only ESP32 telemetry'}).click();
  await expect(page.locator('.connection')).toHaveText('Stale');
  let timestamp = 0;
  for (const section of ['Real-time Telemetry','Advanced Control','Guided Learning','Overview','Real-time Telemetry']) {
    await navigate(page,section);
    connections[0].send(JSON.stringify({type:'telemetry',timestamp_ms:timestamp+=100,
      angle_deg:1.86,target_deg:0,state:'DISARMED',motor_left_pct:20,motor_right_pct:-8}));
    await page.clock.runFor(120);
    await expect(page.locator('.connection')).toHaveText('Connected');
  }
  await expect(page.locator('.chart-footer')).toContainText('5 retained');
  await expect(page.locator('.telemetry-card').filter({hasText:'Left commanded PWM'})).toContainText('+20.0%');
  await expect(page.locator('.telemetry-card').filter({hasText:'Control loop'})).toContainText('Unavailable');
  await expect(page.locator('.record-top')).toBeEnabled();
  await page.getByRole('button',{name:'BalanceGuard'}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog).toContainText('Controller stateDISARMED');
  await expect(dialog).toContainText('Left commanded PWM+20.0%');
  await expect(dialog).toContainText('Right commanded PWM-8.0%');
  await expect(dialog).toContainText('Physical motor supplyUnknown');
  await expect(dialog).toContainText('Software emergency stopUnavailable');
  await page.clock.runFor(2600);
  await expect(dialog).toContainText('Controller stateUnknown');
  await expect(dialog).toContainText('Left commanded PWMUnknown');
  await connections[0].close();
  await expect(page.locator('.connection')).toHaveText('Disconnected');
  expect(connections).toHaveLength(1);
  expect(sent).toEqual([]);
});

test('live observations survive navigation, export and stay separate across reconnects', async ({ page }, testInfo) => {
  const connections: WebSocketRoute[] = [];
  const sent: string[] = [];
  await page.routeWebSocket('ws://192.168.4.1:81/ws', ws => {
    connections.push(ws); ws.onMessage(message => sent.push(String(message)));
  });
  await page.clock.install();
  await page.goto('/');
  const settings = page.getByRole('button', { name: 'Settings', exact: true });
  await settings.click();
  await page.getByRole('button', { name: 'Live bench Read-only ESP32 telemetry' }).click();
  const record = page.locator('.record-top');
  const status = page.locator('.connection');
  const dialog = page.getByRole('dialog');
  await expect(status).toHaveText('Stale');
  await expect(record).toBeDisabled();

  const sample = (timestamp: number, left: number) => {
    connections.at(-1)!.send(JSON.stringify({ type: 'telemetry', timestamp_ms: timestamp, angle_deg: 1.86,
      target_deg: 0, state: 'DISARMED', motor_left_pct: left, battery_voltage: 11.2 }));
  };
  sample(1000, 0);
  await expect(record).toBeEnabled();
  await record.click();
  sample(1100, -20);
  await navigate(page, 'Advanced Control');
  await expect(page.locator('.recording-float')).toBeVisible();
  await settings.click();
  await expect(page.getByRole('button', { name: 'Save & reconnect' })).toBeDisabled();
  sample(1200, 0);
  await page.clock.runFor(2600);
  await expect(dialog).toContainText('Telemetry went stale');
  await expect(dialog).toContainText('PID configuration unknown');
  await page.screenshot({ path: testInfo.outputPath('bench-observation-review.png') });
  const csv = await downloadedText(page, () => dialog.getByRole('button', { name: 'Export CSV', exact: true }).click());
  expect(csv.trim().split('\n')).toEqual([
    'timestamp_ms,angle_deg,target_deg,angular_velocity_dps,motor_left_pct,motor_right_pct,battery_voltage,control_hz,state',
    '1100,1.86,0,,-20,,11.2,,DISARMED',
    '1200,1.86,0,,0,,11.2,,DISARMED',
  ]);
  await dialog.getByLabel('Recording name').fill('Bench before reconnect');
  await dialog.getByRole('button', { name: 'Save observation' }).click();
  await expect(record).toBeDisabled();
  await connections[0].close();
  await expect(status).toHaveText('Disconnected');

  await page.getByRole('button', { name: 'Save & reconnect' }).click();
  await expect.poll(() => connections.length).toBe(2);
  await expect(record).toBeDisabled();
  sample(0, 0);
  await expect(record).toBeEnabled();
  await expect(page.locator('.recording-float')).toHaveCount(0);
  await record.click();
  sample(100, 0);
  await page.clock.runFor(100);
  await connections[1].close();
  await expect(dialog).toContainText('Connection lost');
  await expect(dialog).toContainText('1 sample');
  await dialog.getByRole('button', { name: 'Save observation' }).click();

  await page.reload();
  await navigate(page, 'Real-time Telemetry');
  await tool(page, 'Recordings');
  const row = page.getByRole('row').filter({ hasText: 'Bench before reconnect' });
  await expect(row).toContainText('Live bench');
  await expect(row).toContainText('Unknown');
  await expect(row.getByRole('checkbox')).toHaveCount(0);
  const summary = await downloadedText(page, () => row.getByTitle('Export experiment summary').click());
  expect(summary).toContain('Endpoint origin: ws://192.168.4.1:81');
  expect(summary).toContain('PID: Unknown');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('balancelab.sessions.v1')!));
  expect(stored.map((entry: { pid: unknown; endedBy: string }) => [entry.pid, entry.endedBy])).toEqual([[null, 'stale'], [null, 'disconnected']]);
  expect(sent).toEqual([]);
});

test('mock bench is labeled across sections and never opens a live socket', async ({ page }) => {
  let sockets = 0;
  await page.routeWebSocket(/.*/, () => { sockets++; });
  await page.goto('/');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('button',{name:'Mock bench Scripted example readings'}).click();
  await navigate(page,'Real-time Telemetry');
  await expect(page.locator('.source-link')).toHaveText('Mock bench');
  await expect(page.locator('.record-top')).toBeDisabled();
  await expect(page.locator('.chart-footer')).toContainText('Mock samples');
  await page.getByRole('button',{name:'BalanceGuard'}).click();
  await expect(page.getByRole('dialog')).toContainText('Scripted example readings');
  expect(sockets).toBe(0);
});

test('layouts, keyboard focus, reduced motion and emergency access', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  for (const mode of ['Overview', 'Guided Learning', 'Real-time Telemetry', 'Advanced Control']) {
    await navigate(page, mode);
    await expect(page.locator('.topbar').getByRole('button', { name: 'Emergency stop', exact: true })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.locator('.topbar').getByRole('button', { name: 'Emergency stop', exact: true })).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath(`${mode.toLowerCase()}.png`), fullPage: true });
  }
  await navigate(page, 'Overview');
  const tour = page.locator('.welcome-actions').getByRole('button', { name: /^(Take a quick tour|Replay tutorial)$/ });
  await tour.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press(i % 2 ? 'Shift+Tab' : 'Tab');
    expect(await dialog.evaluate(node => node.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(tour).toBeFocused();
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
  expect(errors).toEqual([]);
});
