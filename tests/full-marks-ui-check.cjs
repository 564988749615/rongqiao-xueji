'use strict';
// Full-mark template lives in the server default rules (ADR-021): legacy browser templates migrate once,
// saving keeps other custom defaults, and both pages offer the saved template.
// Usage: ZHIXU_DATA_DIR=/tmp/x python3 server.py --port 8880 --no-open & ZHIXU_TEST_URL=http://127.0.0.1:8880 node tests/full-marks-ui-check.cjs
const { chromium } = require('./playwright.cjs');
const assert = require('node:assert/strict');
const base = process.env.ZHIXU_TEST_URL || 'http://127.0.0.1:8880';
const api = async (path, body) => {
  const res = await fetch(
    base + path,
    body === undefined
      ? {}
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  );
  return res.json();
};
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    // A school had customised another default and kept a full-mark template in this browser only.
    const defaults = (await api('/api/default-rules')).rules;
    await api('/api/default-rules', { rules: { ...defaults, cutoff_ratio: 0.25 } });
    const context = await browser.newContext();
    await context.addInitScript(() => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem('rongqiao.fullmarks.template.v1', JSON.stringify({ 语文: 150, 数学: 150, 物理: 80 }));
        sessionStorage.setItem('seeded', '1');
      }
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + '/quick.html');
    await page.waitForFunction(() => window.Z && Z.getFullMarkTemplate());
    let saved = (await api('/api/default-rules')).rules;
    assert.deepEqual(saved.full_marks, { 语文: 150, 数学: 150, 物理: 80 });
    assert.equal(saved.cutoff_ratio, 0.25, 'migration keeps other custom defaults');
    assert.equal(await page.evaluate(() => localStorage.getItem('rongqiao.fullmarks.template.v1')), null);
    console.log('PASS legacy browser template migrated to default rules');

    await page.evaluate(() => Z.setFullMarkTemplate({ 语文: 120, 英语: 120 }));
    saved = (await api('/api/default-rules')).rules;
    assert.deepEqual(saved.full_marks, { 语文: 120, 英语: 120 });
    assert.equal(saved.cutoff_ratio, 0.25, 'saving the template keeps other custom defaults');
    console.log('PASS saving the template updates default rules only for full marks');

    const fresh = await browser.newPage();
    await fresh.goto(base + '/leader.html');
    await fresh.waitForFunction(() => window.Z && Z.getFullMarkTemplate());
    assert.deepEqual(await fresh.evaluate(() => Z.getFullMarkTemplate()), { 语文: 120, 英语: 120 });
    assert.match(await fresh.evaluate(() => window.LeaderRules.ruleMarkPresetsHTML()), /套用已存模板/);
    console.log('PASS another page (and browser) sees the same template');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
  console.log('FULL MARKS CHECK PASSED');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
