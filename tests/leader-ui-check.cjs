'use strict';
// Run only against a dedicated test database: ZHIXU_DATA_DIR=/tmp/zhixu-leader-test python server.py --port 8880 --no-open
const path = require('node:path'),
  fs = require('node:fs'),
  assert = require('node:assert/strict');
const { chromium } = require('./playwright.cjs');
const base = process.env.ZHIXU_TEST_URL || 'http://127.0.0.1:8880';
if (!/^http:\/\/127\.0\.0\.1:(8880|8881|8882)$/.test(base))
  throw new Error('Use an isolated test server on port 8880, 8881, or 8882.');
const evidence = process.env.ZHIXU_EVIDENCE_DIR || path.join(require('node:os').tmpdir(), 'zhixu-evidence', 'leader');
fs.mkdirSync(evidence, { recursive: true });
const outcomes = [];
const record = name => {
  outcomes.push(name);
  console.log('PASS ' + name);
};
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    const page = await context.newPage(),
      errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/leader.html');
    await page.locator('[data-view="data"]').first().click();
    await page.locator('#import-form').waitFor();
    await page.locator('[data-action="example"]').click();
    await page.getByText('检查完成，等待保存').waitFor();
    await page.locator('#import-name').fill('隔离验收 · 初三定时二');
    await page.locator('[data-action="save-import"]').click();
    await page.getByRole('heading', { name: '总分班级梯队对比', exact: true }).waitFor();
    assert.match(await page.locator('.brief-kpi-strip').innerText(), /942\s*人/);
    record('导入待确认后保存，22班942人');
    const examId = await page.locator('#exam-select').inputValue();
    await page.evaluate(() =>
      localStorage.setItem('zhixu-leader-ui', JSON.stringify({ view: 'notes', examId: 'stale-id' }))
    );
    await page.goto(base + '/leader.html?exam=' + encodeURIComponent(examId));
    await page.getByRole('heading', { name: '总分班级梯队对比', exact: true }).waitFor();
    assert.equal(await page.locator('#exam-select').inputValue(), examId);
    record('快速出表链接优先选择指定考试');
    await page.locator('[data-action="rules"]').first().click();
    await page.locator('#rules-form').waitFor();
    await page.locator('[data-action="twenty-classes"]').click();
    await page.screenshot({ path: path.join(evidence, 'rules-common.png') });
    await page.locator('[data-rules-tab="subjects"]').click();
    await page.locator('[name="fullmark"][data-subject="数学"]').fill('150');
    await page.screenshot({ path: path.join(evidence, 'rules-subjects.png') });
    await page.locator('[data-rules-tab="grades"]').click();
    await page.locator('[data-grade-add="abc"]').click();
    assert.equal(await page.locator('#rules-abc-body tr').count(), 4);
    await page.locator('[data-rules-grade-preset="2040"]').click();
    assert.equal(await page.locator('#rules-abc-body tr').count(), 3);
    await page.screenshot({ path: path.join(evidence, 'rules-grades.png') });
    assert.equal(await page.locator('#rules-form').evaluate(x => x.checkValidity()), true);
    await page.locator('#rules-form [type="submit"]').click();
    await page.waitForFunction(() => document.querySelector('#drawer-overlay').hidden);
    assert.match(await page.locator('.brief-kpi-strip').innerText(), /878\s*人/);
    assert.match(await page.locator('.brief-kpi-strip').innerText(), /527\s*分/);
    await page.reload();
    await page.locator('#scope-description').filter({ hasText: '20个班' }).waitFor();
    record('20班878人、527分与满分口径保存并刷新重读');
    await page.selectOption('#subject-select', '数学');
    await page.getByRole('heading', { name: '数学班级梯队对比', exact: true }).waitFor();
    assert.match(await page.locator('.brief-kpi-strip').innerText(), /119\s*分/);
    assert.match(await page.locator('.brief-kpi-strip').innerText(), /264\s*人/);
    await page.locator('[data-action="copy-classes"]').click();
    assert.equal((await page.evaluate(() => navigator.clipboard.readText())).split('\n').length, 21);
    record('数学边界119、264人及整表复制');
    await page.locator('[data-action="class-detail"]').first().click();
    await page.locator('[data-action="achiever-detail"]').first().click();
    assert.match(await page.locator('#drawer-title').innerText(), /达标名单/);
    await page.locator('[data-action="close-drawer"]').click();
    record('班级下钻到达标学生名单');
    await page.locator('.nav-button[data-view="data"]').click();
    await page.locator('.more-tools > summary').click();
    await page.locator('.more-tools [data-view="notes"]').click();
    await page.locator('#note-text').fill('隔离验收：核实缺考后开展学科教研。');
    await page.locator('#note-form [type="submit"]').click();
    await page.getByText('隔离验收：核实缺考后开展学科教研。', { exact: true }).waitFor();
    await page.locator('#note-text').fill('隔离验收：最新跟进排在第一条。');
    await page.locator('#note-form [type="submit"]').click();
    await page.getByText('隔离验收：最新跟进排在第一条。', { exact: true }).waitFor();
    await page.reload();
    assert.match(await page.locator('.note-card').first().innerText(), /最新跟进排在第一条/);
    await page.locator('[data-action="edit-note"]').first().click();
    await page.locator('#edit-note-form textarea').fill('隔离验收：已编辑的最新跟进。');
    await page.locator('#edit-note-form [type="submit"]').click();
    await page.getByText('隔离验收：已编辑的最新跟进。', { exact: true }).waitFor();
    await page.locator('[data-action="delete-note"]').last().click();
    await page.locator('[data-action="delete-note"]').last().filter({ hasText: '确认删除' }).waitFor();
    await page.locator('[data-action="delete-note"]').last().click();
    await page.locator('#z-notice').filter({ hasText: '教研记录已删除' }).waitFor();
    assert.equal(await page.locator('.note-card').count(), 1);
    record('教研记录新增、排序、编辑与删除正常');
    await page.locator('[data-view="trends"]').first().click();
    await page.locator('[data-action="history"]').click();
    await page.getByText('没有可关联的学生历史记录。请导入包含稳定学号或班级姓名的考试表。').waitFor();
    record('匿名数据不强行匹配跨考试学生');
    await page.locator('[data-view="reports"]').first().click();
    await page.locator('[data-action="report-tab"][data-table="effective"]').click();
    const [csv] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-action="csv-report"]').click(),
    ]);
    assert.match(csv.suggestedFilename(), /\.csv$/);
    const [print] = await Promise.all([
      page.waitForEvent('popup'),
      page.locator('[data-action="print-report"]').click(),
    ]);
    await print.getByRole('button', { name: '打印 / 存为 PDF' }).waitFor();
    assert.equal(await print.locator('tbody tr').count(), 21);
    await print.close();
    const [xlsx] = await Promise.all([page.waitForEvent('download'), page.locator('[data-action="xlsx"]').click()]);
    assert.match(xlsx.suggestedFilename(), /\.xlsx$/);
    record('CSV、多表Excel与真实打印窗口');
    await page.locator('[data-view="data"]').first().click();
    const [backup] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: '下载完整备份' }).click(),
    ]);
    await page.locator('#backup-file').setInputFiles(await backup.path());
    await page.locator('#z-notice').filter({ hasText: '备份恢复完成' }).waitFor();
    record('备份下载及幂等恢复');
    await page.locator(`[data-action="archive"][data-id="${examId}"]`).click();
    await page.locator(`[data-action="restore-exam"][data-id="${examId}"]`).waitFor();
    await page.locator(`[data-action="restore-exam"][data-id="${examId}"]`).click();
    await page.locator(`[data-action="archive"][data-id="${examId}"]`).waitFor();
    await page.locator(`[data-action="edit-exam"][data-id="${examId}"]`).click();
    await page.locator('#exam-meta-form input[name="name"]').fill('隔离验收 · 初三定时二（已修订）');
    await page.locator('#exam-meta-form [type="submit"]').click();
    await page.locator('#view-content').getByRole('button', { name: '隔离验收 · 初三定时二（已修订）' }).waitFor();
    record('考试归档恢复与元信息编辑正常');
    await page.locator('#import-name').fill('失败后保留的考试名称');
    await page
      .locator('#import-file')
      .setInputFiles({ name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from('foo,bar\na,b') });
    await page.locator('#import-form [type="submit"]').click();
    await page.locator('#import-error:not([hidden])').waitFor();
    assert.equal(await page.locator('#import-name').inputValue(), '失败后保留的考试名称');
    record('导入失败原位提示并保留填写内容');
    await page.locator('[data-view="overview"]').first().click();
    await page.getByRole('heading', { name: '班级学科表现热力矩阵', exact: true }).waitFor();
    await page.screenshot({ path: path.join(evidence, 'overview.png') });
    await page.locator('[data-action="presentation"]').click();
    assert.match(await page.locator('body').getAttribute('class'), /presenting/);
    await page.screenshot({ path: path.join(evidence, 'presentation.png') });
    await page.keyboard.press('Escape');
    assert.doesNotMatch(await page.locator('body').getAttribute('class'), /presenting/);
    record('汇报模式与Esc退出');
    await page.locator('[data-action="open-exam"]').first().click();
    await page.getByRole('heading', { name: /班级梯队对比$/ }).waitFor();
    await page.screenshot({ path: path.join(evidence, 'compare.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-view="data"]').first().click();
    await page.locator('#import-form').waitFor();
    await page.screenshot({ path: path.join(evidence, 'mobile.png') });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    record('390px窄屏无页面横向溢出');
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator('[data-action="open-import"]').click();
    await page.locator('#drawer-import-form').waitFor();
    assert.equal(await page.locator('#drawer-import-form [type="submit"]').isDisabled(), true);
    await page.locator('#drawer-import-name').fill('抽屉验收 · 初三定时三');
    await page.locator('#drawer-import-file').setInputFiles(path.resolve(__dirname, '..', '样例', '原始数据.xlsx'));
    assert.equal(await page.locator('#drawer-import-form [type="submit"]').isDisabled(), false);
    await page.locator('#drawer-import-form [type="submit"]').click();
    await page.getByText('字段识别', { exact: true }).waitFor();
    const drawerText = await page.locator('#drawer-content').innerText();
    assert.match(drawerText, /原表行号/);
    assert.match(drawerText, /未提供/);
    assert.doesNotMatch(drawerText, /anonymous:/);
    assert.match(drawerText, /核验结果/);
    await page.locator('[data-action="save-drawer-import"]').click();
    await page.getByRole('heading', { name: '总分班级梯队对比', exact: true }).waitFor();
    assert.equal(await page.locator('#drawer-overlay').getAttribute('hidden'), '');
    record('导入抽屉完成文件选择、字段映射、核验与保存');
    assert.deepEqual(errors, []);
    record('页面脚本异常为0');
    fs.writeFileSync(
      path.join(evidence, 'check-results.json'),
      JSON.stringify({ base, checks: outcomes, errors, evidence }, null, 2)
    );
    console.log('Evidence: ' + evidence);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
