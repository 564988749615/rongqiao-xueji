'use strict';
/* 融侨学迹 · 优生与重点人头（每班一页）：较上次优生与学科升降、班级目标、重点人头升降。
   领导版与教师版共用一个版式（教师版的学生表不出现年级名次）；屏幕标签页与打印共用 pageHTML 与 CSS。
   数据来自 brief.elite_tracking（class_brief._elite_tracking / _elite_overview）。 */
(() => {
  const e = v => Z.escape(v ?? '');
  const n = (v, d = 0) => Z.num(v, d);

  // Scoped to .ep-page; design tokens only, so screen and print windows render the same.
  const CSS = `
    .ep-page{--ep-fs:10.5px;--ep-py:3px;background:var(--surface);color:var(--ink);font-size:var(--ep-fs);line-height:1.4;font-variant-numeric:tabular-nums}
    .ep-head{display:flex;justify-content:space-between;align-items:flex-end;gap:10px;padding-bottom:5px;margin-bottom:7px;border-bottom:2px solid var(--primary-dark)}
    .ep-brand{font-size:.85em;font-weight:700;color:var(--primary)}
    .ep-head h1{margin:2px 0 0;font-size:1.55em;line-height:1.25;white-space:nowrap}
    .ep-meta{text-align:right;color:var(--ink-secondary);font-size:.88em}
    .ep-meta strong{display:block;color:var(--ink);font-size:1.1em}
    .ep-banner{border:1px solid var(--line);border-radius:6px;padding:6px 10px;margin-bottom:7px}
    .ep-banner.is-bad{background:var(--danger-bg);border-color:var(--danger-border)}
    .ep-banner.is-good{background:var(--good-bg);border-color:var(--good-border)}
    .ep-banner-line{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}
    .ep-banner-line strong{font-size:1.9em;line-height:1.1}
    .ep-banner.is-bad .ep-banner-line strong{color:var(--danger)}
    .ep-banner.is-good .ep-banner-line strong{color:var(--good)}
    .ep-targets{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px}
    .ep-target{background:var(--surface);border:1px solid var(--line);border-radius:5px;padding:4px 8px;display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
    .ep-target b{font-size:1.5em}
    .ep-target span{color:var(--ink-secondary)}
    .ep-section{margin:0 0 7px}
    .ep-section h2{margin:0 0 4px;font-size:1.15em;display:flex;align-items:baseline;gap:8px;padding-left:7px;border-left:3px solid var(--primary)}
    .ep-section h2 small{font-weight:500;color:var(--ink-secondary);font-size:.78em}
    .ep-cards{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:5px}
    .ep-card{border:1px solid var(--line);border-radius:6px;text-align:center;padding:4px 2px}
    .ep-card.is-a{background:var(--good-bg);border-color:var(--good-border)}
    .ep-card.is-c{background:var(--danger-bg);border-color:var(--danger-border)}
    .ep-card.is-sum{border:2px solid var(--good)}
    .ep-card span{display:block;font-weight:650}
    .ep-card b{display:block;font-size:1.9em;line-height:1.15}
    .ep-card small{display:block;color:var(--ink-secondary)}
    .ep-card em{display:block;font-style:normal;font-weight:700;font-size:1.15em}
    .ep-table{width:100%;border-collapse:collapse}
    .ep-table th{font-weight:650;text-align:left;color:var(--ink-secondary);background:var(--surface-subtle);border:1px solid var(--line);padding:3px 5px;white-space:nowrap}
    .ep-table td{padding:var(--ep-py) 5px;border:1px solid var(--line);vertical-align:middle}
    .ep-table .num{text-align:right;white-space:nowrap}
    .ep-table tr.is-loss td{background:var(--danger-bg)}
    .ep-table tr.is-loss td:first-child{box-shadow:inset 3px 0 0 var(--danger)}
    .ep-name{font-weight:650;white-space:nowrap}
    .ep-nowrap{white-space:nowrap}
    .ep-up{color:var(--good);font-weight:700;font-style:normal}
    .ep-down{color:var(--danger);font-weight:700;font-style:normal}
    .ep-flat{color:var(--ink-secondary)}
    .ep-big{font-size:1.2em}
    .ep-muted{color:var(--muted)}
    .ep-tag{display:inline-block;padding:0 5px;border-radius:3px;border:1px solid var(--line);white-space:nowrap;font-size:.9em}
    .ep-tag.is-good{color:var(--good);border-color:var(--good-border);background:var(--good-bg)}
    .ep-tag.is-warn{color:var(--warn);border-color:var(--warn-border);background:var(--warn-bg)}
    .ep-tag.is-bad{color:var(--danger);border-color:var(--danger-border);background:var(--danger-bg)}
    .ep-lv{display:inline-block;min-width:1.9em;text-align:center;border-radius:3px;font-style:normal;font-weight:650;font-size:.92em}
    .ep-lv.is-A{background:var(--tier-a1-bg);color:var(--tier-a1-ink)}
    .ep-lv.is-B{background:var(--surface-subtle);color:var(--ink-secondary)}
    .ep-lv.is-C{background:var(--danger-bg);color:var(--danger)}
    .ep-bar{position:relative;height:.9em;min-width:70px}
    .ep-bar i{position:absolute;top:0;bottom:0;border-radius:2px}
    .ep-bar::after{content:'';position:absolute;left:50%;top:-2px;bottom:-2px;border-left:1px solid var(--line-strong)}
    .ep-weak{white-space:nowrap;display:inline-block;margin-right:9px}
    .ep-weak small{color:var(--ink-secondary)}
    .ep-foot{margin-top:6px;padding-top:5px;border-top:1px dashed var(--line-strong);display:grid;gap:3px}
    .ep-note{margin:5px 0 0;color:var(--muted);font-size:.82em}
    .ep-empty{padding:6px;color:var(--muted)}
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

  const SCOPES = { auto: '自动', key: '重点人头', elite: '下滑优生', both: '重点人头 + 下滑优生' };

  // ---------------------------------------------------------------- 一页的各部分

  function verdict(t) {
    const sum = t.overview.tier_counts.find(x => x.combined);
    if (!t.compare_exam || !sum || sum.prev == null) return { tone: '', label: '本次情况' };
    const d = sum.count - sum.prev;
    return d < 0
      ? { tone: 'is-bad', label: '总体下滑' }
      : d > 0
        ? { tone: 'is-good', label: '总体上升' }
        : { tone: '', label: '基本持平' };
  }

  function targetCell(label, x) {
    const vs =
      x.target == null
        ? '<span>目标 未设</span>'
        : `<span>目标 <b class="${x.vs_target >= 0 ? 'ep-up' : 'ep-down'}" style="font-size:1em">${n(x.target)}</b>（${x.vs_target >= 0 ? `达成${x.vs_target ? `，超 ${n(x.vs_target)}` : ''}` : `差 ${n(-x.vs_target)}`}）</span>`;
    return `<div class="ep-target"><strong>${e(label)}</strong><b>${n(x.curr)}</b>人<span>上次 ${x.prev == null ? '—' : n(x.prev)} ${arrow(x.delta)}</span>${vs}</div>`;
  }

  function bannerHTML(t) {
    const o = t.overview;
    const v = verdict(t);
    const sum = o.tier_counts.find(x => x.combined);
    const fell = o.subjects.filter(r => r.a_delta < 0).map(r => r.subject);
    const slid = t.focus?.length ? t.dropped.length + t.elites.filter(r => r.declined).length : 0;
    const line = t.compare_exam
      ? `较 ${e(t.compare_exam.name)}：${e(sum?.label || 'A档')} ${arrow(sum ? sum.count - sum.prev : null, true, '人')}；${
          fell.length ? `${e(fell.slice(0, 3).join('、'))} A档减少；` : '各科 A 档人数未减少；'
        }${n(slid)} 名优生下滑`
      : '暂无上次考试，仅显示本次情况';
    return `<div class="ep-banner ${v.tone}">
      <div class="ep-banner-line"><strong>${e(v.label)}</strong><span>${line}</span></div>
      <div class="ep-targets">${targetCell(`前${o.targets.rank_line}名`, o.targets.top)}${targetCell(`总分 ${o.targets.a1_label || 'A1'}`, o.targets.a1)}</div>
    </div>`;
  }

  function cardsHTML(t) {
    return `<div class="ep-cards">${t.overview.tier_counts
      .map(x => {
        const kind = x.combined ? 'is-a is-sum' : /^A/.test(x.label) ? 'is-a' : /^C/.test(x.label) ? 'is-c' : '';
        const delta = x.prev == null ? null : x.count - x.prev;
        return `<div class="ep-card ${kind}"><span>${e(x.label)}${x.combined ? ' 合计' : ''}</span><b>${n(x.count)}</b><small>上次 ${x.prev == null ? '—' : n(x.prev)}</small>${arrow(delta, !/^C/.test(x.label))}</div>`;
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
        const contrib =
          r.contribution == null
            ? '—'
            : `<em class="${r.contribution > 0 ? 'ep-up' : r.contribution < 0 ? 'ep-down' : 'ep-flat'}">${Z.signed(r.contribution, 1)}%</em> <small class="ep-muted">${n(r.conc)}/${n(r.elite_n)}，年级 ${n(r.grade_conc_rate, 0)}%</small>`;
        return `<tr class="${r.a_delta < 0 ? 'is-loss' : ''}"><td class="ep-name">${e(r.subject)} <small class="ep-muted">${e(r.teacher || '')}</small></td><td class="num">${pair(r.prev_a1, r.a1)}</td><td class="num">${pair(r.prev_a2, r.a2)}</td><td class="num ep-big">${arrow(r.a_delta)}</td><td>${bar}</td><td class="ep-nowrap">${contrib}</td></tr>`;
      })
      .join('');
    return `<table class="ep-table"><thead><tr><th>学科</th><th class="num">A1 上次→本次</th><th class="num">A2 上次→本次</th><th class="num">A1+A2</th><th></th><th>对优生的贡献</th></tr></thead><tbody>${body}</tbody></table>`;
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

  function movement(r) {
    if (r.rank_change == null) return '<span class="ep-muted">无上次</span>';
    if (r.rank_change === 0) return '<span class="ep-flat">持平</span>';
    return r.rank_change > 0
      ? `<em class="ep-up ep-big">升 ${n(r.rank_change)} 名</em>`
      : `<em class="ep-down ep-big">降 ${n(-r.rank_change)} 名</em>`;
  }

  function weakHTML(weak, leader) {
    if (!weak?.length) return '<span class="ep-muted">—</span>';
    return weak
      .map(
        w =>
          `<span class="ep-weak">${e(w.subject)} ${levelChip(w.level)}${leader ? ` <small>${n(w.score, 1)}分 · 第${n(w.rank)}名</small>` : ''}</span>`
      )
      .join('');
  }

  function studentTableHTML(t, scope, leader) {
    const { effective, rows } = studentRows(t, scope);
    if (!rows.length)
      return {
        effective,
        html: `<p class="ep-empty">${effective === 'key' ? '本班还没有匹配到重点人头（在「重点人头」中添加）。' : '本次没有下滑或掉出的优生。'}</p>`,
      };
    const levels = r =>
      r.prev_level ? `${levelChip(r.prev_level)} → ${levelChip(r.curr_level)}` : levelChip(r.curr_level);
    const head = leader
      ? '<tr><th>姓名</th><th>总分等级</th><th class="num">年级名次</th><th class="num">升降</th><th>薄弱学科（等级 · 分数 · 学科名次）</th></tr>'
      : '<tr><th>姓名</th><th>总分等级</th><th class="num">升降</th><th>薄弱学科（等级）</th></tr>';
    const body = rows
      .map(r => {
        const name = `<td class="ep-name">${e(r.name)}${r.is_key ? ' <span class="ep-tag is-warn">重点</span>' : ''}</td>`;
        const ranks = r.prev_rank != null ? `${n(r.prev_rank)} → <b>${n(r.curr_rank)}</b>` : `<b>${n(r.curr_rank)}</b>`;
        return `<tr class="${(r.rank_change ?? 0) < 0 ? 'is-loss' : ''}">${name}<td class="ep-nowrap">${levels(r)}</td>${leader ? `<td class="num">${ranks}</td>` : ''}<td class="num">${movement(r)}</td><td>${weakHTML(r.weak, leader)}</td></tr>`;
      })
      .join('');
    return { effective, html: `<table class="ep-table"><thead>${head}</thead><tbody>${body}</tbody></table>` };
  }

  function footHTML(t, effective) {
    const gaps = (t.subject_gaps || []).filter(g => g.off_line).slice(0, 3);
    const risers = t.elites.filter(r => /^(新进|升档)/.test(r.change_text));
    const stable = effective === 'elite' ? t.elites.filter(r => !r.declined).length : 0;
    const parts = [
      gaps.length
        ? `<div><strong>优生短板学科：</strong>${gaps.map(g => `${e(g.subject)} ${n(g.off_line)}人`).join(' · ')}<span class="ep-muted">（优生中该科未进 A 档）</span></div>`
        : '',
      risers.length
        ? `<div><strong>升入/升档：</strong>${risers.map(r => `${e(r.name)}<small class="ep-muted">（${e(r.prev_level || '—')}→${e(r.curr_level)}）</small>`).join('、')}</div>`
        : '',
      stable ? `<div class="ep-muted">另有 ${n(stable)} 名优生名次未退，未列出。</div>` : '',
    ].filter(Boolean);
    return parts.length ? `<div class="ep-foot">${parts.join('')}</div>` : '';
  }

  function pageHTML(brief, opts = {}) {
    const m = brief.meta;
    const t = brief.elite_tracking;
    if (!t?.available || !t.overview) return '';
    const leader = opts.view === 'leader';
    const table = studentTableHTML(t, opts.scope || 'auto', leader);
    const listTitle =
      table.effective === 'key'
        ? `三、重点人头升降（${n(studentRows(t, 'key').rows.length)} 人）`
        : table.effective === 'elite'
          ? `三、下滑优生（${n(studentRows(t, 'elite').rows.length)} 人）`
          : '三、重点人头与下滑优生';
    const tiers = t.tiers.map(x => `${x.label} 前${n(x.cum_pct, 0)}%`).join(' · ');
    return `<section class="ep-page">
      <header class="ep-head">
        <div>
          <div class="ep-brand">融侨学迹 · 优生与重点人头（${leader ? '领导版' : '教师版'}）</div>
          <h1>${e(m.grade)} · ${e(m.class)}班 较上次优生与学科升降</h1>
        </div>
        <div class="ep-meta">
          <strong>${e(m.exam_name)}（${e(m.exam_date)}）</strong>
          <span>班主任：${e(m.homeroom || '未录入')} ｜ 对比：${e(t.compare_exam ? t.compare_exam.name : '暂无')}</span>
        </div>
      </header>
      ${Z.scopeNotice(m)}
      ${bannerHTML(t)}
      <section class="ep-section"><h2>一、总分等级人数变化<small>A 档增加为好，C 档增加需警惕</small></h2>${cardsHTML(t)}</section>
      <section class="ep-section"><h2>二、各学科 A 档升降与对优生的贡献<small>A档减少的在前；贡献＝本班优生该科A档比例 − 年级比例，负数＝拖了优生</small></h2>${subjectsHTML(t)}</section>
      <section class="ep-section"><h2>${listTitle}<small>${leader ? '按退步名次从大到小；薄弱学科为学科名次相对总分最靠后的 4 科' : '“升降”为年级名次变化；薄弱学科为最弱的 4 科'}</small></h2>${table.html}</section>
      ${footHTML(t, table.effective)}
      <p class="ep-note">总分等级：${e(tiers)}…；前${n(t.overview.targets.rank_line)}名与 A1 目标在「班级目标」中设置。${e(Z.versionLabel(m))}。</p>
    </section>`;
  }

  // Screen tab: 版式、名单范围、班级目标、重点人头 + the same page markup the print uses.
  function tabHTML(brief, state = {}) {
    const t = brief.elite_tracking;
    if (!t?.available) return '<p class="muted">口径中没有 A 档等级，无法生成优生追踪。</p>';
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
        <button type="button" class="btn primary small" data-action="print-elite-report">打印各班（每班1页）</button>
      </div>
      <div class="ep-screen">${pageHTML(brief, { view, scope })}</div>`;
  }

  // ---------------------------------------------------------------- 班级目标（抽屉）

  function targetsDrawerHTML(data, classes) {
    const rows = classes
      .map(cls => {
        const x = data.classes?.[cls] || {};
        return `<tr><td>${e(cls)}班</td><td><input type="number" min="0" max="2000" data-target-class="${e(cls)}" data-target-kind="top" value="${x.top ?? ''}" placeholder="未设"></td><td><input type="number" min="0" max="2000" data-target-class="${e(cls)}" data-target-kind="a1" value="${x.a1 ?? ''}" placeholder="未设"></td></tr>`;
      })
      .join('');
    return `<div class="key-drawer">
      <p class="inline-help">${e(data.grade)} 各班目标（人数）。留空表示不设目标；优生页显示“本次 / 上次 / 目标”。</p>
      <label class="field">名次线（统计前多少名）<input id="target-rank-line" type="number" min="1" max="5000" value="${n(data.rank_line)}"></label>
      <div class="table-wrap"><table><thead><tr><th>班级</th><th>前 N 名人数目标</th><th>总分 A1 人数目标</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div id="class-targets-error" class="error" hidden></div>
      <div class="form-actions"><button type="button" class="btn primary small" data-action="save-class-targets">保存目标</button></div>
    </div>`;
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

  // One A4 page per class: the page shrinks font and row padding until it fits.
  function print(briefs, opts = {}) {
    const list = (Array.isArray(briefs) ? briefs : [briefs]).filter(b => b?.elite_tracking?.available);
    if (!list.length) return;
    const first = list[0].meta;
    const kind = opts.view === 'leader' ? '领导版' : '教师版';
    const title =
      list.length === 1
        ? `${first.grade} ${first.class}班 优生追踪（${kind}）`
        : `${first.grade} 优生追踪（${kind} · 每班1页）`;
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
      <div class="pages">${list.map(b => pageHTML(b, opts)).join('')}</div>
      <script>
        (function(){
          const LIMIT_PX = 1000; // conservative: the preview is narrower than the printed page, so it wraps more and over-shrinks slightly (verified: 20 classes → 20 PDF pages)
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

  window.LeaderElite = { CSS, pageHTML, tabHTML, keyDrawerHTML, targetsDrawerHTML, print };
})();
