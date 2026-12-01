'use strict';
// Smoke check for every leader.html view and the brief/print/prompt/level modules.
// Seeds two exams through the API, then visits each view and tab; fails on any page error,
// failed /api request, or a view that renders nothing.
// Usage: ZHIXU_DATA_DIR=/tmp/x python3 server.py --port 8880 --no-open &
//        ZHIXU_TEST_URL=http://127.0.0.1:8880 node tests/leader-smoke-check.cjs
const { chromium } = require('./playwright.cjs');
const assert = require('node:assert/strict');
const base = process.env.ZHIXU_TEST_URL || 'http://127.0.0.1:8880';
if (!/^http:\/\/127\.0\.0\.1:88[89]\d$/.test(base)) throw new Error('Use an isolated test server on port 8880-8899.');

const csv = rows => Buffer.from(rows.join('\n') + '\n').toString('base64');
const header = '班级,学号,姓名,语文,数学,英语,物理';
const exam1 = [
  header,
  '01,S1,甲,90,80,70,60',
  '01,S2,乙,60,85,75,50',
  '02,S3,丙,88,92,64,70',
  '02,S4,丁,30,50,40,20',
  '03,S5,戊,70,77,66,55',
  '03,S6,己,95,99,90,78',
];
const exam2 = [
  header,
  '01,S1,甲,95,82,71,66',
  '01,S2,乙,58,80,79,40',
  '02,S3,丙,85,95,60,72',
  '02,S4,丁,40,55,45,30',
  '03,S5,戊,72,70,70,52',
  '03,S6,己,91,97,93,80',
];

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const failures = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.on('pageerror', err => failures.push(`pageerror: ${err.message}`));
    page.on('response', res => {
      if (res.url().includes('/api/') && res.status() >= 500) failures.push(`HTTP ${res.status()} ${res.url()}`);
    });
    await page.goto(`${base}/leader.html`);
    const ids = await page.evaluate(
      async ({ exams }) => {
        const out = [];
        for (const [name, date, content] of exams) {
          const post = async (path, body) => {
            const r = await fetch(path, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            });
            const j = await r.json();
            if (!r.ok) throw new Error(j.error);
            return j;
          };
          const ds = await post('/api/import', {
            filename: `${name}.csv`,
            content,
            metadata: { name, grade: '初二', date },
          });
          out.push((await post('/api/exams', { dataset: ds })).id);
        }
        return out;
      },
      {
        exams: [
          ['冒烟一 初二上', '2026-09-01', csv(exam1)],
          ['冒烟二 初二上', '2026-11-01', csv(exam2)],
        ],
      }
    );
    assert.equal(ids.length, 2);

    await page.goto(`${base}/leader.html?exam=${encodeURIComponent(ids[1])}`);
    // 教研记录 is not in the menu: it opens from 数据管理 → 更多工具 (after 'data').
    const views = ['overview', 'compare', 'brief', 'trends', 'reports', 'data', 'notes'];
    for (const view of views) {
      if (view === 'notes') await page.locator('.more-tools > summary').click();
      await page.locator(`[data-view="${view}"]`).first().click();
      await page.waitForTimeout(400);
      const text = (await page.locator('#view-content').innerText()).trim();
      if (text.length < 20) failures.push(`view ${view} rendered empty`);
      console.log(`PASS view ${view}`);
      if (view === 'compare') {
        for (const tab of ['classes', 'students', 'items']) {
          const t = page.locator(`[data-action="compare-tab"][data-tab="${tab}"]`);
          if (await t.count()) {
            await t.first().click();
            await page.waitForTimeout(250);
            console.log(`PASS compare tab ${tab}`);
          }
        }
      }
      if (view === 'reports') {
        const tabs = page.locator('[data-action="report-tab"]');
        for (let i = 0; i < (await tabs.count()); i += 1) {
          await tabs.nth(i).click();
          await page.waitForTimeout(150);
        }
        console.log(`PASS report tabs ×${await tabs.count()}`);
      }
      if (view === 'brief') {
        // Exercise every brief action (print templates, prompts, level tables, studio); close popups and drawers.
        const skipped = [];
        const actions = await page
          .locator('#view-content button[data-action]')
          .evaluateAll(els =>
            [
              ...new Set(els.filter(el => el.offsetParent !== null && !el.disabled).map(el => el.dataset.action)),
            ].filter(a => !/navigate|jump|zip|download/.test(a))
          );
        await page.goto(`${base}/leader.html?exam=${encodeURIComponent(ids[1])}&view=brief`);
        await page.locator('#view-content button[data-action]').first().waitFor();
        for (const action of actions) {
          await page.evaluate(() =>
            document.querySelectorAll('#view-content details').forEach(d => {
              d.open = true;
            })
          );
          if (!(await page.locator(`#view-content button[data-action="${action}"]:visible`).count())) {
            skipped.push(action);
            continue;
          }
          const popupPromise = context.waitForEvent('page', { timeout: 1500 }).catch(() => null);
          await page
            .locator(`#view-content button[data-action="${action}"]:visible`)
            .first()
            .click({ timeout: 3000, force: true })
            .catch(err => failures.push(`click ${action}: ${err.message.split('\n').slice(0, 8).join(' | ')}`));
          const popup = await popupPromise;
          if (popup) {
            popup.on('pageerror', err => failures.push(`popup ${action}: ${err.message}`));
            await popup.waitForLoadState().catch(() => {});
            await popup.close();
          }
          await page.waitForTimeout(200);
          await page.goto(`${base}/leader.html?exam=${encodeURIComponent(ids[1])}&view=brief`);
          await page.locator('#view-content button[data-action]').first().waitFor();
          await page.evaluate(() =>
            document.querySelectorAll('#view-content details').forEach(d => {
              d.open = true;
            })
          );
        }
        console.log(
          `PASS brief actions ×${actions.length - skipped.length}: ${actions.filter(a => !skipped.includes(a)).join(' ')}${skipped.length ? ` (not visible after reload: ${skipped.join(' ')})` : ''}`
        );
      }
    }
    // 优生追踪: tab renders and both print buttons open a one-page-per-class document without script errors.
    await page.goto(`${base}/leader.html?exam=${encodeURIComponent(ids[1])}&view=brief`);
    await page.locator('[data-action="brief-section"][data-section="elite"]').click();
    await page.locator('.ep-page').first().waitFor();
    const eliteText = await page.locator('.ep-page').innerText();
    for (const part of ['班主任：', '总分 A1 / A2 人数变化', '优生集中数', '总分档', 'A1+A2', '学科A1'])
      if (!eliteText.includes(part)) failures.push(`elite tab: missing ${part}`);
    for (const action of ['print-elite-current', 'print-elite-report']) {
      const [popup] = await Promise.all([
        context.waitForEvent('page'),
        page.locator(`[data-action="${action}"]`).click(),
      ]);
      popup.on('pageerror', err => failures.push(`popup ${action}: ${err.message}`));
      await popup.waitForLoadState();
      if (!(await popup.locator('.ep-page').count())) failures.push(`${action}: no pages`);
      await popup.close();
    }
    // 重点人头: paste one student, he is matched, and the 重点人头 scope lists him with the 重点 tag.
    await page.locator('[data-action="open-key-students"]').first().click();
    await page.locator('#key-students-text').fill('02 丙');
    await page.locator('[data-action="key-paste"]').click();
    await page.locator('.key-drawer').getByText('✓').first().waitFor();
    await page.locator('[data-action="close-drawer"]').first().click();
    await page.locator('[data-action="elite-scope"][data-scope="key"]').click();
    await page.locator('.ep-page').first().waitFor();
    await page.locator('.ep-page').getByText('重点人头升降').waitFor();
    await page.locator('[data-action="elite-view"][data-view="teacher"]').click();
    await page.locator('[data-action="elite-view"][data-view="teacher"].active').waitFor();
    // 班级目标: paste "班级 前170目标 前320目标" from Excel, it fills the table, save, and see it on the page.
    await page.locator('[data-action="open-class-targets"]').click();
    const firstCls = await page.locator('[data-target-kind="top"]').first().getAttribute('data-target-class');
    await page.locator('#class-targets-text').fill(`${firstCls}\t3\t5`);
    await page.locator('[data-action="paste-class-targets"]').click();
    if ((await page.locator('[data-target-kind="top2"]').first().inputValue()) !== '5')
      failures.push('class targets: pasted 前320 target not filled');
    await page.locator('[data-action="save-class-targets"]').click();
    await page.locator('.ep-target').first().getByText('目标').waitFor();
    console.log('PASS elite tracking tab and prints');
    // Parents' card package is zipped in the browser (ADR-022).
    await page.goto(`${base}/leader.html?exam=${encodeURIComponent(ids[1])}&view=brief`);
    await page.locator('details.print-menu > summary').first().click();
    await page.locator('[data-action="open-student-cards"]').first().click();
    const [zipDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-action="download-student-cards-zip"]').click(),
    ]);
    const zipBytes = require('node:fs').readFileSync(await zipDownload.path());
    assert.match(zipDownload.suggestedFilename(), /家长版个人诊断卡\(一人一档\)\.zip$/);
    assert.equal(zipBytes.subarray(0, 2).toString(), 'PK');
    assert.equal(zipBytes.readUInt16LE(zipBytes.length - 12), 3, 'readme + 2 students of class 01');
    console.log('PASS parents card ZIP generated in browser');
    await page.locator('[data-action="close-drawer"]').first().click();
    // 口径参数表 export → import round trip through Z.downloadRulesFile / Z.readRulesFile.
    await page.goto(`${base}/leader.html?exam=${encodeURIComponent(ids[1])}&view=compare`);
    await page.locator('[data-action="rules"]').first().click();
    await page.locator('#rules-form').waitFor();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-rules-io="export"]').click(),
    ]);
    const exported = JSON.parse(require('node:fs').readFileSync(await download.path(), 'utf8'));
    assert.equal(exported.format, 'rongqiao-rules');
    await page.locator('#rules-import-file').setInputFiles(await download.path());
    await page.waitForTimeout(400);
    if (await page.locator('#rules-error:not([hidden])').count()) failures.push('rules import reported an error');
    console.log('PASS rules file export/import');
    await page.locator('[data-action="close-drawer"]').first().click();
    await page.locator('[data-view="trends"]').first().click();
    const historyBtn = page.locator('[data-action="history"]');
    if (await historyBtn.count()) {
      await historyBtn.first().click();
      await page.waitForTimeout(600);
      console.log('PASS history generation');
    }
  } finally {
    await browser.close();
  }
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
  console.log('LEADER SMOKE PASSED');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
