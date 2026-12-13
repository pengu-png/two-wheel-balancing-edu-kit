import {test,expect} from '@playwright/test';
import {createRun, templates} from '../../src/lib/studio';

test('compile C++ controllers locally and verify PD, diagnostics and cancellation',async({page},info)=>{
  test.skip(info.project.name!=='desktop','Exercise real Clang once.');
  test.setTimeout(180000);
  await page.goto('/');
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
  await click('Advanced Control');
  const log=page.locator('.studio-console');
  for (const name of ['PD check','Bang-bang','State feedback','Cascaded','Fuzzy']) {
    await click(name);
    await click('Compile & Run');
    await expect(log).toContainText(/Complete\.|Fall limit|Console.*error/i,{timeout:50000});
    expect(await log.innerText()).toMatch(/Complete\.|Fall limit/);
    const pending=page.waitForEvent('download');
    await click('Export run');
    const file=await (await pending).path();
    const result=JSON.parse(await (await import('node:fs/promises')).readFile(file,'utf8'));
    console.log(name,result.ms,result.trial.at(-1).angle_deg,result.trial.at(-1).position_m);
    if(name==='PD check'){
      const reference=createRun(templates.PD);
      for(let i=0;i<60;i++) reference.advance();
      const expected=reference.snapshot().trial;
      expect(result.trial).toHaveLength(expected.length);
      expected.forEach((sample,i)=>expect(Math.abs(sample.angle_deg-result.trial[i].angle_deg)).toBeLessThan(.001));
      await page.getByLabel('Experiment name').fill('Compiled PD');
      await click('Save experiment');
      await expect(page.getByText('Saved to Experiment Library.')).toBeVisible();
    }
  }
  await page.locator('#law').fill('float update(const RobotState& s){return s.unknown;}');
  await click('Compile & Run');
  await expect(log).toContainText('unknown',{timeout:30000});
  await click('Restore example');
  await click('Compile & Run');
  await click('Stop');
  await expect(log).toContainText('Stopped.');
});
