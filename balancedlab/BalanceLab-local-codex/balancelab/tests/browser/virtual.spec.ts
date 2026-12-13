import { test, expect, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

test('local emulator shares a stream, preserves capture boundaries and recovers', async ({page, context}, info) => {
  // A single server owns the port while the browser exercises all three widths.
  const server = spawn(process.execPath, ['virtual-robot.mjs']);
  const sent: string[] = [];
  async function observe(tab: Page) {
    tab.on('websocket', socket => socket.on('framesent', f => sent.push(String(f.payload))));
    await tab.goto('/');
    await tab.getByRole('button',{name:'Settings',exact:true}).click();
    await tab.getByRole('button',{name:/Virtual Robot Local/}).click();
    await expect(tab.locator('.connection')).toHaveText('Connected');
  }
  const inject = (scenario:string) => server.stdin.write(scenario+'\n');
  const panel = page.locator('.virtual-device');
  const status = page.locator('.connection');
  const record = page.getByRole('button',{name:'Record observation'});
  const save = page.getByRole('button',{name:'Save observation'});
  try {
    await Promise.race([once(server.stdout,'data'), once(server,'exit').then(() => { throw Error('Cannot start emulator. Check port 8787.'); })]);
    await observe(page);
    const other = await context.newPage();
    await observe(other);
    await expect(panel).toContainText('Observers2');
    await expect(page.getByText('Virtual Robot selected.')).toBeHidden();
    for (const width of [1440,768,390]) {
      await page.setViewportSize({width,height:1000});
      await expect(panel).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await panel.screenshot({path:info.outputPath('virtual-'+width+'.png')});
    }
    await other.close();
    await expect(panel).toContainText('Observers1');
    inject('physics');
    await expect(panel).toContainText('Scenariophysics');
    await expect(panel).toContainText(/Ticks L \/ R[1-9]/);
    inject('loss');
    await expect(panel).toContainText(/Missing frames[1-9]/);
    inject('encoder');
    await expect(panel).toContainText('Ticks L / R— / —');
    inject('delay');
    await expect(panel).toContainText('Scenariodelay');
    inject('normal');
    await expect(panel).toContainText('Scenarionormal');
    for (const [scenario,reason] of [['imu','Telemetry went stale'],['restart','Device timestamp moved backwards'],['disconnect','Connection lost']]) {
      await record.click();
      await expect(page.getByRole('button',{name:'Stop recording'})).toBeVisible();
      await page.waitForTimeout(350);
      inject(scenario);
      await expect(page.getByRole('dialog')).toContainText(reason);
      inject('normal');
      await save.click();
      await expect(status).toHaveText('Connected');
      await expect(record).toBeEnabled();
    }
    const sessions = await page.evaluate(() => JSON.parse(localStorage.getItem('balancelab.sessions.v1')!));
    expect(sessions.map((s:{mode:string;endedBy:string}) => [s.mode,s.endedBy])).toEqual([
      ['VIRTUAL','stale'],['VIRTUAL','timestamp-reset'],['VIRTUAL','disconnected']]);
    expect(sessions[0].samples[0].virtual.sequence).toBeGreaterThan(0);
    await page.reload();
    await expect(page.locator('.connection')).toHaveText('Connected');
    await page.getByRole('navigation',{name:'Workspace sections'}).getByRole('button',{name:'Real-time Telemetry'}).click();
    await page.locator('.section-tools').getByRole('button',{name:'Recordings'}).click();
    await expect(page.getByRole('row').filter({hasText:'Virtual Robot'})).toHaveCount(3);
    expect(sent).toEqual([]);
  } finally {
    server.kill();
  }
});
