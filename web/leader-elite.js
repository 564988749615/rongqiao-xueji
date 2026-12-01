'use strict';
/* 融侨学迹 · 优生与重点人头（每班一页概况；名单较长（超过 3 人）另起页，领导版每页 10 人、教师版每页 18 人）。页眉只写年级·班级与班主任；页面不出现名次线数字，一律写 A1 / A2。
   总分一律按年级名次线（前170 / 前320，在「班级目标」设置）——与重点人头、班级目标同一口径；学科仍用学科 A1/A2 等级。
   领导版与教师版共用一个版式（教师版的学生表不出现年级名次）；屏幕标签页与打印共用 pageHTML 与 CSS。
   数据来自 brief.elite_tracking（class_brief._elite_tracking / _elite_overview）。 */
(() => {
  const e = v => Z.escape(v ?? '');
  const n = (v, d = 0) => Z.num(v, d);

  // Scoped to .ep-page; design tokens only, so screen and print windows render the same.
  const CSS = `
    .ep-page{--ep-fs:16px;--ep-py:6px;background:var(--surface);color:var(--ink);font-size:var(--ep-fs);line-height:1.5;font-variant-numeric:tabular-nums}
    .ep-page small{font-size:.88em}
    .ep-head{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;padding-bottom:8px;margin-bottom:14px;border-bottom:2.5px solid var(--primary-dark)}
    .ep-head h1{margin:0;font-size:1.75em;line-height:1.2;white-space:nowrap;letter-spacing:.02em}
    .ep-meta{text-align:right;color:var(--ink);font-size:1.1em;font-weight:600;white-space:nowrap}
    .ep-banner{border:1px solid var(--line);border-radius:8px;padding:12px 16px;margin-bottom:20px}
    .ep-banner.is-bad{background:var(--danger-bg);border-color:var(--danger-border)}
    .ep-banner.is-good{background:var(--good-bg);border-color:var(--good-border)}
    .ep-banner-line{display:flex;align-items:baseline;gap:6px 16px;flex-wrap:wrap;font-size:1.05em}
    .ep-banner-sub{margin-top:4px;color:var(--ink-secondary)}
    .ep-banner-line strong{font-size:1.65em;line-height:1.15}
    .ep-banner.is-bad .ep-banner-line strong{color:var(--danger)}
    .ep-banner.is-good .ep-banner-line strong{color:var(--good)}
    .ep-targets{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}
    .ep-target{background:var(--surface);border:1px solid var(--line);border-radius:6px;padding:8px 14px;display:flex;align-items:center;gap:14px}
    .ep-target strong{white-space:nowrap}
    .ep-target b{font-size:1.7em;line-height:1.1;white-space:nowrap}
    .ep-target b small{font-size:.5em;font-weight:500;margin-left:2px}
    .ep-target-meta{margin-left:auto;text-align:right;color:var(--ink-secondary);display:grid;gap:1px}
    .ep-section{margin:0 0 22px}
    .ep-section h2{margin:0 0 10px;font-size:1.25em;line-height:1.3;display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px;padding-left:9px;border-left:4px solid var(--primary)}
    .ep-section h2 small{font-weight:500;color:var(--ink-secondary);font-size:.74em}
    .ep-cards{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:12px}
    .ep-card{border:1px solid var(--line);border-radius:8px;text-align:center;padding:12px 4px 10px}
    .ep-card.is-a{background:var(--good-bg);border-color:var(--good-border)}
    .ep-card.is-c{background:var(--danger-bg);border-color:var(--danger-border)}
    .ep-card.is-sum{border:2px solid var(--good)}
    .ep-card span{display:block;font-weight:650;font-size:1.05em}
    .ep-card b{display:block;font-size:2.4em;line-height:1.15;margin:2px 0}
    .ep-card small{display:block;color:var(--ink-secondary);font-size:.92em}
    .ep-card em{display:block;font-style:normal;font-weight:700;font-size:1.15em}
    .ep-table{width:100%;border-collapse:collapse}
    .ep-table th{font-weight:650;text-align:left;color:var(--ink-secondary);background:var(--surface-subtle);border:1px solid var(--line);padding:6px 8px;white-space:nowrap;font-size:.92em}
    .ep-table td{padding:var(--ep-py) 8px;border:1px solid var(--line);vertical-align:middle}
    .ep-table.is-subjects td{padding-top:calc(var(--ep-py) + 3px);padding-bottom:calc(var(--ep-py) + 3px)}
    .ep-table .num{text-align:right;white-space:nowrap}
    .ep-table tbody tr:nth-child(even) td{background:var(--surface-subtle)}
    .ep-table tr.is-loss td:first-child{box-shadow:inset 4px 0 0 var(--danger)}
    .ep-name{font-weight:650;white-space:nowrap}
    .ep-nowrap{white-space:nowrap}
    .ep-up{color:var(--good);font-weight:700;font-style:normal}
    .ep-down{color:var(--danger);font-weight:700;font-style:normal}
    .ep-flat{color:var(--ink-secondary)}
    .ep-big{font-size:1.2em}
    .ep-rank{font-size:.88em;color:var(--ink-secondary);margin-top:1px}
    .ep-rank b{color:var(--ink)}
    .ep-muted{color:var(--muted)}
    .ep-tag{display:inline-block;padding:0 5px;border-radius:4px;border:1px solid var(--line);white-space:nowrap;font-size:.8em;vertical-align:1px}
    .ep-tag.is-good{color:var(--good);border-color:var(--good-border);background:var(--good-bg)}
    .ep-tag.is-warn{color:var(--warn);border-color:var(--warn-border);background:var(--warn-bg)}
    .ep-tag.is-bad{color:var(--danger);border-color:var(--danger-border);background:var(--danger-bg)}
    .ep-lv{display:inline-block;min-width:2.1em;padding:0 2px;text-align:center;border-radius:4px;font-style:normal;font-weight:650;font-size:.92em}
    .ep-lv.is-A{background:var(--tier-a1-bg);color:var(--tier-a1-ink)}
    .ep-lv.is-B{background:var(--surface-subtle);color:var(--ink-secondary)}
    .ep-lv.is-C{background:var(--danger-bg);color:var(--danger)}
    .ep-band{display:inline-block;padding:1px 6px;text-align:center;border-radius:4px;font-style:normal;font-weight:650;font-size:.92em;white-space:nowrap}
    .ep-band.is-b0{background:var(--tier-a1-bg);color:var(--tier-a1-ink)}
    .ep-band.is-b1{background:var(--good-bg);color:var(--good)}
    .ep-band.is-b2{background:var(--surface-subtle);color:var(--ink-secondary)}
    .ep-bar{position:relative;height:1em;min-width:80px}
    .ep-bar i{position:absolute;top:0;bottom:0;border-radius:2px}
    .ep-bar::after{content:'';position:absolute;left:50%;top:-2px;bottom:-2px;border-left:1px solid var(--line-strong)}
    .ep-weaks{display:flex;flex-wrap:wrap;gap:3px 16px}
    .ep-weaks.is-detail{display:grid;grid-template-columns:repeat(2,max-content);gap:4px 16px}
    .ep-weak{white-space:nowrap}
    .ep-weak small{color:var(--ink-secondary);font-size:.9em;margin-left:2px}
    .ep-page.is-teacher{--ep-py:10px}
    .ep-page.is-teacher .ep-table.is-list{font-size:1.15em}
    .ep-page.is-teacher .ep-table.is-list th{font-size:.85em}
    .ep-page.is-teacher .ep-table.is-list .ep-big{font-size:1.1em}
    .ep-page.is-leader{--ep-py:8px}
    .ep-page.is-leader .ep-table td,.ep-page.is-leader .ep-table th{padding-left:6px;padding-right:6px}
    .ep-foot{margin-top:2px;padding-top:12px;border-top:1px dashed var(--line-strong);display:grid;gap:6px;font-size:1.02em}
    .ep-empty{padding:10px;color:var(--muted)}
    .ep-toolbar{flex-wrap:wrap;gap:8px;margin-bottom:10px}
    .ep-toolbar .spacer{flex:1}
  `;

  const levelChip = lv => `<i class="ep-lv is-${e(String(lv || '').charAt(0))}">${e(lv || '—')}</i>`;
  // ▲/▼ with colour; `goodWhenUp` false for counts where growth is bad (C tiers).
  function arrow(delta, goodWhenUp = true, unit = '') {
    if (delta == null) return '<span class="ep-muted">—</span>';
    if (delta === 0) return '<span class="ep-flat">持平</span>';
    const good = delta > 0 === goodWhenUp;
    return `<em class="${good ? 'ep-up' : 'ep-down'}">${delta > 0 ? '▲' : '▼'}${n(Math.abs(delta))}${unit}</em>`;
  }

  // 总分档 chip: A1 (前160) / A2 (161–320) / A档外 (labels come from the backend's tiers).
  function bandChip(t, label) {
    if (!label) return '<span class="ep-muted">缺考</span>';
    const i = t.tiers.findIndex(x => x.label === label);
    return `<i class="ep-band is-b${i < 0 ? 2 : i}">${e(label)}</i>`;
  }
  // "；体育按 ≥49 分" for subjects judged by a score line instead of their A tiers.
  const scoreLinesText = t =>
    Object.entries(t.overview.targets.score_lines || {})
      .map(([sub, v]) => `；${e(sub)}按 ≥${n(v, 1)} 分`)
      .join('');
  // Print sizes stay readable (16px body, never below 12px), so pages hold fewer rows:
  // lists up to ONE_PAGE_ROWS share page 1 with the summary; longer lists move to their own pages,
  // at most LIST_PAGE_ROWS per page (split evenly). Leader rows carry two lines of weak subjects.
  const ONE_PAGE_ROWS = 3;
  const LIST_PAGE_ROWS = { leader: 10, teacher: 18 };

  const SCOPES = { auto: '自动', key: '重点人头', elite: '下滑优生', both: '重点人头 + 下滑优生' };

  // ---------------------------------------------------------------- 一页的各部分

  // A1 movement among students with a previous score: who left A1 (to A2 or out of 优生) and who entered it.
  function a1Flow(t) {
    const a1 = t.overview.tier_counts.find(x => x.kind === 'top')?.label;
    const all = [...t.elites, ...t.dropped].filter(r => r.prev_level);
    return {
      out: all.filter(r => r.prev_level === a1 && r.curr_level !== a1).length,
      in: all.filter(r => r.curr_level === a1 && r.prev_level !== a1).length,
    };
  }

  // Judged by the A1 count alone: fewer A1 → 下滑, more → 上升, same → 持平 (A2 and A1+A2 are shown, not weighed).
  function verdict(t) {
    const a1 = t.overview.tier_counts.find(x => x.kind === 'top');
    if (!t.compare_exam || !a1 || a1.prev == null) return { tone: '', label: '本次情况' };
    const d = a1.count - a1.prev;
    return d < 0
      ? { tone: 'is-bad', label: '总体下滑' }
      : d > 0
        ? { tone: 'is-good', label: '总体上升' }
        : { tone: '', label: '基本持平' };
  }

  function targetCell(label, x) {
    const vs =
      x.target == null
        ? '目标 未设'
        : `目标 <b class="${x.vs_target >= 0 ? 'ep-up' : 'ep-down'}" style="font-size:1em">${n(x.target)}</b>（${x.vs_target >= 0 ? (x.vs_target ? `达成，超 ${n(x.vs_target)}` : '达成') : `差 ${n(-x.vs_target)}`}）`;
    return `<div class="ep-target"><strong>${e(label)}</strong><b>${n(x.curr)}<small>人</small></b><div class="ep-target-meta"><span>上次 ${x.prev == null ? '—' : n(x.prev)} ${arrow(x.delta)}</span><span>${vs}</span></div></div>`;
  }

  function bannerHTML(t) {
    const o = t.overview;
    const v = verdict(t);
    const fell = o.subjects.filter(r => r.a_delta < 0).map(r => r.subject);
    const slid = t.focus?.length ? t.dropped.length + t.elites.filter(r => r.declined).length : 0;
    // A1 first (it alone decides the verdict), then A2 and A1+A2 for reference.
    const counts = ['top', 'band', 'combined']
      .map(kind => o.tier_counts.find(x => x.kind === kind))
      .filter(x => x && x.prev != null)
      .map(x => `${e(x.label)} ${arrow(x.count - x.prev, true, '人')}`)
      .join('，');
    const flow = a1Flow(t);
    const flowText = flow.out || flow.in ? `；A1 退出 ${n(flow.out)} 人、新进 ${n(flow.in)} 人` : '';
    const subjText = fell.length ? `${e(fell.slice(0, 3).join('、'))} 学科A档减少` : '各科学科A档人数未减少';
    const head = t.compare_exam ? `较 ${e(t.compare_exam.name)}：${counts}${flowText}` : '暂无上次考试，仅显示本次情况';
    const sub = t.compare_exam ? `<div class="ep-banner-sub">${subjText}；${n(slid)} 名优生下滑</div>` : '';
    return `<div class="ep-banner ${v.tone}">
      <div class="ep-banner-line"><strong>${e(v.label)}</strong><span>${head}</span></div>${sub}
      <div class="ep-targets">${targetCell('总分A1', o.targets.top)}${targetCell('A1+A2', o.targets.top2)}</div>
    </div>`;
  }

  function cardsHTML(t) {
    return `<div class="ep-cards">${t.overview.tier_counts
      .map(x => {
        const kind = { top: 'is-a', band: 'is-a', combined: 'is-a is-sum', rest: '' }[x.kind] ?? '';
        const delta = x.prev == null ? null : x.count - x.prev;
        return `<div class="ep-card ${kind}"><span>${e(x.label)}${x.combined ? ' 合计' : ''}</span><b>${n(x.count)}</b><small>上次 ${x.prev == null ? '—' : n(x.prev)}</small>${arrow(delta, x.kind !== 'rest')}</div>`;
      })
      .join('')}</div>`;
  }

  function subjectsHTML(t) {
    const rows = t.overview.subjects;
    const span = Math.max(1, ...rows.map(r => Math.abs(r.a_delta || 0)));
    const body = rows
      .map(r => {
        const bar =
          r.a_delta == null
            ? ''
            : `<div class="ep-bar"><i style="${r.a_delta < 0 ? `right:50%;width:${(50 * -r.a_delta) / span}%;background:var(--danger)` : `left:50%;width:${(50 * r.a_delta) / span}%;background:var(--good)`}"></i></div>`;
        const pair = (p, c) => (p == null ? `${n(c)}` : `${n(p)} → <b>${n(c)}</b> <small>${arrow(c - p)}</small>`);
        // 体育 etc. are judged by a score line: one "≥49分" count across both A columns.
        const counts =
          r.score_line == null
            ? `<td class="num">${pair(r.prev_a1, r.a1)}</td><td class="num">${pair(r.prev_a2, r.a2)}</td>`
            : `<td class="num" colspan="2"><small class="ep-muted">≥${n(r.score_line, 1)}分</small> ${pair(r.prev_a1, r.a1)}</td>`;
        const conc = `<b>${n(r.conc)}</b> <small class="ep-muted">/ ${n(r.elite_n)}</small>`;
        return `<tr class="${r.a_delta < 0 ? 'is-loss' : ''}"><td class="ep-name">${e(r.subject)} <small class="ep-muted">${e(r.teacher || '')}</small></td>${counts}<td class="num ep-big">${arrow(r.a_delta)}</td><td>${bar}</td><td class="num ep-nowrap">${conc}</td></tr>`;
      })
      .join('');
    return `<table class="ep-table is-subjects"><thead><tr><th>学科</th><th class="num">学科A1 上次→本次</th><th class="num">学科A2 上次→本次</th><th class="num">A档合计</th><th></th><th class="num">优生集中数</th></tr></thead><tbody>${body}</tbody></table>`;
  }

  // Which students the third section lists.
  function studentRows(t, scope) {
    const keyRows = [...t.elites, ...t.dropped, ...(t.key_extra || [])].filter(r => r.is_key);
    const slidElites = [...t.dropped, ...t.elites.filter(r => r.declined)];
    const effective = scope === 'auto' || !SCOPES[scope] ? (t.key_count ? 'key' : 'elite') : scope;
    const pool =
      effective === 'key'
        ? keyRows
        : effective === 'elite'
          ? slidElites
          : [...new Map([...keyRows, ...slidElites].map(r => [r.id, r])).values()];
    // Biggest falls first, then the rest by current grade rank.
    const rows = pool
      .slice()
      .sort((a, b) => (a.rank_change ?? 0) - (b.rank_change ?? 0) || (a.curr_rank ?? 1e9) - (b.curr_rank ?? 1e9));
    return { effective, rows };
  }

  // Teacher view hides big swings behind a band: ≥100 → "100+", ≥50 → "50+"; the leader view keeps exact numbers.
  const bandedMove = (d, leader) => (leader ? n(d) : d >= 100 ? '100+' : d >= 50 ? '50+' : n(d));
  function movement(r, leader) {
    if (r.rank_change == null) return '<span class="ep-muted">无上次</span>';
    if (r.rank_change === 0) return '<span class="ep-flat">持平</span>';
    return r.rank_change > 0
      ? `<em class="ep-up ep-big">升 ${bandedMove(r.rank_change, leader)} 名</em>`
      : `<em class="ep-down ep-big">降 ${bandedMove(-r.rank_change, leader)} 名</em>`;
  }

  function weakHTML(weak, leader) {
    if (!weak?.length) return '<span class="ep-muted">—</span>';
    const items = weak
      .map(
        w =>
          `<span class="ep-weak">${e(w.subject)} ${levelChip(w.level)}${leader ? ` <small>${n(w.score, 1)}分 · 第${n(w.rank)}名</small>` : ''}</span>`
      )
      .join('');
    return `<div class="ep-weaks${leader ? ' is-detail' : ''}">${items}</div>`;
  }

  function studentTableHTML(t, rows, effective, leader) {
    if (!rows.length)
      return `<p class="ep-empty">${effective === 'key' ? '本班还没有匹配到重点人头（在「重点人头」中添加）。' : '本次没有下滑或掉出的优生。'}</p>`;
    const levels = r =>
      r.prev_level ? `${bandChip(t, r.prev_level)} → ${bandChip(t, r.curr_level)}` : bandChip(t, r.curr_level);
    const head = leader
      ? '<tr><th>姓名</th><th>总分档</th><th class="num">升降 · 年级名次</th><th>薄弱学科（学科等级 · 分数 · 学科名次）</th></tr>'
      : '<tr><th>姓名</th><th>总分档</th><th class="num">升降</th><th>薄弱学科（学科等级）</th></tr>';
    const body = rows
      .map(r => {
        const tag = r.is_key && effective !== 'key' ? ' <span class="ep-tag is-warn">重点</span>' : '';
        const name = `<td class="ep-name">${e(r.name)}${tag}</td>`;
        const ranks = r.prev_rank != null ? `${n(r.prev_rank)} → <b>${n(r.curr_rank)}</b>` : `<b>${n(r.curr_rank)}</b>`;
        return `<tr class="${(r.rank_change ?? 0) < 0 ? 'is-loss' : ''}">${name}<td class="ep-nowrap">${levels(r)}</td><td class="num">${movement(r, leader)}${leader ? `<div class="ep-rank">${ranks}</div>` : ''}</td><td>${weakHTML(r.weak, leader)}</td></tr>`;
      })
      .join('');
    return `<table class="ep-table is-list"><thead>${head}</thead><tbody>${body}</tbody></table>`;
  }

  // 潜在重点人头: not on the key list, but around A2 in every recent exam (class_brief._potential_key).
  // 潜在重点人头: not on the key list, but around A2 in every recent exam (class_brief._potential_key).
  // Empty → '' (the page-1 foot says "本班暂无" instead).
  function potentialHTML(t, leader) {
    const rows = t.potential_key || [];
    if (!rows.length) return '';
    const bands = r => r.history.map(h => bandChip(t, h.level)).join(' → ');
    const ranks = r =>
      r.history.map((h, i) => (i === r.history.length - 1 ? `<b>${n(h.rank)}</b>` : n(h.rank))).join(' → ');
    const head = leader
      ? '<tr><th>姓名</th><th>总分档（近几次）</th><th class="num">年级名次</th><th>薄弱学科（学科等级 · 分数 · 学科名次）</th></tr>'
      : '<tr><th>姓名</th><th>总分档（近几次）</th><th>薄弱学科（学科等级）</th></tr>';
    const body = rows
      .map(
        r =>
          `<tr><td class="ep-name">${e(r.name)}</td><td class="ep-nowrap">${bands(r)}</td>${leader ? `<td class="num">${ranks(r)}</td>` : ''}<td>${weakHTML(r.weak, leader)}</td></tr>`
      )
      .join('');
    return `<section class="ep-section"><h2>四、潜在重点人头（${n(rows.length)} 人）</h2>
      <table class="ep-table is-list"><thead>${head}</thead><tbody>${body}</tbody></table></section>`;
  }

  function footHTML(t, effective) {
    const gaps = (t.subject_gaps || []).filter(g => g.off_line).slice(0, 3);
    const risers = t.elites.filter(r => /^(新进|升档)/.test(r.change_text));
    const stable = effective === 'elite' ? t.elites.filter(r => !r.declined).length : 0;
    const parts = [
      gaps.length
        ? `<div><strong>优生短板学科：</strong>${gaps.map(g => `${e(g.subject)} ${n(g.off_line)}人`).join(' · ')}<span class="ep-muted">（优生中该科未进学科A档${scoreLinesText(t)}）</span></div>`
        : '',
      risers.length
        ? `<div><strong>升入/升档：</strong>${risers.map(r => `${e(r.name)}<small class="ep-muted">（${e(r.prev_level || '—')}→${e(r.curr_level)}）</small>`).join('、')}</div>`
        : '',
      stable ? `<div class="ep-muted">另有 ${n(stable)} 名优生名次未退，未列出。</div>` : '',
      t.potential_key?.length
        ? ''
        : `<div><strong>潜在重点人头：</strong>${(t.trend_exams || []).length < 2 ? '本届考试不足两次，暂不判断' : '本班暂无'}</div>`,
    ].filter(Boolean);
    return parts.length ? `<div class="ep-foot">${parts.join('')}</div>` : '';
  }

  function headHTML(m, cont) {
    return `<header class="ep-head${cont ? ' is-cont' : ''}">
        <div><h1>${e(m.grade)} · ${e(m.class)}班</h1></div>
        <div class="ep-meta"><span>班主任：${e(m.homeroom || '未录入')}</span></div>
      </header>`;
  }

  // Split `rows` into `parts` nearly equal chunks (38 → 19 + 19).
  function chunk(rows, parts) {
    const size = Math.ceil(rows.length / parts);
    return Array.from({ length: parts }, (_, i) => rows.slice(i * size, (i + 1) * size)).filter(c => c.length);
  }

  // One page when the student list is short; otherwise page 1 is the summary and the list gets
  // its own 1–2 pages (see ONE_PAGE_ROWS / LIST_PAGE_ROWS).
  function pageHTML(brief, opts = {}) {
    const m = brief.meta;
    const t = brief.elite_tracking;
    if (!t?.available || !t.overview) return '';
    const leader = opts.view === 'leader';
    const who = leader ? ' is-leader' : ' is-teacher';
    const { effective, rows } = studentRows(t, opts.scope || 'auto');
    const count = rows.length;
    const listName = effective === 'key' ? '重点人头升降' : effective === 'elite' ? '下滑优生' : '重点人头与下滑优生';
    const hint = leader
      ? '按退步名次从大到小；薄弱学科为学科名次相对总分最靠后的 4 科'
      : '“升降”为年级名次变化；薄弱学科为最弱的 4 科';
    const listSection = (part, range) =>
      `<section class="ep-section"><h2>三、${listName}（${n(count)} 人${range}）<small>${hint}</small></h2>${studentTableHTML(t, part, effective, leader)}</section>`;
    const foot = footHTML(t, effective);
    const first = `${headHTML(m)}
      ${Z.scopeNotice(m)}
      ${bannerHTML(t)}
      <section class="ep-section"><h2>一、总分 A1 / A2 人数变化<small>A1+A2 增加为好，A档外增加需警惕</small></h2>${cardsHTML(t)}</section>
      <section class="ep-section"><h2>二、各学科 A 档升降与优生集中数<small>A档减少的在前；优生集中数＝本班优生（A1+A2）中该科也进学科A档的人数${scoreLinesText(t)}</small></h2>${subjectsHTML(t)}</section>`;
    // 潜在重点人头 joins the last list page when it fits (its heading counts as two rows; a list page has two rows of
    // slack below LIST_PAGE_ROWS), else gets its own page.
    const potential = potentialHTML(t, leader);
    const potentialRows = potential ? t.potential_key.length + 2 : 0;
    const potentialPage = potential
      ? `<section class="ep-page is-cont${who}">${headHTML(m, true)}${potential}</section>`
      : '';
    if (count <= ONE_PAGE_ROWS) {
      const fits = count + potentialRows <= ONE_PAGE_ROWS + 2;
      return `<section class="ep-page${who}">${first}${listSection(rows, '')}${fits ? potential : ''}${foot}</section>${fits ? '' : potentialPage}`;
    }
    const perPage = LIST_PAGE_ROWS[leader ? 'leader' : 'teacher'];
    const parts = chunk(rows, Math.ceil(count / perPage));
    const joinLast = parts[parts.length - 1].length + potentialRows <= perPage + 2;
    let from = 1;
    const listPages = parts.map((part, i) => {
      const range = parts.length > 1 ? `，第 ${n(from)}–${n(from + part.length - 1)} 人` : '';
      from += part.length;
      const extra = joinLast && i === parts.length - 1 ? potential : '';
      return `<section class="ep-page is-cont${who}">${headHTML(m, true)}${listSection(part, range)}${extra}</section>`;
    });
    return `<section class="ep-page${who}">${first}${foot}</section>
      ${listPages.join('')}${joinLast ? '' : potentialPage}`;
  }

  // Screen tab: 版式、名单范围、班级目标、重点人头 + the same page markup the print uses.
  function tabHTML(brief, state = {}) {
    const t = brief.elite_tracking;
    if (!t?.available) return '<p class="muted">暂无可用的优生追踪数据。</p>';
    const view = state.eliteView === 'leader' ? 'leader' : 'teacher';
    const scope = SCOPES[state.eliteScope] ? state.eliteScope : 'auto';
    const pill = (action, key, value, label, current) =>
      `<button type="button" class="${current === value ? 'active' : ''}" data-action="${action}" data-${key}="${value}">${label}</button>`;
    return `
      <div class="toolbar-inline ep-toolbar">
        <div class="seg-pills" role="group" aria-label="版式">${pill('elite-view', 'view', 'leader', '领导版', view)}${pill('elite-view', 'view', 'teacher', '教师版', view)}</div>
        <div class="seg-pills" role="group" aria-label="名单范围">${Object.entries(SCOPES)
          .map(([k, label]) => pill('elite-scope', 'scope', k, label, scope))
          .join('')}</div>
        <button type="button" class="btn secondary small" data-action="open-key-students">重点人头（本班 ${n(t.key_count || 0)} 人）</button>
        <button type="button" class="btn secondary small" data-action="open-class-targets">班级目标</button>
        <span class="spacer"></span>
        <button type="button" class="btn secondary small" data-action="print-elite-current">打印本班</button>
        <button type="button" class="btn primary small" data-action="print-elite-report">打印各班</button>
      </div>
      <div class="ep-screen">${pageHTML(brief, { view, scope })}</div>`;
  }

  // ---------------------------------------------------------------- 班级目标（抽屉）

  function targetsDrawerHTML(data, classes) {
    const l1 = data.rank_line,
      l2 = data.rank_line2;
    const input = (cls, kind, value) =>
      `<input type="number" min="0" max="2000" data-target-class="${e(cls)}" data-target-kind="${kind}" value="${value ?? ''}" placeholder="未设">`;
    const rows = classes
      .map(cls => {
        const x = data.classes?.[cls] || {};
        return `<tr><td>${e(cls)}班</td><td>${input(cls, 'top', x.top)}</td><td>${input(cls, 'top2', x.top2)}</td></tr>`;
      })
      .join('');
    return `<div class="key-drawer">
      <p class="inline-help">${e(data.grade)} 的两条年级名次线和各班目标人数。优生页、重点人头都按这两条线：总分 A1＝前${n(l1)}名，A2＝${n(l1 + 1)}–${n(l2)}名，优生＝A1+A2（前${n(l2)}名）。目标留空表示不设。</p>
      <div class="form-grid import-fields-four">
        <label class="field">总分A1线（年级前多少名）<input id="target-rank-line" type="number" min="1" max="2000" value="${n(l1)}"></label>
        <label class="field">A1+A2线（年级前多少名）<input id="target-rank-line2" type="number" min="2" max="2000" value="${n(l2)}"></label>
        <label class="field">体育按分数（≥ 多少分算达标，留空＝按体育A档）<input id="target-pe-line" type="number" min="0" max="1000" step="0.5" value="${data.score_lines?.['体育'] ?? ''}" placeholder="按A档"></label>
      </div>
      <h3>从 Excel 粘贴目标</h3>
      <textarea id="class-targets-text" rows="4" placeholder="复制“班级、A1目标（前${n(l1)}）、A1+A2目标（前${n(l2)}）”三列粘贴到这里，每行一个班，例如：&#10;01 18 26&#10;02 2 5"></textarea>
      <div class="form-actions"><button type="button" class="btn secondary small" data-action="paste-class-targets">填入下表</button></div>
      <div class="table-wrap"><table><thead><tr><th>班级</th><th>总分A1（前${n(l1)}）目标人数</th><th>A1+A2（前${n(l2)}）目标人数</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div id="class-targets-error" class="error" hidden></div>
      <div class="form-actions"><button type="button" class="btn primary small" data-action="save-class-targets">保存</button></div>
    </div>`;
  }

  // Pasted rows "班级 目标1 目标2" (tab, space or comma separated) → {class: {top, top2}}; header rows are skipped.
  function parseTargetsText(text) {
    const out = {};
    for (const line of String(text || '').split(/\r?\n/)) {
      const cells = line.split(/[\t,，\s]+/).filter(Boolean);
      const m = /^(?:初?\d{4}届)?0*(\d{1,2})班?$/.exec(cells[0] || '');
      if (!m || cells.length < 2) continue;
      const num = v => (v == null || v === '' || !/^\d+(\.\d+)?$/.test(v) ? null : Math.round(Number(v)));
      out[m[1].padStart(2, '0')] = { top: num(cells[1]), top2: num(cells[2]) };
    }
    return out;
  }

  function keyDrawerHTML(data) {
    const items = data.items || [];
    const matched = items.filter(x => x.matched).length;
    const rows = items
      .map(
        x =>
          `<tr><td>${e(x.class_name || '—')}</td><td class="ep-name">${e(x.name)}</td><td>${e(x.student_no || '')}</td><td>${e(x.note || '')}</td><td>${
            x.matched
              ? `<span class="ep-up">✓ ${e(x.matched_class)}班</span> <small class="muted">${e(x.how)}</small>`
              : `<span class="ep-down">⚠ ${e(x.how)}</span>`
          }</td><td><button type="button" class="text-button danger" data-action="key-delete" data-id="${e(x.id)}">移除</button></td></tr>`
      )
      .join('');
    return `<div class="key-drawer">
      <p class="inline-help">${e(data.grade)} · 共 ${n(items.length)} 人${data.exam ? `，按「${e(data.exam.name)}」匹配到 ${n(matched)} 人` : ''}。名单范围选“自动”或“重点人头”时，优生页会列出本班全部重点人头的升降。</p>
      <h3>一键导入</h3>
      <div class="storage-actions">
        <button type="button" class="btn primary small" data-action="key-import">选择 Excel / CSV</button>
        <a class="btn quiet small" href="/api/templates/key-students.xlsx" download>下载模板</a>
        <input id="key-students-file" type="file" accept=".xlsx,.xlsm,.csv" hidden>
      </div>
      <h3>粘贴名单</h3>
      <textarea id="key-students-text" rows="4" placeholder="从 Excel 复制“班级、姓名（学号、备注可选）”几列粘贴到这里，每行一人，例如：&#10;01 张三&#10;02 李四 20280215 冲A1"></textarea>
      <div class="form-actions"><button type="button" class="btn secondary small" data-action="key-paste">添加粘贴的名单</button></div>
      <h3>单个添加</h3>
      <form id="key-student-form" class="form-grid import-fields-four">
        <label class="field">班级<input name="class" placeholder="如 01"></label>
        <label class="field">姓名<input name="name" required placeholder="姓名"></label>
        <label class="field">学号（可选）<input name="student_no"></label>
        <label class="field">备注（可选）<input name="note" placeholder="如 冲A1"></label>
      </form>
      <div class="form-actions"><button type="button" class="btn secondary small" data-action="key-add">添加</button></div>
      <div id="key-students-error" class="error" hidden></div>
      <h3>名单</h3>
      ${
        items.length
          ? `<div class="table-wrap"><table><thead><tr><th>班级</th><th>姓名</th><th>学号</th><th>备注</th><th>匹配</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
             <div class="form-actions"><button type="button" class="btn danger small" data-action="key-clear">${data.confirmClear ? '再次点击确认清空' : '清空本届名单'}</button></div>`
          : '<p class="muted">还没有重点人头。</p>'
      }
    </div>`;
  }

  // One A4 summary page per class plus list pages; a page that still overflows tightens row padding, then font (never below 12px).
  function print(briefs, opts = {}) {
    const list = (Array.isArray(briefs) ? briefs : [briefs]).filter(b => b?.elite_tracking?.available);
    if (!list.length) return;
    const first = list[0].meta;
    const kind = opts.view === 'leader' ? '领导版' : '教师版';
    const title =
      list.length === 1 ? `${first.grade} ${first.class}班 优生追踪（${kind}）` : `${first.grade} 优生追踪（${kind}）`;
    const doc = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${e(title)} · 融侨学迹</title><style>${Z.designTokensCSS()}
      *{box-sizing:border-box}
      body{margin:0;background:var(--bg);font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .controls{position:sticky;top:0;z-index:5;background:var(--surface);border-bottom:1px solid var(--line-strong);padding:9px 20px;display:flex;gap:12px;align-items:center}
      .controls button{font:inherit;padding:6px 14px;border:1px solid var(--primary);border-radius:6px;background:var(--primary);color:var(--ink-inverse);cursor:pointer}
      .pages{padding:16px;display:grid;gap:16px;justify-items:center}
      .ep-page{width:210mm;padding:6mm;box-shadow:var(--shadow-sm);break-before:page;page-break-before:always}
      .ep-page:first-child{break-before:auto;page-break-before:auto}
      @page{size:A4 portrait;margin:6mm}
      @media print{body{background:var(--surface)}.controls{display:none}.pages{padding:0;gap:0;justify-items:stretch;grid-template-columns:minmax(0,1fr)}.ep-page{box-shadow:none;width:auto;padding:0 1px}}
      ${CSS}
    </style></head><body>
      <div class="controls"><button type="button" onclick="window.print()">打印 / 存为 PDF</button><small>${e(title)} · 共 ${list.length} 个班（A4 竖版，每班 1 页概况 + 名单页）</small></div>
      <div class="pages">${list.map(b => pageHTML(b, opts)).join('')}</div>
      <script>
        (function(){
          const LIMIT_PX = 1095; // the preview page is the A4 sheet itself (210mm wide, 6mm padding = the @page margin), so 297mm ≈ 1122px; keep a small safety gap
          function fit(){
            document.querySelectorAll('.ep-page').forEach(pg => {
              let fs = 16, py = parseFloat(getComputedStyle(pg).getPropertyValue('--ep-py')) || 6, guard = 0;
              const set = () => { pg.style.setProperty('--ep-fs', fs.toFixed(2) + 'px'); pg.style.setProperty('--ep-py', py.toFixed(2) + 'px'); };
              set();
              while (pg.getBoundingClientRect().height > LIMIT_PX && (fs > 12 || py > 3) && guard < 60) {
                if (py > 3) py = Math.max(3, py - 0.5); else fs = Math.max(12, fs - 0.25);
                set(); guard++;
              }
            });
          }
          if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fit); else fit();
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

  window.LeaderElite = { CSS, pageHTML, tabHTML, keyDrawerHTML, targetsDrawerHTML, parseTargetsText, print };
})();
