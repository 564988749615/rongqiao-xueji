'use strict';
/* 融侨学迹 · 优生追踪：本次总分 A1/A2 学生 + 本次掉出的上次优生，每班一页。
   屏幕标签页与打印共用 pageHTML 与 CSS（只写一次）。数据来自 brief.elite_tracking（class_brief._elite_tracking）。 */
(() => {
  const e = v => Z.escape(v ?? '');
  const n = (v, d = 0) => Z.num(v, d);

  // Scoped to .ep-page; uses design tokens only, so it renders the same on screen and in print windows.
  const CSS = `
    .ep-page{--ep-fs:10.5px;--ep-py:3px;background:var(--surface);color:var(--ink);font-size:var(--ep-fs);line-height:1.4;font-variant-numeric:tabular-nums}
    .ep-head{display:flex;justify-content:space-between;align-items:flex-end;gap:10px;padding-bottom:5px;margin-bottom:6px;border-bottom:2px solid var(--primary-dark)}
    .ep-brand{font-size:.85em;font-weight:700;color:var(--primary)}
    .ep-head h1{margin:2px 0 0;font-size:1.5em;line-height:1.25}
    .ep-meta{text-align:right;color:var(--ink-secondary);font-size:.9em}
    .ep-meta strong{display:block;color:var(--primary-dark);font-size:1.05em}
    .ep-kpis{display:flex;flex-wrap:wrap;gap:4px 14px;padding:5px 8px;margin:0 0 6px;border:1px solid var(--line);border-left:3px solid var(--primary);border-radius:4px;background:var(--surface-tint)}
    .ep-kpis b{font-size:1.15em}
    .ep-table{width:100%;border-collapse:collapse}
    .ep-table th{font-weight:650;text-align:left;color:var(--ink-secondary);border-bottom:1.5px solid var(--line-strong);padding:3px 4px;white-space:nowrap}
    .ep-table td{padding:var(--ep-py) 4px;border-bottom:1px solid var(--line);vertical-align:middle}
    .ep-table .num{text-align:right;white-space:nowrap}
    .ep-group td{background:var(--surface-subtle);font-weight:700;color:var(--primary-dark);padding-top:4px;padding-bottom:4px}
    .ep-group.is-drop td{color:var(--danger);background:var(--danger-bg)}
    .ep-name{font-weight:650;white-space:nowrap}
    .ep-up{color:var(--good);font-weight:650}
    .ep-down{color:var(--danger);font-weight:650}
    .ep-tag{display:inline-block;padding:0 5px;border-radius:3px;border:1px solid var(--line);white-space:nowrap}
    .ep-tag.is-good{color:var(--good);border-color:var(--good-border);background:var(--good-bg)}
    .ep-tag.is-warn{color:var(--warn);border-color:var(--warn-border);background:var(--warn-bg)}
    .ep-tag.is-bad{color:var(--danger);border-color:var(--danger-border);background:var(--danger-bg)}
    .ep-weak{white-space:nowrap}
    .ep-weak + .ep-weak{margin-left:10px}
    .ep-sub{font-weight:650;margin-right:3px}
    .ep-lv{display:inline-block;min-width:1.9em;text-align:center;border-radius:3px;font-style:normal;font-weight:650;font-size:.92em}
    .ep-lv.is-A{background:var(--tier-a1-bg);color:var(--tier-a1-ink)}
    .ep-lv.is-B{background:var(--surface-subtle);color:var(--ink-secondary)}
    .ep-lv.is-C{background:var(--danger-bg);color:var(--danger)}
    .ep-arrow{color:var(--muted);margin:0 1px}
    .ep-note{margin:6px 0 0;color:var(--muted);font-size:.85em}
    .ep-empty{padding:10px;color:var(--muted)}
  `;

  const levelChip = lv => `<i class="ep-lv is-${e(String(lv || '').charAt(0))}">${e(lv || '—')}</i>`;

  function statusTag(status) {
    const tone = /^掉出/.test(status)
      ? 'is-bad'
      : /^退至/.test(status)
        ? 'is-warn'
        : /^(升入|新进)/.test(status)
          ? 'is-good'
          : '';
    return `<span class="ep-tag ${tone}">${e(status)}</span>`;
  }

  function rankChange(v) {
    if (v == null) return '<span class="muted">—</span>';
    if (v > 0) return `<span class="ep-up">进步 ${n(v)}</span>`;
    if (v < 0) return `<span class="ep-down">退步 ${n(-v)}</span>`;
    return '持平';
  }

  function weakHTML(weak) {
    if (!weak?.length) return '<span class="muted">—</span>';
    return weak
      .map(
        w =>
          `<span class="ep-weak"><span class="ep-sub">${e(w.subject)}</span>${(w.trend || [])
            .map(p => levelChip(p.level))
            .join('<span class="ep-arrow">›</span>')}</span>`
      )
      .join('');
  }

  function rowHTML(r, i) {
    const levels = r.prev_level
      ? `${levelChip(r.prev_level)}<span class="ep-arrow">→</span>${levelChip(r.curr_level)}`
      : levelChip(r.curr_level);
    const ranks = r.prev_rank != null ? `${n(r.prev_rank)} → <b>${n(r.curr_rank)}</b>` : `<b>${n(r.curr_rank)}</b>`;
    return `<tr><td class="num">${i + 1}</td><td class="ep-name">${e(r.name)}</td><td>${levels}</td><td class="num">${ranks}</td><td class="num">${rankChange(r.rank_change)}</td><td>${statusTag(r.status)}</td><td>${weakHTML(r.weak)}</td></tr>`;
  }

  function tierText(t) {
    return t.tiers.map(x => `${x.label} 前${n(x.cum_pct, 0)}%`).join(' · ');
  }

  function pageHTML(brief) {
    const m = brief.meta;
    const t = brief.elite_tracking;
    if (!t?.available) return '';
    const s = t.summary;
    const cmp = t.compare_exam;
    const listed = t.elites.length + t.dropped.length;
    const classSize = brief.headline?.participants;
    const kpis = [
      `<span><b>本页仅列优生 ${n(listed)} 人</b>${classSize ? `（全班实考 ${n(classSize)} 人）` : ''}</span>`,
      ...s.by_tier.map(
        x =>
          `<span>${e(x.label)} <b>${n(x.count)}</b> 人${x.prev_count != null ? `（上次 ${n(x.prev_count)}，${Z.signed(x.count - x.prev_count, 0)}）` : ''}</span>`
      ),
      cmp ? `<span>新进优生 <b>${n(s.new_in)}</b></span>` : '',
      cmp ? `<span class="${s.dropped ? 'ep-down' : ''}">掉出优生 <b>${n(s.dropped)}</b></span>` : '',
      cmp ? `<span>优生中进步 <b>${n(s.up)}</b> · 退步 <b>${n(s.down)}</b></span>` : '',
    ].join('');
    const head =
      '<tr><th class="num">#</th><th>姓名</th><th>总分档位</th><th class="num">年级名次</th><th class="num">较上次</th><th>状态</th><th>薄弱学科 · 档位走势</th></tr>';
    const elites = t.elites.length
      ? t.elites.map(rowHTML).join('')
      : '<tr><td colspan="7" class="ep-empty">本次本班没有总分 A 档学生。</td></tr>';
    const dropped = t.dropped.length
      ? `<tr class="ep-group is-drop"><td colspan="7">本次掉出优生 ${n(t.dropped.length)} 人（上次为 ${e(t.tiers.map(x => x.label).join('/'))}，按上次名次）</td></tr>${t.dropped.map(rowHTML).join('')}`
      : '';
    return `<section class="ep-page">
      <header class="ep-head">
        <div>
          <div class="ep-brand">融侨学迹 · 优生追踪</div>
          <h1>${e(m.grade)} · ${e(m.class)}班 优生追踪（${e(tierText(t))}）</h1>
        </div>
        <div class="ep-meta">
          <strong>${e(m.exam_name)}（${e(m.exam_date)}）</strong>
          <span>对比：${e(cmp ? cmp.name : '暂无上次考试')} ｜ 班主任：${e(m.homeroom || '未录入')} ｜ ${e(Z.versionLabel(m))}</span>
        </div>
      </header>
      ${Z.scopeNotice(m)}
      <div class="ep-kpis">${kpis}</div>
      <table class="ep-table"><thead>${head}</thead><tbody>
        <tr class="ep-group"><td colspan="7">本次优生 ${n(t.elites.length)} 人（按年级名次）</td></tr>
        ${elites}
        ${dropped}
      </tbody></table>
      <p class="ep-note">总分档位按口径（${e(tierText(t))}）；薄弱学科为该生学科名次相对总分名次最弱的 2 科，走势依次为：${e(t.trend_exams.join(' › '))}；“较上次”为年级名次变化。</p>
    </section>`;
  }

  // Screen tab: same page markup, with the shared CSS and print actions.
  function tabHTML(brief) {
    const t = brief.elite_tracking;
    if (!t?.available) return '<p class="muted">口径中没有 A 档等级，无法生成优生追踪。</p>';
    return `
      <div class="toolbar-inline" style="justify-content:flex-end;margin-bottom:8px">
        <button type="button" class="btn secondary small" data-action="print-elite-current">打印本班优生名单</button>
        <button type="button" class="btn primary small" data-action="print-elite-report">打印各班优生名单（每班1页，仅优生）</button>
      </div>
      <div class="ep-screen">${pageHTML(brief)}</div>`;
  }

  // One A4 page per class: the page shrinks font and row padding until it fits.
  function print(briefs) {
    const list = (Array.isArray(briefs) ? briefs : [briefs]).filter(b => b?.elite_tracking?.available);
    if (!list.length) return;
    const first = list[0].meta;
    const title = list.length === 1 ? `${first.grade} ${first.class}班 优生追踪` : `${first.grade} 优生追踪（每班1页）`;
    const doc = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${e(title)} · 融侨学迹</title><style>${Z.designTokensCSS()}
      *{box-sizing:border-box}
      body{margin:0;background:var(--bg);font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .controls{position:sticky;top:0;z-index:5;background:var(--surface);border-bottom:1px solid var(--line-strong);padding:9px 20px;display:flex;gap:12px;align-items:center}
      .controls button{font:inherit;padding:6px 14px;border:1px solid var(--primary);border-radius:6px;background:var(--primary);color:var(--ink-inverse);cursor:pointer}
      .pages{padding:16px;display:grid;gap:16px;justify-items:center}
      .ep-page{width:194mm;padding:8mm 9mm;box-shadow:var(--shadow-sm);break-before:page;page-break-before:always}
      .ep-page:first-child{break-before:auto;page-break-before:auto}
      @page{size:A4 portrait;margin:6mm}
      @media print{body{background:var(--surface)}.controls{display:none}.pages{padding:0;gap:0}.ep-page{box-shadow:none;width:auto;padding:0}}
      ${CSS}
    </style></head><body>
      <div class="controls"><button type="button" onclick="window.print()">打印 / 存为 PDF</button><small>${e(title)} · 共 ${list.length} 页（A4 竖版，每班 1 页，人数多时自动缩小字号）</small></div>
      <div class="pages">${list.map(pageHTML).join('')}</div>
      <script>
        (function(){
          const LIMIT_PX = 1040; // A4 printable height at 96dpi, minus @page margins
          function fit(){
            document.querySelectorAll('.ep-page').forEach(pg => {
              let fs = 10.5, py = 3, guard = 0;
              const set = () => { pg.style.setProperty('--ep-fs', fs.toFixed(2) + 'px'); pg.style.setProperty('--ep-py', py.toFixed(2) + 'px'); };
              set();
              while (pg.getBoundingClientRect().height > LIMIT_PX && (fs > 7 || py > 0.6) && guard < 60) {
                if (py > 0.8) py = Math.max(0.6, py - 0.4); else fs = Math.max(7, fs - 0.25);
                set(); guard++;
              }
            });
          }
          if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fit); else fit();
          window.addEventListener('beforeprint', fit);
        })();
      </script>
    </body></html>`;
    Z.openPrintDocument(doc, 'width=1000,height=880');
  }

  // The page already has the design tokens (common.css); add the shared page CSS once for the screen tab.
  if (typeof document !== 'undefined' && document.head && !document.getElementById('ep-css')) {
    const style = document.createElement('style');
    style.id = 'ep-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  window.LeaderElite = { CSS, pageHTML, tabHTML, print };
})();
