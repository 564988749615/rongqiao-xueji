'use strict';
// Minimal browser environment for running web/*.js modules in Node contract tests.
// Provides window/document/localStorage and exposes web/common.css design tokens through document.styleSheets
// (what Z.designTokensCSS() reads in a real page). Usage: const browser = require('./browser-env.cjs')(['leader-cards.js']);
// Do not destructure into a top-level `window` binding: it would shadow the global while modules load.
const fs = require('fs');
const path = require('path');

module.exports = function loadModules(files = [], { root = path.join(__dirname, '..') } = {}) {
  const web = path.join(root, 'web');
  const css = fs.readFileSync(path.join(web, 'common.css'), 'utf8');
  const decls = [...css.match(/:root\s*\{([^}]*)\}/)[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(m => [
    m[1],
    m[2].trim(),
  ]);
  const style = Object.assign(
    decls.map(d => d[0]),
    { getPropertyValue: name => (decls.find(d => d[0] === name) || [])[1] || '' }
  );
  const store = new Map();
  global.window = global.window || {};
  global.document = {
    styleSheets: [{ href: 'http://127.0.0.1/common.css', cssRules: [{ selectorText: ':root', style }] }],
  };
  global.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
  };
  for (const file of ['common.js', ...files]) {
    new Function(fs.readFileSync(path.join(web, file), 'utf8'))();
    global.Z = window.Z;
    for (const [key, value] of Object.entries(window)) if (/^Leader[A-Z]/.test(key)) global[key] = value;
  }
  return { window, Z: window.Z };
};
