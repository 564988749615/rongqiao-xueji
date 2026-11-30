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
    .ep-head h1{margin:2px 0 0;font-size:1.5em;line-height:1.25;white-space:nowrap}
    .ep-head h1 small{font-size:.62em;font-weight:600;color:var(--ink-secondary)}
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
    .ep-headline{margin:0 0 4px;font-weight:700;font-size:1.12em;color:var(--ink)}
    .ep-names{color:var(--ink-secondary)}
    .ep-strip{margin-bottom:6px;font-size:.95em}
    .ep-nowrap{white-space:nowrap}
    .ep-table th.ep-memo,.ep-table td.ep-memo{width:16%;border-left:1px dashed var(--line-strong)}
    .ep-table td small{color:var(--ink-secondary)}
    .ep-toolbar{flex-wrap:wrap;gap:8px;margin-bottom:10px}
    .ep-toolbar .spacer{flex:1}
    .ep-stable-row{display:grid;grid-template-columns:5.5em 1fr;gap:6px;padding:3px 0;border-bottom:1px solid var(--line)}
    .ep-stable-row > div{display:flex;flex-wrap:wrap;gap:2px 10px}
    .ep-chip{white-space:nowrap}
    .ep-chip small{color:var(--ink-secondary)}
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

  function tierText(t) {
    return t.tiers.map(x => `${x.label} 前${n(x.cum_pct, 0)}%`).join(' · ');
  }

  function cell(label, value, note) {
    return `<div class="ep-cell"><span>${label}</span><b>${value}</b>${note ? `<small>${note}</small>` : ''}</div>`;
  }

  // ① 结论 + ② 关键数字: answers "more or fewer elites, and how is the class overall".
  function summaryHTML(brief) {
    const t = brief.elite_tracking;
    const v = brief.vs_prev;
    const s = t.summary;
    const cmp = Boolean(t.compare_exam);
    const mean = v?.available ? v.mean || {} : null;
    const st = v?.available ? v.students || {} : null;
    const tierCounts = s.by_tier.map(x => `${e(x.label)} ${n(x.count)}`).join(' / ');
    const tierPrev = cmp ? `上次 ${s.by_tier.map(x => n(x.prev_count)).join(' / ')}` : '';
    const cells = [
      cell(
        '优生人数',
        `${n(t.share.count)}人`,
        `占全班 ${n(t.share.rate, 1)}%（年级基准 ${n(t.share.expected_pct, 0)}%）${cmp ? ` · 较上次 ${Z.signed(t.share.count - s.prev_total, 0)}` : ''}`
      ),
      cell(s.by_tier.map(x => e(x.label)).join(' / '), tierCounts, tierPrev),
      cmp
        ? cell(
            '优生下降 / 掉出',
            `<em class="ep-down">${n(s.declined)}</em> / <em class="ep-down">${n(s.dropped)}</em>`,
            `未下降 ${n(s.held)} · 新进 ${n(s.new_in)}`
          )
        : '',
      mean
        ? cell(
            '班级均分 · 排名',
            `${n(mean.curr_mean, 1)} · 第${n(mean.class_rank_curr)}`,
            `共${n(mean.class_rank_total)}班 · 上次第${n(mean.class_rank_prev)} · 离均差 ${Z.signed(mean.curr_mean_diff, 1)}`
          )
        : '',
      st
        ? cell(
            '全班名次',
            `进${n(st.improved_count)} · 退${n(st.declined_count)}`,
            `跨次匹配 ${n(st.matched_count)} 人`
          )
        : '',
    ].filter(Boolean);
    const verdict = v?.available
      ? `<div class="ep-verdict"><span class="ep-tag ${TONE[v.verdict.tone] || ''}">全班：${e(v.verdict.label)}</span><span>${e(v.verdict.summary_text)}</span></div>`
      : '';
    return `<div class="ep-overall">
      <p class="ep-headline">${e(t.headline)}</p>
      ${verdict}
      <div class="ep-cells" style="grid-template-columns:repeat(${cells.length},minmax(0,1fr))">${cells.join('')}</div>
    </div>`;
  }

  // ③ 学科短板 — lands on a subject teacher: elites below that subject's A line, and whose weakest subject it is.
  function gapsHTML(t) {
    if (!t.subject_gaps.length) return '<p class="ep-empty">本班优生各科均在 A 档线以上。</p>';
    const rows = t.subject_gaps
      .map(
        g =>
          `<tr><td class="ep-name">${e(g.subject)}</td><td>${e(g.teacher || '—')}</td><td class="num"><b class="${g.off_line ? 'ep-down' : ''}">${n(g.off_line)}</b></td><td class="num">${n(g.first_weak)}</td><td class="ep-names">${e(g.names.join('、') || '—')}</td></tr>`
      )
      .join('');
    return `<table class="ep-table"><thead><tr><th>学科</th><th>任课教师</th><th class="num">优生未过该科线</th><th class="num">第一弱科人数</th><th>未过线的优生</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function situationTag(r) {
    if (!r.curr_level || !r.prev_level) return '';
    if (/^掉出/.test(r.status)) return '<span class="ep-tag is-bad">掉出</span>';
    if (/^降档/.test(r.change_text)) return '<span class="ep-tag is-bad">降档</span>';
    return '<span class="ep-tag is-warn">退步</span>';
  }

  // ④ 需要谈话: fell out of the elite tiers, then declined elites (tier drops first, then biggest rank loss).
  function focusHTML(t) {
    if (!t.focus.length) return '<p class="ep-empty">本次没有下降或掉出的优生。</p>';
    const rows = t.focus
      .map((r, i) => {
        const levels = `${levelChip(r.prev_level)}<span class="ep-arrow">→</span>${levelChip(r.curr_level)}`;
        return `<tr><td class="num">${i + 1}</td><td class="ep-name">${e(r.name)}</td><td>${levels}</td><td class="num">${n(r.prev_rank)} → <b>${n(r.curr_rank)}</b></td><td>${situationTag(r)} ${e(r.change_text)}</td><td>${weakHTML(r.weak)}</td></tr>`;
      })
      .join('');
    return `<table class="ep-table"><thead><tr><th class="num">#</th><th>姓名</th><th>总分档位</th><th class="num">年级名次</th><th>情况</th><th>薄弱学科 · 档位走势（${e(t.trend_exams.length)}场）</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  // ⑤ 稳定优生: names only (rank and weakest subject) — they need no meeting, just the record.
  function stableHTML(t) {
    if (!t.stable.length) return '<p class="ep-empty">无。</p>';
    return t.groups
      .map(g => {
        const members = t.stable.filter(r => r.curr_level === g.label);
        if (!members.length) return '';
        const items = members
          .map(
            r =>
              `<span class="ep-chip">${/^新进/.test(r.change_text) ? '<b class="ep-up">★</b>' : ''}${e(r.name)} <small>${n(r.curr_rank)}名${r.declined ? ` <b class="ep-down">↓${n(-r.rank_change)}</b>` : ''}${r.weak?.[0] ? ` · ${e(r.weak[0].subject)}` : ''}</small></span>`
          )
          .join('');
        return `<div class="ep-stable-row"><strong>${e(g.label)}（${n(members.length)}人）</strong><div>${items}</div></div>`;
      })
      .join('');
  }

  function leaderPageHTML(brief) {
    const m = brief.meta;
    const t = brief.elite_tracking;
    if (!t?.available) return '';
    const cmp = t.compare_exam;
    const listed = t.elites.length + t.dropped.length;
    const classSize = brief.headline?.participants;
    const focusTitle = cmp
      ? `三、需要谈话的优生 ${n(t.focus.length)} 人<small>掉出 ${n(t.dropped.length)} · 降档或退步≥${n(t.talk_threshold)}名 ${n(t.focus.length - t.dropped.length)}，按严重程度排列</small>`
      : '三、需要谈话的优生<small>暂无上次考试，无法判断升降</small>';
    return `<section class="ep-page">
      <header class="ep-head">
        <div>
          <div class="ep-brand">融侨学迹 · 优生追踪（领导版）</div>
          <h1>${e(m.grade)} · ${e(m.class)}班 优生追踪 <small>${e(tierText(t))}</small></h1>
        </div>
        <div class="ep-meta">
          <strong>${e(m.exam_name)}（${e(m.exam_date)}）</strong>
          <span>对比：${e(cmp ? cmp.name : '暂无上次考试')} ｜ 班主任：${e(m.homeroom || '未录入')}</span>
          <span>本页仅列优生 ${n(listed)} 人${classSize ? `（全班实考 ${n(classSize)} 人）` : ''}</span>
        </div>
      </header>
      ${Z.scopeNotice(m)}
      <section class="ep-section"><h2>一、结论</h2>${summaryHTML(brief)}</section>
      <section class="ep-section"><h2>二、学科短板<small>优生中该科未进年级前${n(t.share.expected_pct, 0)}%的人数，落实到任课教师</small></h2>${gapsHTML(t)}</section>
      <section class="ep-section${t.focus.length ? ' is-drop' : ''}"><h2>${focusTitle}</h2>${focusHTML(t)}</section>
      <section class="ep-section"><h2>四、稳定优生 ${n(t.stable.length)} 人<small>档位未降、退步不足${n(t.talk_threshold)}名；“名”前为年级名次，↓为小幅退步名次，后为第一弱科，★为新进</small></h2>${stableHTML(t)}</section>
      <p class="ep-note">口径：优生＝总分 ${e(tierText(t))}；“下降”＝年级名次退步或总分降档（退步不足 ${n(t.talk_threshold)} 名记为小幅波动，列入稳定名单）；“未过该科线”＝该科档位不在 ${e(t.tiers.map(x => x.label).join('/'))}；第一弱科＝学科名次相对总分名次最靠后的一科；档位走势依次为：${e(t.trend_exams.join(' › '))}。${e(Z.versionLabel(m))}。</p>
    </section>`;
  }

  // ---------------------------------------------------------------- 教师版：一页内逐人标注

  const SCOPES = { elite: 'A1/A2 优生', key: '重点人头', both: '优生 + 重点人头' };

  // Who appears on the teacher page: elites (and those who fell out of them), 年级重点人头, or both — by grade rank.
  function rosterRows(t, scope) {
    const all = [...t.elites, ...t.dropped, ...(t.key_extra || [])];
    const rows = scope === 'key' ? all.filter(r => r.is_key) : scope === 'both' ? all : [...t.elites, ...t.dropped];
    return rows.slice().sort((a, b) => (a.curr_rank ?? 1e9) - (b.curr_rank ?? 1e9));
  }

  function slideTag(r, eliteLabels) {
    if (r.prev_level == null) return '<span class="ep-tag">无上次</span>';
    if (eliteLabels.includes(r.prev_level) && !eliteLabels.includes(r.curr_level))
      return '<span class="ep-tag is-bad">掉出优生</span>';
    if (r.declined) return '<span class="ep-tag is-bad">下滑</span>';
    if (/^新进/.test(r.change_text)) return '<span class="ep-tag is-good">新进优生</span>';
    return '<span class="ep-tag is-good">未下滑</span>';
  }

  // This exam only: subject, its tier now, its grade rank (trends stay on the leader page).
  function weakNowHTML(weak) {
    if (!weak?.length) return '<span class="muted">—</span>';
    return weak
      .map(w => {
        const now = w.trend?.length ? w.trend[w.trend.length - 1].level : null;
        return `<span class="ep-weak"><span class="ep-sub">${e(w.subject)}</span>${levelChip(now)}${w.rank != null ? `<small> 第${n(w.rank)}名</small>` : ''}</span>`;
      })
      .join('');
  }

  function teacherRowHTML(r, i, eliteLabels) {
    const now = `${levelChip(r.curr_level)} 第<b>${n(r.curr_rank)}</b>名${r.class_rank != null ? ` <small>班${n(r.class_rank)}</small>` : ''}`;
    const prev = r.prev_level ? `${levelChip(r.prev_level)} 第${n(r.prev_rank)}名` : '<span class="muted">—</span>';
    return `<tr class="${r.declined ? 'is-declined' : ''}"><td class="num">${i + 1}</td><td class="ep-name">${e(r.name)}${r.is_key ? ' <span class="ep-tag is-warn">重点</span>' : ''}</td><td class="ep-nowrap">${now}</td><td class="ep-nowrap">${prev}</td><td class="ep-nowrap">${slideTag(r, eliteLabels)} <small>${e(r.change_text)}</small></td><td>${weakNowHTML(r.weak)}</td><td class="ep-memo"></td></tr>`;
  }

  function teacherPageHTML(brief, scope = 'elite') {
    const m = brief.meta;
    const t = brief.elite_tracking;
    if (!t?.available) return '';
    const eliteLabels = t.tiers.map(x => x.label);
    const rows = rosterRows(t, scope);
    const cmp = t.compare_exam;
    const s = t.summary;
    const v = brief.vs_prev;
    const slid = rows.filter(r => r.declined).length;
    const strip = [
      `本页 ${n(rows.length)} 人（${e(SCOPES[scope])}）`,
      `本次优生 ${n(t.elites.length)} 人：${s.by_tier.map(x => `${e(x.label)} ${n(x.count)}`).join('、')}${cmp ? `（上次 ${n(s.prev_total)}）` : ''}`,
      cmp ? `本页下滑 <b class="ep-down">${n(slid)}</b> 人` : '',
      cmp && t.dropped.length ? `掉出优生 <b class="ep-down">${n(t.dropped.length)}</b> 人` : '',
      t.key_count ? `重点人头 ${n(t.key_count)} 人` : '',
      v?.available ? `全班：${e(v.verdict.label)}` : '',
    ]
      .filter(Boolean)
      .join('　·　');
    const body = rows.length
      ? `<table class="ep-table"><thead><tr><th class="num">#</th><th>姓名</th><th>本次（档位 · 年级名次）</th><th>上次</th><th>下滑了没</th><th>本次薄弱学科（档位 · 学科年级名次）</th><th class="ep-memo">老师备注</th></tr></thead><tbody>${rows.map((r, i) => teacherRowHTML(r, i, eliteLabels)).join('')}</tbody></table>`
      : `<p class="ep-empty">${scope === 'elite' ? '本次本班没有 A1/A2 优生。' : '本班没有匹配到重点人头。请在「重点人头」中添加或核对名单。'}</p>`;
    return `<section class="ep-page">
      <header class="ep-head">
        <div>
          <div class="ep-brand">融侨学迹 · 优生追踪（教师版 · 逐人标注）</div>
          <h1>${e(m.grade)} · ${e(m.class)}班 优生追踪 <small>${e(tierText(t))}</small></h1>
        </div>
        <div class="ep-meta">
          <strong>${e(m.exam_name)}（${e(m.exam_date)}）</strong>
          <span>对比：${e(cmp ? cmp.name : '暂无上次考试')} ｜ 班主任：${e(m.homeroom || '未录入')}</span>
        </div>
      </header>
      ${Z.scopeNotice(m)}
      <div class="ep-overall ep-strip">${strip}</div>
      ${body}
      <p class="ep-note">按本次年级名次排列。“下滑”＝年级名次退步或总分降档；薄弱学科为学科名次相对总分名次最弱的 2 科，档位与名次均为本次；历次走势见领导版；“重点”为年级重点人头。${e(Z.versionLabel(m))}。</p>
    </section>`;
  }

  function pageHTML(brief, opts = {}) {
    return opts.view === 'leader' ? leaderPageHTML(brief) : teacherPageHTML(brief, opts.scope || 'elite');
  }

  // Screen tab: options (版式、名单范围、重点人头) + the same page markup the print uses.
  function tabHTML(brief, state = {}) {
    const t = brief.elite_tracking;
    if (!t?.available) return '<p class="muted">口径中没有 A 档等级，无法生成优生追踪。</p>';
    const view = state.eliteView === 'leader' ? 'leader' : 'teacher';
    const scope = SCOPES[state.eliteScope] ? state.eliteScope : 'elite';
    const pill = (action, key, value, label, current) =>
      `<button type="button" class="${current === value ? 'active' : ''}" data-action="${action}" data-${key}="${value}">${label}</button>`;
    return `
      <div class="toolbar-inline ep-toolbar">
        <div class="seg-pills" role="group" aria-label="版式">${pill('elite-view', 'view', 'teacher', '教师版 · 逐人标注', view)}${pill('elite-view', 'view', 'leader', '领导版 · 汇总', view)}</div>
        ${
          view === 'teacher'
            ? `<div class="seg-pills" role="group" aria-label="名单范围">${Object.entries(SCOPES)
                .map(([k, label]) => pill('elite-scope', 'scope', k, label, scope))
                .join('')}</div>`
            : ''
        }
        <button type="button" class="btn secondary small" data-action="open-key-students">重点人头（本班 ${n(t.key_count || 0)} 人）</button>
        <span class="spacer"></span>
        <button type="button" class="btn secondary small" data-action="print-elite-current">打印本班</button>
        <button type="button" class="btn primary small" data-action="print-elite-report">打印各班（每班1页）</button>
      </div>
      <div class="ep-screen">${pageHTML(brief, { view, scope })}</div>`;
  }

  // ---------------------------------------------------------------- 重点人头管理（抽屉）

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
      <p class="inline-help">${e(data.grade)} · 共 ${n(items.length)} 人${data.exam ? `，按「${e(data.exam.name)}」匹配到 ${n(matched)} 人` : ''}。重点人头会在“优生追踪”中标出“重点”，非优生也会列入（选择“重点人头”或“优生 + 重点人头”）。</p>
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

  window.LeaderElite = { CSS, pageHTML, tabHTML, keyDrawerHTML, print };
})();
