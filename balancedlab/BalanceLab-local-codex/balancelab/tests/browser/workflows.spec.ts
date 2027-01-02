import { test, expect, type Page, type WebSocketRoute } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function learning(page: Page, mode: string) {
  await navigate(page, mode);
}
async function navigate(page: Page, name: string) {
  const item = page.locator('.sidebar nav').getByRole('button', { name, exact: true });
  if (!await item.isVisible()) await page.getByRole('button', { name: 'Open navigation' }).click();
  // Off-canvas navigation may still have a visible bounding box to the browser.
  const box = await item.boundingBox();
  if (box && box.x < 0) await page.getByRole('button', { name: 'Open navigation' }).click();
  await item.click();
}
async function downloadedText(page: Page, action: () => Promise<unknown>) {
  const event = page.waitForEvent('download');
  await action();
  const download = await event;
  const path = await download.path();
  expect(path).toBeTruthy();
  return readFile(path!, 'utf8');
}

test('explicit Apply and recording survive presentation changes', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.connection')).toHaveText('Connected');
  await page.locator('#friendly-kp').fill('40');
  await expect(page.locator('.student-controls')).toContainText('Applied: 32.0');
  await page.getByRole('button', { name: 'Apply settings', exact: true }).click();
  await expect(page.locator('.student-controls')).toContainText('Applied: 40.0');
  await page.locator('.record-top').click();
  for (const mode of ['Learn', 'Engineer', 'Play']) {
    await learning(page, mode);
    await expect(page.locator('.recording-float')).toBeVisible();
    await expect(page.locator(mode === 'Engineer' ? '#kp-number' : '#friendly-kp')).toHaveValue('40');
    if (mode === 'Engineer') {
      await page.getByRole('tab', { name: 'PID Studio' }).click();
      await expect(page.locator('.tuning-grid')).toContainText('Live pitch');
      await page.getByRole('button', { name: 'Mark release', exact: true }).click();
    }
  }
  await expect(page.locator('.recording-float')).toContainText('s');
  await page.locator('.record-top').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const csv = await downloadedText(page, () => page.getByRole('dialog').getByRole('button', { name: 'Export CSV', exact: true }).click());
  expect(csv.split('\n').filter(row => row.endsWith(',release'))).toHaveLength(1);
  await page.getByRole('button', { name: 'Save experiment', exact: true }).click();
  await page.reload();
  await navigate(page, 'Results');
  await expect(page.locator('.student-results')).toContainText('Run 1');
});

test('completed and interrupted challenges, saved results and exports', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await expect(page.locator('.connection')).toHaveText('Connected');
  await navigate(page, 'Experiments');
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
  await learning(page, 'Engineer');
  await navigate(page, 'Results');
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

test('mock live transport requires confirmation and ack; stale recording stops', async ({ page }) => {
  let socket!: WebSocketRoute;
  const sent: { id: number; action: string }[] = [];
  let timestamp = 0;
  await page.routeWebSocket('wss://robot.local/ws', ws => {
    socket = ws;
    ws.onMessage(message => { sent.push(JSON.parse(String(message))); });
  });
  await page.goto('/');
  await navigate(page, 'Settings');
  await page.getByRole('button', { name: 'Live robot ESP32 WebSocket telemetry' }).click();
  await expect(page.locator('.connection')).toHaveText('Stale');
  const timer = setInterval(() => socket?.send(JSON.stringify({ type: 'telemetry', timestamp_ms: timestamp += 100, angle_deg: 0, target_deg: 0, angular_velocity_dps: 0, state: 'ARMED' })), 100);
  try {
    await expect(page.locator('.connection')).toHaveText('Connected');
    await navigate(page, 'Play');
    await page.getByRole('button', { name: 'Apply settings', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('Confirm a live robot command');
    expect(sent).toHaveLength(0);
    await page.getByRole('button', { name: 'Confirm & send', exact: true }).click();
    await expect.poll(() => sent.length).toBe(1);
    await expect(page.locator('.student-controls')).toContainText('Applied: Unknown');
    socket.send(JSON.stringify({ type: 'ack', id: sent[0].id, ok: true }));
    await expect(page.locator('.student-controls')).toContainText('Applied: 32.0');
    await page.getByRole('button', { name: 'Start control', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('Confirm a live robot command');
    await page.getByRole('dialog').getByRole('button', { name: 'Emergency stop', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => sent.at(-1)?.action).toBe('estop');
    expect(sent.some(command => command.action === 'start')).toBe(false);
    socket.send(JSON.stringify({ type: 'ack', id: sent.at(-1)!.id, ok: true }));
    await page.locator('.record-top').click();
    await expect(page.locator('.recording-float')).toBeVisible();
    await page.waitForTimeout(250);
    clearInterval(timer);
    await expect(page.locator('.connection')).toHaveText('Stale');
    await expect(page.getByRole('dialog')).toContainText('Save your experiment');
    await page.getByRole('dialog').getByRole('button', { name: 'Emergency stop', exact: true }).click();
    await expect.poll(() => sent.at(-1)?.action).toBe('estop');
    socket.send(JSON.stringify({ type: 'ack', id: sent.at(-1)!.id, ok: true }));
  } finally { clearInterval(timer); }
});

test('layouts, keyboard focus, reduced motion and emergency access', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  for (const mode of ['Play', 'Learn', 'Engineer']) {
    await learning(page, mode);
    await expect(page.locator('.topbar').getByRole('button', { name: 'Emergency stop', exact: true })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.locator('.topbar').getByRole('button', { name: 'Emergency stop', exact: true })).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath(`${mode.toLowerCase()}.png`), fullPage: true });
  }
  await learning(page, 'Play');
  const tour = page.getByRole('button', { name: /^(Quick tour|Replay tutorial)$/ });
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

test('ESP32 bench shows fresh angle telemetry and never sends robot commands', async ({ page }) => {
  let socket: WebSocketRoute | undefined;
  let connections = 0;
  const sent: string[] = [];
  await page.routeWebSocket('ws://192.168.4.1:81/ws', ws => {
    socket = ws;
    connections++;
    ws.onMessage(message => sent.push(String(message)));
  });
  await page.goto('/');
  await navigate(page, 'Settings');
  await page.getByRole('button', { name: 'Connect ESP32 bench' }).click();
  await expect.poll(() => connections).toBe(1);
  const bench = page.getByRole('region', { name: 'ESP32 bench connection' });
  await expect(bench.getByRole('status')).toContainText('Waiting for fresh');
  socket!.send(JSON.stringify({
    type: 'telemetry', timestamp_ms: 100, angle_deg: 12.5, target_deg: 0,
    angular_velocity_dps: 3, state: 'DISARMED',
  }));
  await expect(bench.getByRole('status')).toContainText('Receiving fresh IMU telemetry');
  await expect(page.locator('.telemetry-card').filter({ hasText: 'Tilt angle' })).toContainText('12.50');
  await expect(page.locator('.record-top')).toBeDisabled();
  await page.locator('.topbar').getByRole('button', { name: 'Emergency stop' }).click();
  await expect(page.getByText('Bench telemetry is read-only.', { exact: false })).toBeVisible();
  expect(sent).toHaveLength(0);
  await expect(bench.getByRole('status')).toContainText('Waiting for fresh');
  await bench.getByRole('button', { name: 'Reconnect bench' }).click();
  await expect.poll(() => connections).toBe(2);
  await bench.getByRole('button', { name: 'Return to Simulation' }).click();
  await expect(bench).toHaveCount(0);
  await expect(page.locator('.mode-chip')).toHaveText('SIMULATION');
});

test('ESP32 tuning waits for acknowledgement and retains gains on refusal', async ({ page }) => {
  let socket: WebSocketRoute | undefined;
  const commands: { id: number; action: string; parameters: unknown }[] = [];
  await page.routeWebSocket('ws://192.168.4.1:81/ws', ws => {
    socket = ws;
    ws.onMessage(data => commands.push(JSON.parse(String(data))));
  });
  await page.goto('/');
  await navigate(page, 'Settings');
  await page.getByRole('button', { name: 'Tune ESP32 PID' }).click();
  let timestamp = 0;
  let state = 'DISARMED';
  const timer = setInterval(() => socket?.send(JSON.stringify({
    type: 'telemetry', timestamp_ms: timestamp += 100, angle_deg: 2, target_deg: 0,
    angular_velocity_dps: 0, battery_voltage: 11.34, state,
  })), 100);
  try {
    await expect(page.locator('.connection')).toHaveText('Connected');
    await expect(page.locator('.telemetry-card').filter({ hasText: 'Battery voltage' })).toContainText('11.34');
    await page.locator('#kp-number').fill('3');
    const apply = page.getByRole('button', { name: 'Apply parameters' });
    const confirm = page.getByRole('button', { name: 'Confirm & send' });
    await apply.click();
    expect(commands).toHaveLength(0);
    await confirm.click();
    await expect.poll(() => commands.length).toBe(1);
    expect(commands[0].action).toBe('pid');
    expect(commands[0].parameters).toEqual({ kp: 3, ki: 0.4, kd: 0.15 });
    socket!.send(JSON.stringify({ type: 'ack', id: commands[0].id, ok: true }));
    await expect(page.locator('.pid-panel')).toContainText('Synced');
    await page.locator('#kp-number').fill('4');
    await apply.click();
    await confirm.click();
    await expect.poll(() => commands.length).toBe(2);
    socket!.send(JSON.stringify({ type: 'ack', id: commands[1].id, ok: false, error: 'Controller stopped' }));
    await expect(page.locator('.toast')).toContainText('Controller stopped');
    await expect(page.locator('.pid-panel')).toContainText('Applied: 3.0');
    await expect(page.locator('.pid-panel')).toContainText('Applied: 0.15');
    await expect(page.getByRole('button', { name: 'Arm motors', exact: true })).toBeDisabled();
    await page.locator('#kp-number').fill('3');
    for (const [label, action, next] of [
      ['Arm motors', 'arm', 'ARMED'], ['Start balancing', 'start', 'BALANCING'],
      ['Stop and disarm', 'stop', 'DISARMED'],
    ]) {
      await page.getByRole('button', { name: label, exact: true }).click();
      if (action !== 'stop') await confirm.click();
      await expect.poll(() => commands.at(-1)?.action).toBe(action);
      socket!.send(JSON.stringify({ type: 'ack', id: commands.at(-1)!.id, ok: true }));
      state = next;
      await expect(page.getByRole('region', { name: 'ESP32 PID tuning' })).toContainText(next);
      if (state !== 'DISARMED') await expect(apply).toBeDisabled();
    }
  } finally { clearInterval(timer); }
});
