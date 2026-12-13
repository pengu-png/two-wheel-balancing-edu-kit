import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test('save two runs, compare, export and reload a controller',async({page},info)=>{
  await page.clock.install();
  await page.goto('/');
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
  await click('Advanced Control');
  for(const [name,tab] of [['PD tuning','PD'],['PID reference','PID']]){
    await click(tab);
    await click('Run');
    await page.clock.runFor(6100);
    await expect(page.locator('.studio-console')).toContainText('Complete.');
    await page.getByLabel('Experiment name').fill(name);
    await click('Save experiment');
    await expect(page.getByText('Saved to Experiment Library.')).toBeVisible();
  }
  await page.reload();
  await click('Real-time Telemetry');
  await click('Studio experiments');
  await page.getByLabel('Compare PD tuning').check();
  await page.getByLabel('Compare PID reference').check();
  await expect(page.getByText('Complete runs under matching conditions.')).toBeVisible();
  await page.locator('.experiment-table').screenshot({path:info.outputPath('comparison.png')});
  const pending=page.waitForEvent('download');
  await click('Download report');
  const report=await readFile(await (await pending).path(),'utf8');
  expect(report).toContain('Complete runs'.toLowerCase());
  expect(report).toContain('PD tuning');
  expect(report).toContain('PID reference');
  expect(report).toContain('0.08 * 0.8 * integral');
  await page.locator('.experiment-entry').filter({hasText:'PID reference'}).getByRole('button',{name:'Use controller'}).click();
  await expect(page.getByLabel(/Motor duty/)).toHaveValue(/0.08 \* 0.8 \* integral/);
});
