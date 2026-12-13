import { test,expect,type Page } from '@playwright/test';

async function guided(page:Page){
  await page.getByRole('navigation',{name:'Workspace sections'}).getByRole('button',{name:'Guided Learning'}).click();
}

test('prediction, measured response, feedback and saved progress',async({page},info)=>{
  await page.goto('/');
  await page.locator('#friendly-kp').fill('43');
  await guided(page);
  await page.getByRole('button',{name:'Start lesson'}).click();
  const lesson=page.locator('.p-lesson');
  const release=page.getByRole('button',{name:'Release robot'});
  await expect(release).toBeDisabled();
  await lesson.screenshot({path:info.outputPath('predict.png')});
  await page.getByRole('radio',{name:'It stays at 8°'}).press('Space');
  await release.click();
  await expect(lesson).toContainText('40° in 0.24 s');
  await page.getByRole('button',{name:'Kp 48'}).click();
  await page.getByRole('button',{name:'Run P control'}).click();
  await expect(lesson).toContainText('crossed upright 16 times');
  const slider=page.getByRole('slider',{name:'Inspect Kp 48 sample'});
  await slider.press('Home');
  await expect(slider).toHaveAttribute('aria-valuetext','0 milliseconds, 8.0 degrees');
  await page.getByRole('button',{name:'Inspect first crossing'}).click();
  await expect(slider).not.toHaveValue('0');
  await page.getByRole('button',{name:'The correction stays constant'}).click();
  await expect(lesson).toContainText('Try again');
  await lesson.screenshot({path:info.outputPath('compare.png')});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.reload();
  await guided(page);
  await page.getByRole('button',{name:'Continue lesson'}).click();
  await expect(lesson).toContainText('It stays at 8°');
  await page.getByRole('button',{name:/still has momentum/}).click();
  await expect(lesson).toContainText('Lesson complete');
  await page.reload();
  await guided(page);
  await page.getByRole('button',{name:'Review lesson'}).click();
  await expect(lesson).toContainText('Momentum carries it through');
  await expect(page.locator('.topbar').getByRole('button',{name:'Emergency stop'})).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('balancelab.sessions.v1'))).toBeNull();
});

test('preserve unreadable progress and gate experiments on bench sources',async({page})=>{
  const key='balancelab.lesson.pendulum-v1.proportional.v1';
  await page.addInitScript(k=>localStorage.setItem(k,'{bad'),key);
  await page.goto('/');
  await guided(page);
  await page.getByRole('button',{name:'Start lesson'}).click();
  await expect(page.locator('.p-lesson')).toContainText('Progress will stay in this tab');
  await page.getByRole('radio',{name:'It falls further'}).check();
  await page.getByRole('button',{name:'Release robot'}).click();
  expect(await page.evaluate(k=>localStorage.getItem(k),key)).toBe('{bad');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('button',{name:'Mock bench Scripted example readings'}).click();
  await guided(page);
  await page.getByRole('button',{name:'Continue lesson'}).click();
  await expect(page.locator('.p-lesson')).toContainText('Choose Simulation');
  await expect(page.getByRole('button',{name:'Run P control'})).toHaveCount(0);
  await expect(page.locator('.source-link')).toHaveText('Mock bench');
});
