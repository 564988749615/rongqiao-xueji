'use strict';
/* 融侨学迹 · 学生个人学业诊断成长卡（零他人隐私，A4 一页两生 / 一页一生出版级套打） */
(() => {
  const e = v => Z.escape(v ?? '');
  const n = (v, d = 1) => Z.num(v, d);

  function radarSVG(subjects) {
    const valid = (subjects || []).filter(s => s.pr !== null && s.pr !== undefined);
    if (valid.length < 3) {
      return '<div class="sc-chart-empty">有效学科不足 3 科，暂不绘制雷达图</div>';
    }
    const size = 196,
      cx = size / 2,
      cy = size / 2,
      rMax = 66;
    const count = valid.length;
    const polar = (idx, ratio) => {
      const ang = -Math.PI / 2 + (idx * 2 * Math.PI) / count;
      return [cx + Math.cos(ang) * rMax * ratio, cy + Math.sin(ang) * rMax * ratio];
    };
    const rings = [0.25, 0.5, 0.75, 1]
      .map(ratio => {
        const pts = valid
          .map((_, i) =>
            polar(i, ratio)
              .map(v => v.toFixed(1))
              .join(',')
          )
          .join(' ');
        return `<polygon points="${pts}" fill="none" stroke="var(--tpl-group-row)" stroke-width="${ratio === 1 ? 1.1 : 0.75}" stroke-dasharray="${ratio === 0.5 ? '3 2' : 'none'}"/>`;
      })
      .join('');
    const spokes = valid
      .map((s, i) => {
        const [x2, y2] = polar(i, 1);
        const [lx, ly] = polar(i, 1.24);
        const anchor = Math.abs(lx - cx) < 8 ? 'middle' : lx > cx ? 'start' : 'end';
        return (
          `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--tpl-group-row)" stroke-width="0.8"/>` +
          `<text x="${lx.toFixed(1)}" y="${(ly + 3.5).toFixed(1)}" text-anchor="${anchor}" font-size="9.5" fill="var(--print-control-dark-8)" font-weight="600">${e(s.subject)}</text>`
        );
      })
      .join('');
    const dataPts = valid.map((s, i) => polar(i, Math.max(0.08, Math.min(1, Number(s.pr) / 100))));
    const poly = `<polygon points="${dataPts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="rgb(var(--primary-rgb) / 0.20)" stroke="var(--primary)" stroke-width="1.8"/>`;
    const dots = dataPts
      .map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" fill="var(--primary)"/>`)
      .join('');
    return `<svg class="sc-radar" viewBox="0 0 ${size} ${size}" role="img" aria-label="学科均衡雷达图">${rings}${spokes}${poly}${dots}</svg>`;
  }

  function historySparkSVG(history) {
    const valid = (history || []).filter(h => h.pr !== null && h.pr !== undefined);
    if (valid.length < 2) {
      return '<div class="sc-chart-empty">导入同年级多场考试后，此处自动绘制个人成长曲线</div>';
    }
    const w = 228,
      h = 112,
      pl = 28,
      pr = 16,
      top = 20,
      bot = 84;
    const vals = valid.map(x => Number(x.pr));
    const lo = Math.max(0, Math.floor((Math.min(...vals) - 10) / 10) * 10);
    const hi = Math.min(100, Math.ceil((Math.max(...vals) + 10) / 10) * 10);
    const span = Math.max(hi - lo, 20);
    const xFor = i => pl + (i * (w - pl - pr)) / (valid.length - 1);
    const yFor = v => bot - ((v - lo) / span) * (bot - top);
    const pts = valid.map((item, i) => [xFor(i), yFor(Number(item.pr))]);
    const ticks = [lo, Math.round((lo + hi) / 2), hi]
      .map(v => {
        const y = yFor(v);
        return (
          `<line x1="${pl}" y1="${y.toFixed(1)}" x2="${w - pr}" y2="${y.toFixed(1)}" stroke="var(--heat-lead)" stroke-width="0.8"/>` +
          `<text x="${pl - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="8.5" fill="var(--print-placeholder-11)">${v}</text>`
        );
      })
      .join('');
    const labels = pts
      .map(
        ([x, y], i) =>
          `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="var(--surface)" stroke="var(--primary)" stroke-width="1.8"/>` +
          `<text x="${x.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="8.5" fill="var(--print-primary-dark-1)" font-weight="650">${n(vals[i], 0)}</text>` +
          `<text x="${x.toFixed(1)}" y="${h - 8}" text-anchor="middle" font-size="8" fill="var(--print-placeholder-4)">${e((valid[i].date || valid[i].exam_name || '').slice(-5))}</text>`
      )
      .join('');
    return `<svg class="sc-spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="个人年级百分位成长走势">${ticks}<polyline fill="none" stroke="var(--primary)" stroke-width="2" points="${pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}"/>${labels}</svg>`;
  }

  function singleCardHTML(card, meta, { hideRank = true, hideScore = false, compact = true } = {}) {
    const subRows = (card.subjects || [])
      .map(s => {
        const prVal = s.pr != null ? Math.max(0, Math.min(100, Number(s.pr))) : null;
        const lvlText = e(s.level !== '—' ? s.level : s.grade);
        const prHTML =
          prVal == null
            ? '—'
            : `<span class="pr-bar"><i style="width:${prVal}%"></i></span><span class="pr-num">${n(prVal, 0)}%</span>`;
        if (hideScore) {
          const { label: posLabel, tone: posCls } = s.strength || { label: '—', tone: '' };
          return `<tr>
          <td class="sub-name">${e(s.subject)}</td>
          <td class="center"><span class="lvl-pill">${lvlText}</span></td>
          <td class="pr-cell">${prHTML}</td>
          <td class="center ${posCls}">${posLabel}</td>
        </tr>`;
        }
        const diffTxt = s.mean_diff == null ? '—' : `${s.mean_diff >= 0 ? '+' : ''}${n(s.mean_diff, 1)}`;
        const diffCls = s.mean_diff == null ? '' : s.mean_diff >= 0 ? 'pos' : 'neg';
        return `<tr>
        <td class="sub-name">${e(s.subject)}</td>
        <td class="num"><b>${s.score == null ? '缺' : n(s.score, 1)}</b>${s.full_mark ? `<small>/${n(s.full_mark, 0)}</small>` : ''}</td>
        <td class="center"><span class="lvl-pill">${lvlText}</span></td>
        <td class="pr-cell">${prHTML}</td>
        <td class="num ${diffCls}">${diffTxt}</td>
      </tr>`;
      })
      .join('');

    const adv = card.advice || {};
    const verStamp = Z.versionLabel(meta);
    const modeTag = hideScore
      ? '仅等级与相对强弱（零分零名次）'
      : hideRank
        ? '仅含本人成绩（已隐藏名次）'
        : '仅含本人成绩（隐私保护版）';
    const hideEffectiveRank = hideRank || hideScore;
    return `<article class="student-card ${compact ? 'is-compact' : 'is-full'}">
      <header class="sc-header">
        <div>
          <div class="sc-school">融侨学迹 · 学生个人学业诊断成长卡</div>
          <h2>${e(card.name)} <span class="sc-cls">${e(meta.grade)} ${e(card.class)}班</span></h2>
        </div>
        <div class="sc-exam-meta">
          <strong>${e(meta.exam_name)}</strong>
          <span>${e(meta.date)} · ${modeTag}</span>
        </div>
      </header>
      <div class="sc-kpis">
        ${
          hideScore
            ? `<div class="sc-kpi"><small>学业等级</small><strong>${e(card.total_level !== '—' ? card.total_level : card.total_grade)}</strong></div>
             <div class="sc-kpi"><small>参评学科</small><strong>${(card.subjects || []).length}<em>科</em></strong></div>`
            : `<div class="sc-kpi"><small>总分</small><strong>${card.total == null ? '—' : n(card.total, 1)}${card.full_total ? `<em>/${n(card.full_total, 0)}</em>` : '<em>分</em>'}</strong></div>
             <div class="sc-kpi"><small>学业等级</small><strong>${e(card.total_level !== '—' ? card.total_level : card.total_grade)}</strong></div>`
        }
        <div class="sc-kpi accent">
          <small>年级百分位（PR）</small>
          <strong>${card.pr == null ? '—' : `超越 ${n(card.pr, 1)}%`}</strong>
        </div>
        <div class="sc-kpi">
          <small>${hideEffectiveRank ? '标准分（T分）' : '年级参考位次'}</small>
          <strong>${hideEffectiveRank ? (card.t_score == null ? '—' : n(card.t_score, 1)) : card.rank == null ? '—' : `${n(card.rank, 0)} / ${n(card.participants, 0)}`}</strong>
        </div>
      </div>
      <div class="sc-body">
        <div class="sc-table-col">
          <table>
            <thead>${
              hideScore
                ? '<tr><th>学科</th><th class="center">等级</th><th>学科年级百分位</th><th class="center">强弱定位</th></tr>'
                : '<tr><th>学科</th><th class="num">得分</th><th class="center">等级</th><th>学科年级百分位</th><th class="num">较均分</th></tr>'
            }</thead>
            <tbody>${subRows}</tbody>
          </table>
        </div>
        <div class="sc-visual-col">
          <div class="sc-chart-box">
            <div class="sc-chart-title">学科均衡雷达图<span>按学科年级百分位绘制，越向外越强</span></div>
            ${radarSVG(card.subjects)}
          </div>
          ${
            !compact || (card.history || []).length >= 2
              ? `<div class="sc-chart-box">
            <div class="sc-chart-title">历次成长曲线<span>年级百分位（已消除试卷难易波动）</span></div>
            ${historySparkSVG(card.history)}
          </div>`
              : ''
          }
        </div>
      </div>
      <div class="sc-advice">
        <p><b>优势肯定：</b>${e(adv.strength_text || '')}</p>
        <p><b>提分抓手：</b>${e(adv.focus_text || '')}${adv.trend_text ? ` ${e(adv.trend_text)}` : ''}</p>
      </div>
      <footer class="sc-sign">
        <span>学生反思 / 近期目标：<small class="sc-ver">${e(verStamp)}</small></span>
        <span class="sc-sign-right">家长签字：<u>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</u> &nbsp;日期：<u>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</u></span>
      </footer>
    </article>`;
  }

  // Shared document shell for every card output: the print preview and each parent's offline file (ADR-022).
  function cardsDocument({ title, barText, pagesHTML }) {
    return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>${e(title)}</title>
<style>${Z.designTokensCSS()}
  @page { size: A4 portrait; margin: 9mm 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "PingFang SC","Microsoft YaHei","Hiragino Sans GB",sans-serif; color: var(--control-dark-hover); background: var(--nav-active); font-size: 11px; line-height: 1.42; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .print-bar { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 20px; background: var(--print-control-dark-1); color: var(--ink-inverse); font-size: 13px; }
  .print-bar button { background: var(--primary); color: var(--ink-inverse); border: 0; border-radius: 6px; padding: 7px 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
  .print-bar button:hover { background: var(--primary-dark); }
  .print-canvas { padding: 16px 0 32px; display: flex; flex-direction: column; align-items: center; gap: 18px; }
  .a4-sheet { width: 210mm; min-height: 297mm; background: var(--surface); padding: 8mm 10mm; box-shadow: 0 8px 28px rgb(var(--print-shadow-rgb) / .16); display: flex; flex-direction: column; justify-content: space-between; }
  .student-card { border: 1.2px solid var(--print-tpl-group-row-1); border-radius: 8px; padding: 9px 12px; display: flex; flex-direction: column; gap: 6px; break-inside: avoid; }
  .student-card.is-compact { height: 133mm; padding: 8px 11px; gap: 5px; overflow: hidden; }
  .student-card.is-full { min-height: 274mm; padding: 16px 18px; gap: 12px; font-size: 12px; }
  .cut-line { border-top: 1px dashed var(--print-diverge-neg-4); text-align: center; position: relative; margin: 1.5mm 0; height: 0; }
  .cut-line span { position: relative; top: -7px; background: var(--surface); padding: 0 8px; font-size: 9.5px; color: var(--print-diverge-neg-2); }
  .sc-header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1.8px solid var(--primary); padding-bottom: 4px; }
  .sc-school { font-size: 9.5px; color: var(--primary); font-weight: 650; letter-spacing: 0.04em; }
  .sc-header h2 { margin: 1px 0 0; font-size: 15.5px; color: var(--control-dark-hover); }
  .sc-cls { font-size: 11px; font-weight: 500; color: var(--print-ink-secondary-8); margin-left: 6px; }
  .sc-exam-meta { text-align: right; }
  .sc-exam-meta strong { display: block; font-size: 11.5px; color: var(--print-control-dark-2); }
  .sc-exam-meta span { font-size: 9px; color: var(--print-placeholder-10); }
  .sc-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .sc-kpi { border: 1px solid var(--tpl-group-row); border-radius: 6px; padding: 4px 8px; background: var(--prompt-surface); }
  .sc-kpi.accent { background: var(--primary-soft); border-color: var(--print-spotlight-link-1); }
  .sc-kpi small { display: block; font-size: 9px; color: var(--print-placeholder-6); }
  .sc-kpi strong { display: block; font-size: 13.5px; color: var(--print-control-dark-4); font-variant-numeric: tabular-nums; margin-top: 1px; }
  .sc-kpi strong em { font-style: normal; font-size: 9.5px; font-weight: 500; color: var(--print-placeholder-9); margin-left: 2px; }
  .sc-body { display: grid; grid-template-columns: 1.32fr 0.92fr; gap: 9px; align-items: start; flex: 1; min-height: 0; }
  table { width: 100%; border-collapse: collapse; font-size: 10px; }
  .is-full table { font-size: 11.5px; }
  th, td { border: 1px solid var(--tpl-group-row); padding: 3px 5.5px; text-align: left; }
  .is-full th, .is-full td { padding: 6px 8px; }
  th { background: var(--tier-b2-bg); color: var(--print-anchor-4); font-weight: 650; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .center { text-align: center; }
  .sub-name { font-weight: 600; color: var(--print-control-dark-5); }
  td small { color: var(--print-placeholder-13); font-weight: 400; font-size: 9px; }
  .lvl-pill { display: inline-block; padding: 0 5px; border-radius: 3px; background: var(--primary-soft); color: var(--print-primary-dark-1); font-weight: 650; font-size: 9.5px; }
  .pr-cell { white-space: nowrap; width: 88px; }
  .pr-bar { display: inline-block; width: 44px; height: 5.5px; background: var(--heat-lead); border-radius: 3px; vertical-align: middle; overflow: hidden; margin-right: 4px; }
  .pr-bar i { display: block; height: 100%; background: var(--primary); }
  .pr-num { font-size: 9px; color: var(--print-ink-secondary-7); font-variant-numeric: tabular-nums; }
  .pos { color: var(--tier-a1); font-weight: 600; }
  .neg { color: var(--print-tier-c2-1); font-weight: 600; }
  .sc-visual-col { display: flex; flex-direction: column; gap: 5px; }
  .sc-chart-box { border: 1px solid var(--tpl-group-row); border-radius: 6px; padding: 4px 6px; background: var(--prompt-surface); text-align: center; }
  .sc-chart-title { display: flex; justify-content: space-between; align-items: baseline; font-size: 9.5px; font-weight: 650; color: var(--print-anchor-5); margin-bottom: 1px; text-align: left; }
  .sc-chart-title span { font-size: 8px; font-weight: 400; color: var(--print-placeholder-5); }
  .sc-radar { width: 100%; max-width: 122px; height: auto; display: block; margin: 0 auto; }
  .is-full .sc-radar { max-width: 220px; }
  .sc-spark { width: 100%; max-width: 184px; max-height: 76px; height: auto; display: block; margin: 0 auto; }
  .is-full .sc-spark { max-width: 240px; max-height: 120px; }
  .sc-chart-empty { padding: 12px 6px; color: var(--print-placeholder-14); font-size: 9px; }
  .sc-advice { border-left: 3px solid var(--primary); background: var(--prompt-surface); border-radius: 0 5px 5px 0; padding: 4.5px 8px; font-size: 9.8px; line-height: 1.38; }
  .is-full .sc-advice { padding: 10px 12px; font-size: 11.5px; line-height: 1.5; }
  .sc-advice p { margin: 1.5px 0; }
  .sc-sign { display: flex; justify-content: space-between; align-items: flex-end; border-top: 1px dashed var(--print-tpl-group-row-3); padding-top: 4px; font-size: 9.5px; color: var(--print-ink-secondary-9); flex-shrink: 0; }
  .sc-ver { display: block; font-size: 8px; color: var(--print-diverge-neg-1); margin-top: 2px; }
  .is-full .sc-sign { min-height: 58px; padding-top: 10px; font-size: 11px; }
  .print-bar-actions { display: flex; align-items: center; gap: 14px; }
  .bw-toggle { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--tpl-group-row); cursor: pointer; user-select: none; }
  body.bw-preview .print-canvas { filter: grayscale(100%) contrast(1.08); }
  @media print {
    body { background: var(--surface); }
    .print-bar { display: none; }
    .print-canvas { padding: 0; gap: 0; display: block; filter: none !important; }
    .a4-sheet { width: auto; min-height: 0; padding: 0; box-shadow: none; page-break-after: always; break-after: page; }
    .a4-sheet:last-child { page-break-after: auto; break-after: auto; }
  }
</style>
</head>
<body>
  <div class="print-bar">
    <span>${e(barText)}</span>
    <div class="print-bar-actions">
      <label class="bw-toggle"><input type="checkbox" onchange="document.body.classList.toggle('bw-preview',this.checked)">黑白打印预览</label>
      <button type="button" onclick="window.print()">打印 / 另存为 PDF</button>
    </div>
  </div>
  <div class="print-canvas">${pagesHTML}</div>
</body></html>`;
  }

  function printStudentCards(payload, { layout = 'two-up', hideRank = true, hideScore = false } = {}) {
    const cards = payload?.cards || [];
    const meta = payload?.meta || {};
    if (!cards.length) {
      Z.notice('没有可打印的学生诊断卡。', true);
      return;
    }
    const compact = layout === 'two-up';
    const pages = [];
    const perPage = compact ? 2 : 1;
    for (let i = 0; i < cards.length; i += perPage) {
      const slice = cards.slice(i, i + perPage);
      pages.push(
        `<section class="a4-sheet ${compact ? 'sheet-two' : 'sheet-one'}">${slice.map(c => singleCardHTML(c, meta, { hideRank, hideScore, compact })).join(compact && slice.length === 2 ? '<div class="cut-line"><span>沿此虚线裁切</span></div>' : '')}</section>`
      );
    }
    const doc = cardsDocument({
      title: `${meta.grade} ${meta.class ? meta.class + '班' : ''} · 学生个人学业诊断卡（${meta.exam_name}）`,
      barText: `学生个人学业诊断卡 · 共 ${cards.length} 份（${compact ? 'A4 一页两生' : 'A4 一页一生'} · ${hideRank ? '已隐藏具体名次' : '含年级参考位次'}）`,
      pagesHTML: pages.join(''),
    });
    Z.openPrintDocument(doc, 'width=960,height=860');
  }

  // One offline HTML file per student (A4 one-up card), for the parents' ZIP. Contains only that student's data.
  function standaloneCardHTML(card, meta, { hideRank = true, hideScore = false } = {}) {
    return cardsDocument({
      title: `${card.name} · 个人学业诊断卡（${meta.exam_name}）`,
      barText: `${card.class}班 ${card.name} · 个人学业诊断卡（仅含本人数据）`,
      pagesHTML: `<section class="a4-sheet sheet-one">${singleCardHTML(card, meta, { hideRank, hideScore, compact: false })}</section>`,
    });
  }

  // Files of the parents' ZIP: a readme plus <class>班/<class>班_<name>_个人学业诊断卡.html in surname order.
  function studentCardsZipFiles(payload, { className = '', hideRank = true, hideScore = false } = {}) {
    const meta = payload?.meta || {};
    const cards = [...(payload?.cards || [])].sort((a, b) => (a.surname_order ?? 0) - (b.surname_order ?? 0));
    const modeDesc = hideScore
      ? '纯等级与相对强弱（隐藏分数与名次）'
      : hideRank
        ? '隐藏具体名次（含得分、等级与百分位）'
        : '含年级参考位次';
    const readme = [
      '融侨学迹 · 学生个人学业诊断卡（一人一档独立 HTML 包）',
      `考试：${meta.grade || ''} · ${meta.exam_name || ''}（${meta.date || ''}）`,
      `范围：${className ? className + '班' : '全年级'} · 共 ${cards.length} 名学生`,
      `脱敏模式：${modeDesc}`,
      Z.versionLabel(meta),
      '',
      '使用说明：',
      '1. 每位学生对应一份独立 HTML 文件，不含其他任何同学的数据，可直接点对点微信发给家长或在电脑/手机浏览器打开。',
      '2. 所有图表均已内嵌为矢量 SVG，完全离线可看、支持直接打印或存为 A4 PDF。',
      '',
    ].join('\n');
    const files = [{ path: '使用说明.txt', content: readme }];
    const used = new Set();
    const safe = text =>
      String(text || '')
        .replace(/[\\/:*?"<>|]/g, '_')
        .replace(/^_+|_+$/g, '');
    for (const card of cards) {
      const cls = safe(card.class) || '未分班';
      const name = safe(card.name) || '学生';
      let path = `${cls}班/${cls}班_${name}_个人学业诊断卡.html`;
      for (let i = 2; used.has(path); i += 1) path = `${cls}班/${cls}班_${name}_${i}_个人学业诊断卡.html`;
      used.add(path);
      files.push({ path, content: Z.inlineTokens(standaloneCardHTML(card, meta, { hideRank, hideScore })) });
    }
    const prefix = safe(`${meta.grade || ''}_${meta.exam_name || ''}`) || '成绩';
    return { filename: `${prefix}_${className ? className + '班' : '全年级'}_家长版个人诊断卡(一人一档).zip`, files };
  }

  function cardsDrawerHTML(analysis, defaultClass = '') {
    const classes = analysis?.classes || [];
    const selected = defaultClass && classes.includes(defaultClass) ? defaultClass : classes[0] || '';
    return `<form id="student-cards-form" class="s3-form">
      <div class="drawer-intro">
        <p>面向<strong>家长会与学生个人复盘</strong>设计的零隐私泄露诊断卡：每张卡片仅包含该生本人成绩、学科均衡雷达图、年级百分位（PR）及个性化提分建议，<strong>绝不出现其他任何同学信息</strong>。</p>
      </div>
      <div class="rules-row-list">
        <label class="field">
          <span>选择导出范围</span>
          <select name="class_name" id="cards-class-select">
            ${classes.map(c => `<option value="${e(c)}" ${c === selected ? 'selected' : ''}>${e(c)}班（全班批量打印）</option>`).join('')}
            <option value="">全年级全部学生（${(analysis?.students || []).length} 人）</option>
          </select>
        </label>
        <label class="field">
          <span>A4 排版密度</span>
          <select name="layout" id="cards-layout-select">
            <option value="two-up">A4 一页两生（带裁切虚线，最省纸，推荐）</option>
            <option value="one-up">A4 一页一生（宽松版，预留大段学生反思与家长寄语区）</option>
          </select>
        </label>
        <div class="rules-scope-options">
          <label class="rules-scope-check">
            <input type="checkbox" name="hide_rank" id="cards-hide-rank" checked>
            <span>隐藏具体名次（仅展示等级、年级百分位 PR 与标准分 T 分，符合双减隐私规范）</span>
          </label>
          <label class="rules-scope-check">
            <input type="checkbox" name="hide_score" id="cards-hide-score">
            <span>仅展示等级与相对强弱（同时隐藏原始分数与名次，更严格脱敏）</span>
          </label>
        </div>
      </div>
      <div id="cards-error" class="error" hidden></div>
      <div class="form-actions">
        <button type="submit" class="btn primary">生成并预览打印</button>
        <button type="button" class="btn secondary" data-action="download-student-cards-zip">下载一人一档 HTML 包（ZIP 发家长）</button>
        <button type="button" class="btn quiet" data-action="close-drawer">取消</button>
      </div>
    </form>`;
  }

  window.LeaderCards = {
    standaloneCardHTML,
    studentCardsZipFiles,
    radarSVG,
    historySparkSVG,
    printStudentCards,
    cardsDrawerHTML,
  };
})();
