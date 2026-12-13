import {test,expect} from '@playwright/test';

test('configure estimated physics without changing PID and capture motion',async({page},info)=>{
  await page.goto('/');
  await expect(page.locator('.physics-motion')).toContainText('Drive torque');
  const settings=page.getByRole('button',{name:'Settings',exact:true});
  await settings.click();
  const mass=page.getByLabel('Body mass (kg)');
  await mass.fill('0');
  expect(await mass.evaluate(el=>(el as HTMLInputElement).checkValidity())).toBe(false);
  await mass.fill('0.87');
  await page.locator('.physics-panel').screenshot({path:info.outputPath('parameters.png')});
  const apply=page.getByRole('button',{name:'Apply physics'});
  await apply.click();
  await expect(page.getByText(/Physics applied/)).toBeVisible();
  await page.getByRole('button',{name:'Record experiment'}).click();
  await expect(apply).toBeDisabled();
  await page.getByRole('navigation',{name:'Workspace sections'}).getByRole('button',{name:'Overview',exact:true}).click();
  await expect(page.locator('.student-controls')).toContainText('Applied: 32.0');
  await page.locator('.physics-motion').screenshot({path:info.outputPath('motion.png')});
  await page.waitForTimeout(250);
  await page.locator('.topbar').getByRole('button',{name:'Stop recording'}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Save experiment',exact:true}).click();
  const [run]=await page.evaluate(()=>JSON.parse(localStorage.getItem('balancelab.sessions.v1')!));
  expect(run.model).toContain('"mass":0.87');
  expect(run.samples[0].position_m).toBeGreaterThan(0);
  await settings.click();
  await expect(mass).toHaveValue('0.87');
});
