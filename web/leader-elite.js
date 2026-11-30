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
    .ep-meta span{display:block}
    .ep-section{margin:0 0 7px}
    .ep-section h2{margin:0 0 4px;font-size:1.12em;display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
    .ep-section h2 small{font-weight:500;color:var(--ink-secondary);font-size:.85em}
    .ep-overall{border:1px solid var(--line);border-left:3px solid var(--primary);border-radius:4px;background:var(--surface-tint);padding:5px 8px}
    .ep-verdict{display:flex;align-items:baseline;gap:8px;margin-bottom:5px}
    .ep-verdict .ep-tag{font-weight:700}
    .ep-cells{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px}
    .ep-cell{background:var(--surface);border:1px solid var(--line);border-radius:4px;padding:3px 6px}
    .ep-cell span{display:block;color:var(--ink-secondary);font-size:.85em}
    .ep-cell b{font-size:1.25em}
    .ep-cell small{display:block;color:var(--ink-secondary);font-size:.82em}
    .ep-subjects{margin-top:4px;font-size:.92em;color:var(--ink-secondary)}
    .ep-table{width:100%;border-collapse:collapse}
    .ep-table th{font-weight:650;text-align:left;color:var(--ink-secondary);border-bottom:1.5px solid var(--line-strong);padding:3px 4px;white-space:nowrap}
    .ep-table td{padding:var(--ep-py) 4px;border-bottom:1px solid var(--line);vertical-align:middle}
    .ep-table .num{text-align:right;white-space:nowrap}
    .ep-section.is-drop h2{color:var(--danger)}
    .ep-table tr.is-declined td.ep-name{color:var(--danger)}
    .ep-name{font-weight:650;white-space:nowrap}
    .ep-up{color:var(--good);font-weight:650}
    .ep-down{color:var(--danger);font-weight:650;font-style:normal}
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

  const TONE = { good: 'is-good', warn: 'is-warn', alert: 'is-bad' };

  // 下降 / 未下降 / 新进 — the one-word answer, then the plain-language change.
  function verdictTag(r) {
    if (r.prev_level == null) return '<span class="ep-tag">无上次</span>';
    if (r.declined) return '<span class="ep-tag is-bad">下降</span>';
    if (/^新进/.test(r.change_text)) return '<span class="ep-tag is-good">新进</span>';
    return '<span class="ep-tag is-good">未下降</span>';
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
    return `<tr class="${r.declined ? 'is-declined' : ''}"><td class="num">${i + 1}</td><td class="ep-name">${e(r.name)}</td><td>${levels}</td><td class="num">${ranks}</td><td>${verdictTag(r)}</td><td>${e(r.change_text)}</td><td>${weakHTML(r.weak)}</td></tr>`;
  }

  const HEAD =
    '<tr><th class="num">#</th><th>姓名</th><th>总分档位<br>上次→本次</th><th class="num">年级名次<br>上次→本次</th><th>是否下降</th><th>变化</th><th>薄弱学科 · 档位走势</th></tr>';

  function tableHTML(rows) {
    return `<table class="ep-table"><thead>${HEAD}</thead><tbody>${rows.map(rowHTML).join('')}</tbody></table>`;
  }

  function tierText(t) {
    return t.tiers.map(x => `${x.label} 前${n(x.cum_pct, 0)}%`).join(' · ');
  }

  function cell(label, value, note) {
    return `<div class="ep-cell"><span>${label}</span><b>${value}</b>${note ? `<small>${note}</small>` : ''}</div>`;
  }

  // 一、本班总体较上次: verdict + class mean / class rank / whole-class movement / tier counts / elite outcome.
  function overallHTML(brief) {
    const v = brief.vs_prev;
    const t = brief.elite_tracking;
    const s = t.summary;
    const tierCells = s.by_tier.map(x =>
      cell(
        `${e(x.label)} 人数`,
        `${n(x.count)}人`,
        x.prev_count != null ? `上次 ${n(x.prev_count)} · ${Z.signed(x.count - x.prev_count, 0)}` : ''
      )
    );
    if (!v?.available || !t.compare_exam) {
      return `<div class="ep-overall"><div class="ep-verdict"><span class="muted">${e(v?.reason || '暂无上次考试，无法比较。')}</span></div><div class="ep-cells">${tierCells.join('')}</div></div>`;
    }
    const mean = v.mean || {};
    const st = v.students || {};
    const rankNote =
      mean.class_rank_gain > 0
        ? `上次第${n(mean.class_rank_prev)} · 上升${n(mean.class_rank_gain)}位`
        : mean.class_rank_gain < 0
          ? `上次第${n(mean.class_rank_prev)} · 下降${n(-mean.class_rank_gain)}位`
          : `上次第${n(mean.class_rank_prev)} · 持平`;
    const cells = [
      cell(
        '总分均分',
        n(mean.curr_mean, 1),
        `高于年级 ${Z.signed(mean.curr_mean_diff, 1)} · 较上次 ${Z.signed(mean.delta_mean_diff, 1)}`
      ),
      cell('均分班级排名', `${n(mean.class_rank_curr)}/${n(mean.class_rank_total)}`, rankNote),
      cell('全班名次', `进${n(st.improved_count)} · 退${n(st.declined_count)}`, `匹配 ${n(st.matched_count)} 人`),
      ...tierCells,
      cell(
        '优生结果',
        `<em class="ep-down">降${n(s.declined)}</em> · 稳${n(s.held)}`,
        `新进 ${n(s.new_in)} · 掉出 ${n(s.dropped)}`
      ),
    ];
    const subj = list =>
      (list || []).map(x => `${e(x.subject)}（离均差 ${Z.signed(x.delta_mean_diff, 1)}）`).join('、') || '无';
    return `<div class="ep-overall">
      <div class="ep-verdict"><span class="ep-tag ${TONE[v.verdict.tone] || ''}">${e(v.verdict.label)}</span><span>${e(v.verdict.summary_text)}</span></div>
      <div class="ep-cells">${cells.join('')}</div>
      <div class="ep-subjects">上升学科：${subj(v.rising_subjects)}　｜　下降学科：${subj(v.falling_subjects)}</div>
    </div>`;
  }

  function pageHTML(brief) {
    const m = brief.meta;
    const t = brief.elite_tracking;
    if (!t?.available) return '';
    const cmp = t.compare_exam;
    const listed = t.elites.length + t.dropped.length;
    const classSize = brief.headline?.participants;
    const numerals = ['二', '三', '四', '五', '六'];
    let prevPct = 0;
    const groups = t.groups.map((g, i) => {
      const range = prevPct ? `年级前${n(prevPct, 0)}%–${n(g.cum_pct, 0)}%` : `年级前${n(g.cum_pct, 0)}%`;
      prevPct = g.cum_pct;
      const counts = cmp
        ? `下降 ${n(g.declined)} · 未下降 ${n(g.held)}${g.new_in ? ` · 新进 ${n(g.new_in)}` : ''}`
        : '';
      return `<section class="ep-section"><h2>${numerals[i]}、${e(g.label)} 优生（${range}）${n(g.students.length)} 人<small>${counts}</small></h2>${
        g.students.length ? tableHTML(g.students) : '<p class="ep-empty">本次本班没有该档学生。</p>'
      }</section>`;
    });
    const dropped = t.dropped.length
      ? `<section class="ep-section is-drop"><h2>${numerals[t.groups.length]}、本次掉出优生 ${n(t.dropped.length)} 人<small>上次为 ${e(t.tiers.map(x => x.label).join('/'))}，按上次名次</small></h2>${tableHTML(t.dropped)}</section>`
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
          <span>本页仅列优生 ${n(listed)} 人${classSize ? `（全班实考 ${n(classSize)} 人）` : ''}</span>
        </div>
      </header>
      ${Z.scopeNotice(m)}
      <section class="ep-section"><h2>一、本班总体较上次</h2>${overallHTML(brief)}</section>
      ${groups.join('')}
      ${dropped}
      <p class="ep-note">“下降”＝年级名次退步或总分降档；薄弱学科为学科名次相对总分名次最弱的 2 科，档位走势依次为：${e(t.trend_exams.join(' › '))}。</p>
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
          const LIMIT_PX = 1040; // conservative: the preview is narrower than the printed page, so it wraps more and over-shrinks slightly (verified: 20 classes → 20 PDF pages)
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
