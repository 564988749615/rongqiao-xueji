'use strict';
// Contract for the shared formatters in web/common.js (window.Z). Run: node tests/common-format-check.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.window = {};
new Function(fs.readFileSync(path.join(__dirname, '..', 'web', 'common.js'), 'utf8'))();
const Z = window.Z;
const cases = [
  [Z.signed(3), '+3'],
  [Z.signed(-1.25, 1, '分'), '-1.3分'],
  [Z.signed(0, 0, '人'), '0人'],
  [Z.signed(1234.5, 1), '+1,234.5'],
  [Z.signed(null), '—'],
  [Z.signed(undefined), '—'],
  [Z.signed(''), '—'],
  [Z.signed('abc'), '—'],
  [Z.signed('2', 0), '+2'],
  [Z.pct(12.345), '12.3%'],
  [Z.pct(0), '0%'],
  [Z.pct(null), '—'],
  [Z.pct(undefined), '—'],
  [Z.fixed(1.25), '1.3'],
  [Z.fixed(2, 0), '2'],
  [Z.fixed(null), '—'],
  [Z.fixed(''), '—'],
  [Z.fixed('x'), '—'],
  [Z.option('01', '01班', '01'), '<option value="01" selected>01班</option>'],
  [Z.option(1, '一', '1'), '<option value="1" selected>一</option>'],
  [Z.option('', '全部', undefined), '<option value="">全部</option>'],
  [Z.option('<a>', '"x"', ''), '<option value="&lt;a&gt;">&quot;x&quot;</option>'],
  [Z.btn('复制', 'copy'), '<button class="btn secondary" data-action="copy" >复制</button>'],
  [
    Z.btn('保存', 'save', 'type="button"', 'primary'),
    '<button class="btn primary" data-action="save" type="button">保存</button>',
  ],
  // Same literals as tests/test_architecture.py::CrossLanguageContracts for exporter.version_label.
  [Z.versionLabel({ data_version: 3, edit_count: 2 }), '数据版本 v3 · 含 2 处更正'],
  [Z.versionLabel({ data_version: 1, edit_count: 0 }), '数据版本 v1 · 原始导入'],
  [Z.versionLabel({}), '数据版本 v1 · 原始导入'],
];
cases.forEach(([actual, expected], i) => assert.equal(actual, expected, `case ${i}`));

(async () => {
  const file = text => ({ text: async () => text });
  assert.deepEqual(
    await Z.readRulesFile(file('{"format":"rongqiao-rules","version":1,"rules":{"cutoff_ratio":0.3}}')),
    { cutoff_ratio: 0.3 }
  );
  assert.deepEqual(await Z.readRulesFile(file('{"cutoff_ratio":0.25}')), { cutoff_ratio: 0.25 });
  await assert.rejects(Z.readRulesFile(file('{oops')), /不是有效的 JSON/);
  await assert.rejects(Z.readRulesFile(file('[1,2]')), /格式无效/);
  await assert.rejects(Z.readRulesFile(file('null')), /格式无效/);
  console.log(`common formatters: ${cases.length} cases passed; rules file reader: 5 cases passed`);
})().catch(err => {
  console.error(err);
  process.exit(1);
});
