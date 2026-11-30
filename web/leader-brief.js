'use strict';
/* 融侨学迹 · 20%/40% 双线班情分析、教师映射与四套真实打印模板 */
(() => {
  const e = value => Z.escape(value);
  const n = (value, digits = 1) => Z.num(value, digits);
  const { signed, pct: pctText, fixed: fix, option, btn } = Z;

  function dualTimelineSVG(timeline, highRatio, mainRatio) {
    if (!timeline || timeline.length < 2) {
      return '<p class="muted">导入同一届的多场考试后，这里会展示前20%与前40%占比的双线走势。</p>';
    }
    const width = 620,
      height = 220,
      padLeft = 48,
      padRight = 28,
      plotLeft = padLeft + 22,
      plotRight = width - padRight;
    const topY = 26,
      bottomY = height - 42;
    const hVals = timeline.map(x => x.high_rate ?? 0);
    const mVals = timeline.map(x => x.main_rate ?? 0);
    const maxVal = Math.max(55, Math.ceil((Math.max(...hVals, ...mVals, mainRatio * 100) + 8) / 10) * 10);
    const yFor = val => bottomY - (val / maxVal) * (bottomY - topY);
    const xFor = i => plotLeft + (i * (plotRight - plotLeft)) / (timeline.length - 1);

    const hPts = timeline.map((x, i) => [xFor(i), yFor(x.high_rate ?? 0)]);
    const mPts = timeline.map((x, i) => [xFor(i), yFor(x.main_rate ?? 0)]);
    const gridTicks = [0, 0.25, 0.5, 0.75, 1]
      .map(t => {
        const val = Math.round(maxVal * t);
        const y = yFor(val);
        return `<line class="axis" x1="${padLeft}" y1="${y}" x2="${plotRight}" y2="${y}"/><text x="${padLeft - 6}" y="${y + 4}" text-anchor="end">${val}%</text>`;
      })
      .join('');
    const refLines = [
      { val: highRatio * 100, color: 'var(--tier-a1)' },
      { val: mainRatio * 100, color: 'var(--primary)' },
    ]
      .map(
        r =>
          `<line x1="${padLeft}" y1="${yFor(r.val)}" x2="${plotRight}" y2="${yFor(r.val)}" stroke="${r.color}" stroke-dasharray="4 4" stroke-opacity="0.35"/>`
      )
      .join('');

    const hDots = hPts
      .map(
        ([x, y], i) =>
          `<circle cx="${x}" cy="${y}" r="4.5" fill="var(--surface)" stroke="var(--tier-a1)" stroke-width="2.5"><title>${e(timeline[i].name)} 前${Math.round(highRatio * 100)}%：${timeline[i].high_count}人（${pctText(timeline[i].high_rate)}）</title></circle><text x="${x}" y="${y + 15}" text-anchor="middle" fill="var(--tier-a1)">${n(timeline[i].high_rate, 0)}%</text>`
      )
      .join('');
    const mDots = mPts
      .map(
        ([x, y], i) =>
          `<circle cx="${x}" cy="${y}" r="4.5" fill="var(--surface)" stroke="var(--primary)" stroke-width="2.5"><title>${e(timeline[i].name)} 前${Math.round(mainRatio * 100)}%：${timeline[i].main_count}人（${pctText(timeline[i].main_rate)}）</title></circle><text x="${x}" y="${y - 10}" text-anchor="middle" fill="var(--tier-b2-ink)">${n(timeline[i].main_rate, 0)}%</text>`
      )
      .join('');
    const xLabels = timeline
      .map(
        (item, i) => `<text x="${xFor(i)}" y="${height - 12}" text-anchor="middle">${e(item.name.slice(0, 7))}</text>`
      )
      .join('');
    return `<div class="brief-legend"><span><i style="background:var(--primary)"></i>前${Math.round(mainRatio * 100)}%占比（虚线为年级均值）</span><span><i style="background:var(--tier-a1)"></i>前${Math.round(highRatio * 100)}%占比</span></div><svg class="mini-chart brief-dual-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="历次双线占比趋势">${gridTicks}${refLines}<polyline fill="none" stroke="var(--primary)" stroke-width="2.6" points="${mPts.map(p => p.join(',')).join(' ')}"/><polyline fill="none" stroke="var(--tier-a1)" stroke-width="2.6" points="${hPts.map(p => p.join(',')).join(' ')}"/>${mDots}${hDots}${xLabels}</svg>`;
  }

  function actionListTable(brief, tab) {
    const lists = brief.action_lists || {};
    const hLabel = brief.headline.high.label,
      mLabel = brief.headline.main.label;
    if (tab === 'high' || tab === 'main') {
      const items = tab === 'high' ? lists.borderline_high || [] : lists.borderline_main || [];
      const label = tab === 'high' ? hLabel : mLabel;
      return {
        title: `${brief.meta.class}班 · 冲${label}临界与单科短板名单`,
        columns: ['姓名', '总分', '年级名次', `距${label}线差`, '类型', '未达该线学科（缺口分）'],
        rows: items.map(s => [
          s.name,
          s.total,
          s.rank,
          s.score_gap,
          s.single_lame ? '单科短板（速提）' : `${s.missing_subjects.length}科未达`,
          s.missing_subjects.map(m => `${m.subject}${m.gap != null ? `(-${n(m.gap, 1)})` : '(缺)'}`).join('、') ||
            '各科均已达线',
        ]),
        note: `${brief.meta.grade} · ${brief.meta.exam_name} · ${brief.meta.class}班 · 按优先单科短板、分差由小到大排序`,
      };
    }
    if (tab === 'drop') {
      const items = lists.drop_alerts || [];
      return {
        title: `${brief.meta.class}班 · 中优层流失预警名单`,
        columns: ['姓名', '上次层级', '本次层级', '上次名次', '本次名次', '名次退步', '骤降学科'],
        rows: items.map(s => [
          s.name,
          s.prev_tier,
          s.curr_tier,
          s.prev_rank,
          s.curr_rank,
          s.rank_drop != null ? `+${s.rank_drop}` : '—',
          (s.biggest_drop_subjects || []).map(d => `${d.subject}(退${d.drop}名)`).join('、') || '—',
        ]),
        note: `${brief.meta.grade} · ${brief.meta.exam_name} · 较上一场考试掉出${hLabel}或${mLabel}线的学生`,
      };
    }
    if (tab === 'mentor') {
      const items = lists.mentor_list || [];
      const mr = brief.meta.mentor_range;
      const rangeText = mr ? `${mr[0]}-${mr[1]}名` : '未启用';
      return {
        title: `${brief.meta.class}班 · 导师制名单（${rangeText}）`,
        columns: ['姓名', '总分', '年级名次', '班内名次', '优先关注薄弱科'],
        rows: items.map(s => [s.name, s.total, s.rank, s.class_rank, (s.weak || []).join('、') || '—']),
        note: `${brief.meta.grade} · ${brief.meta.exam_name} · ${brief.meta.class}班 · 总分名次区间 ${rangeText}`,
      };
    }
    const items = lists.persistent_weak || [];
    return {
      title: `${brief.meta.class}班 · 连续顽固偏科名单`,
      columns: ['姓名', '本次总分', '年级名次', '顽固弱科', '连续命中次数', '本次该科分', '本次单科名次'],
      rows: items.map(s => [
        s.name,
        s.total,
        s.rank,
        s.subject,
        `${s.hits}/${s.exams_checked}次`,
        s.curr_score,
        s.curr_sub_rank,
      ]),
      note: `${brief.meta.grade} · 最近最多3场考试中至少2次位列前两弱科的学科`,
    };
  }

  function renderActionListsHTML(brief, activeTab) {
    const lists = brief.action_lists || {};
    const hLabel = brief.headline.high.label,
      mLabel = brief.headline.main.label;
    const mr = brief.meta.mentor_range;
    const mentorLabel = mr
      ? `导师制 ${mr[0]}-${mr[1]} (${(lists.mentor_list || []).length})`
      : `导师制 (${(lists.mentor_list || []).length})`;
    const tabs = [
      ['high', `冲${hLabel}临界 (${(lists.borderline_high || []).length})`],
      ['main', `保冲${mLabel}临界 (${(lists.borderline_main || []).length})`],
      ['mentor', mentorLabel],
      ['drop', `中优层流失预警 (${(lists.drop_alerts || []).length})`],
      ['weak', `顽固偏科与突围 (${(lists.persistent_weak || []).length} / ${(lists.breakthroughs || []).length})`],
    ];
    let bodyHTML = '';
    if (activeTab === 'high' || activeTab === 'main') {
      const items = activeTab === 'high' ? lists.borderline_high || [] : lists.borderline_main || [];
      const label = activeTab === 'high' ? hLabel : mLabel;
      bodyHTML = items.length
        ? `<div class="table-wrap"><table><thead><tr><th>姓名</th><th class="number">总分</th><th class="number">年级名次</th><th class="number">距${e(label)}线</th><th>诊断标签</th><th>未达${e(label)}线学科（分差）</th></tr></thead><tbody>${items.map(s => `<tr><td><strong>${e(s.name)}</strong></td><td class="number">${n(s.total)}</td><td class="number">${n(s.rank, 0)}</td><td class="number delta-negative">-${n(s.score_gap)}分</td><td>${s.single_lame ? '<span class="badge warning">单科短板 · 优先认领</span>' : `<span class="badge">${s.missing_subjects.length}科待补</span>`}</td><td>${e(s.missing_subjects.map(m => `${m.subject}${m.gap != null ? `(-${n(m.gap, 1)})` : '(缺)'}`).join('、') || '各科均达线')}</td></tr>`).join('')}</tbody></table></div>`
        : `<p class="muted">当前范围下没有落入冲${e(label)}临界区间的学生。</p>`;
    } else if (activeTab === 'mentor') {
      const items = lists.mentor_list || [];
      bodyHTML = !mr
        ? '<p class="muted">当前未启用导师制名次区间，可在「调整统计口径 → 常用口径」中设置（如 180-300）。</p>'
        : items.length
          ? `<div class="table-wrap"><table><thead><tr><th>姓名</th><th class="number">总分</th><th class="number">年级名次</th><th class="number">班内名次</th><th>优先关注薄弱科</th></tr></thead><tbody>${items.map(s => `<tr><td><strong>${e(s.name)}</strong></td><td class="number">${n(s.total)}</td><td class="number">${n(s.rank, 0)}</td><td class="number">${n(s.class_rank, 0)}</td><td>${e((s.weak || []).join('、') || '—')}</td></tr>`).join('')}</tbody></table></div>`
          : `<p class="muted">本班在总分名次 ${mr[0]}–${mr[1]} 区间内暂无学生。</p>`;
    } else if (activeTab === 'drop') {
      const items = lists.drop_alerts || [];
      bodyHTML = !brief.flow.available
        ? `<div class="support-note">${e(brief.flow.reason)}</div>`
        : items.length
          ? `<div class="table-wrap"><table><thead><tr><th>姓名</th><th>上次层级</th><th>本次层级</th><th class="number">上次名次</th><th class="number">本次名次</th><th class="number">退步</th><th>骤降学科</th></tr></thead><tbody>${items.map(s => `<tr><td><strong>${e(s.name)}</strong></td><td>${e(s.prev_tier)}</td><td><span class="badge warning">${e(s.curr_tier)}</span></td><td class="number">${n(s.prev_rank, 0)}</td><td class="number">${n(s.curr_rank, 0)}</td><td class="number delta-negative">${s.rank_drop != null ? `退${s.rank_drop}名` : '—'}</td><td>${e((s.biggest_drop_subjects || []).map(d => `${d.subject}(退${d.drop}名)`).join('、') || '—')}</td></tr>`).join('')}</tbody></table></div>`
          : '<p class="muted">本班较上次没有掉出双线的学生，守线稳健。</p>';
    } else {
      const weak = lists.persistent_weak || [],
        rise = lists.breakthroughs || [];
      bodyHTML = `<div class="two-col"><div><h3 style="margin:0 0 10px">连续顽固偏科</h3>${weak.length ? `<div class="table-wrap"><table><thead><tr><th>姓名</th><th class="number">名次</th><th>顽固弱科</th><th>命中</th></tr></thead><tbody>${weak.map(s => `<tr><td>${e(s.name)}</td><td class="number">${n(s.rank, 0)}</td><td><span class="badge warning">${e(s.subject)}</span></td><td>${s.hits}/${s.exams_checked}次</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">需至少两场同年级含稳定身份的考试才能识别连续弱科。</p>'}</div><div><h3 style="margin:0 0 10px">临界突围表扬名单</h3>${rise.length ? `<div class="table-wrap"><table><thead><tr><th>姓名</th><th>突破</th><th class="number">上次→本次</th><th class="number">进步</th></tr></thead><tbody>${rise.map(s => `<tr><td>${e(s.name)}</td><td><span class="badge success">${e(s.target)}</span></td><td class="number">${n(s.prev_rank, 0)}→${n(s.curr_rank, 0)}</td><td class="number delta-positive">${s.rank_gain != null ? `+${s.rank_gain}名` : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">暂无较上次跨线突围记录。</p>'}</div></div>`;
    }
    return `<div class="tab-strip" style="margin-top:0;margin-bottom:14px">${tabs.map(([id, label]) => `<button data-action="brief-list-tab" data-tab="${id}" class="${activeTab === id ? 'active' : ''}">${e(label)}</button>`).join('')}</div>${bodyHTML}`;
  }

  /* ---- Template 1: 历次单科纵向对比（领导版 50-800 / 教师版 200-800） ---- */
  function template1HTML(brief, mode = 'leader') {
    const cols = mode === 'teacher' ? brief.template_columns.teacher_top : brief.template_columns.leader_top;
    const subjects = ['总分', ...(brief.meta.all_subjects || [])];
    const blocks = subjects
      .map(sub => {
        const rows = brief.timeline
          .map(item => {
            const isTotal = sub === '总分';
            const teacher = isTotal ? item.homeroom || '' : item.subjects[sub]?.teacher || '';
            const hasData = isTotal ? item.participants > 0 : Boolean(item.subjects[sub]);
            const nums = cols.map(k => {
              if (!hasData) return '';
              const v = isTotal ? item.top_total[String(k)] : item.subjects[sub]?.top?.[String(k)];
              return v === undefined || v === null ? '' : v;
            });
            return `<tr${item.is_current ? ' class="tpl-current-row"' : ''}><td class="center">${item.seq}</td><td>${e(item.name)}</td><td class="center">${e(brief.meta.class)}</td><td class="center">${e(teacher)}</td>${nums.map(v => `<td class="number">${v === '' ? '' : n(v, 0)}</td>`).join('')}</tr>`;
          })
          .join('');
        return `<div class="tpl-subject-block"><table class="tpl-table tpl1-block"><thead><tr class="tpl-group-row"><th colspan="${4 + cols.length}">${e(sub)}</th></tr><tr><th class="center" style="width:36px">序号</th><th style="width:128px">考试名称</th><th class="center" style="width:44px">班级</th><th class="center" style="width:72px">${sub === '总分' ? '班主任' : '任课教师'}</th>${cols.map(k => `<th class="number">${k}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
      })
      .join('');
    const versionText = mode === 'teacher' ? '教师版 · 前200—800名' : '领导版 · 前50—800名';
    return `<div class="tpl-sheet tpl1-sheet">
      <div class="tpl-header-bar">
        <div>
          <div class="print-brand-tag"><span></span>融侨学迹 · 历次纵向数据对比</div>
          <span class="tpl-main-title">${e(brief.meta.grade)}历次单科数据对比（${e(brief.meta.class)}班）</span>
        </div>
        <div class="tpl-meta-right"><strong>${versionText}</strong><small>班主任：${e(brief.meta.homeroom || '未录入')} ｜ 当前：${e(brief.meta.exam_name)}（${e(brief.meta.exam_date)}）</small></div>
      </div>
      ${blocks}
      <div class="tpl-foot"><span>统计口径：名次累计人数（同分并列全纳入） · 高亮行为本次最新考试</span><span>${e(Z.versionLabel(brief.meta))} · 融侨学迹</span></div>
    </div>`;
  }

  /* ---- Template 2: 历次有效分达标/集中 + 本次单科统计 + 本班薄弱学科 ---- */
  function template2HTML(brief, ratioMode = 'main') {
    const subjects = brief.meta.all_subjects || [];
    const ratioLabel =
      ratioMode === 'high'
        ? `${Math.round(brief.meta.high_ratio * 100)}%`
        : ratioMode === 'mid30'
          ? '30%'
          : `${Math.round(brief.meta.main_ratio * 100)}%`;
    const countKey = ratioMode === 'high' ? 'high_count' : ratioMode === 'mid30' ? 'mid30_count' : 'main_count';
    const achKey =
      ratioMode === 'high' ? 'high_achievers' : ratioMode === 'mid30' ? 'mid30_achievers' : 'main_achievers';
    const concKey =
      ratioMode === 'high' ? 'high_concentrated' : ratioMode === 'mid30' ? 'mid30_concentrated' : 'main_concentrated';

    const topRows = brief.timeline
      .map(item => {
        const subCells = subjects
          .map(sub => {
            const s = item.subjects[sub];
            if (!s) return '<td class="grp-start"></td><td></td><td></td>';
            return `<td class="center grp-start">${e(s.teacher || '')}</td><td class="number">${n(s[achKey], 0)}</td><td class="number">${n(s[concKey], 0)}</td>`;
          })
          .join('');
        return `<tr${item.is_current ? ' class="tpl-current-row"' : ''}><td class="center">${item.seq}</td><td>${e(item.name)}</td><td class="center">${e(brief.meta.class)}</td><td class="center">${e(item.homeroom || '')}</td><td class="number">${n(item.participants, 0)}</td><td class="number"><strong>${n(item[countKey], 0)}</strong></td>${subCells}</tr>`;
      })
      .join('');

    const matrix = brief.current_subject_matrix || { subjects: [], rows: [] };
    const matrixHTML = `<table class="tpl-table"><thead><tr class="tpl-group-row"><th colspan="${1 + matrix.subjects.length}">${e(brief.meta.exam_name)}单科统计（${e(brief.meta.class)}班）</th></tr><tr><th>统计项目</th>${matrix.subjects.map(s => `<th class="number">${e(s)}</th>`).join('')}</tr></thead><tbody>${matrix.rows
      .map(
        r =>
          `<tr><td>${e(r[0])}</td>${r
            .slice(1)
            .map(v => `<td class="number">${r[0] === '平均分' ? n(v, 1) : n(v, 0)}</td>`)
            .join('')}</tr>`
      )
      .join('')}</tbody></table>`;

    const weakRows = brief.current_weak_summary || [];
    const weakHTML = `<table class="tpl-table"><thead><tr class="tpl-group-row"><th colspan="${2 + matrix.subjects.length}">${e(brief.meta.class)}班 ${e(brief.meta.exam_name)}薄弱学科统计</th></tr><tr><th class="center">班级</th>${matrix.subjects.map(s => `<th class="number">${e(s)}</th>`).join('')}<th class="number">名次范围</th></tr></thead><tbody>${weakRows.map(w => `<tr><td class="center">${e(brief.meta.class)}</td>${matrix.subjects.map(s => `<td class="number">${n(w.counts[s] ?? 0, 0)}</td>`).join('')}<td class="number"><strong>前${w.cutoff}名</strong></td></tr>`).join('')}</tbody></table>`;

    return `<div class="tpl-sheet tpl2-sheet">
      <div class="tpl-header-bar">
        <div>
          <div class="print-brand-tag"><span></span>融侨学迹 · 有效分与薄弱学科分析</div>
          <span class="tpl-main-title">${e(brief.meta.grade)} · ${e(brief.meta.class)}班 有效分达标集中与单科薄弱汇总</span>
        </div>
        <div class="tpl-meta-right"><strong>达标线口径：前${e(ratioLabel)}</strong><small>班主任：${e(brief.meta.homeroom || '未录入')} ｜ 当前：${e(brief.meta.exam_name)}（${e(brief.meta.exam_date)}）</small></div>
      </div>
      <div class="table-wrap"><table class="tpl-table tpl2-top"><thead><tr class="tpl-group-row"><th colspan="${6 + subjects.length * 3}">历次测试有效分达标数、集中数（达标率前${e(ratioLabel)}）</th></tr><tr><th rowspan="2" class="center">序号</th><th rowspan="2">考试名称</th><th rowspan="2" class="center">班级</th><th rowspan="2" class="center">班主任</th><th rowspan="2" class="number">参考<br>人数</th><th rowspan="2" class="number">优生<br>人数</th>${subjects.map(s => `<th colspan="3" class="center grp-start">${e(s)}</th>`).join('')}</tr><tr>${subjects.map(() => '<th class="center grp-start">教师</th><th class="number">达标</th><th class="number">集中</th>').join('')}</tr></thead><tbody>${topRows}</tbody></table></div>
      <div class="tpl2-bottom"><div>${matrixHTML}</div><div>${weakHTML}</div></div>
      <div class="tpl-foot"><span>集中数 = 总分与该科同时达到前${e(ratioLabel)}有效线的人数；薄弱学科按第${n(brief.meta.weak_rank_index || 1, 0)}薄弱统计</span><span>${e(Z.versionLabel(brief.meta))} · 融侨学迹</span></div>
    </div>`;
  }

  /* ---- Print Card: 领导一页纸班情谈话卡（A4 横向一页排版） ---- */
  function leaderCardPrintHTML(brief) {
    const h = brief.headline,
      m = brief.meta;
    const hL = h.high.label,
      mL = h.main.label;
    const toneClass = t =>
      t === 'good' ? 'p-tag-good' : t === 'alert' ? 'p-tag-alert' : t === 'warn' ? 'p-tag-warn' : 'p-tag-flat';
    const signSpan = (v, d = 0) => {
      if (v === null || v === undefined) return '—';
      const cls = v > 0 ? 'p-pos' : v < 0 ? 'p-neg' : 'p-muted';
      return `<span class="${cls}">${signed(v, d)}</span>`;
    };
    const subRows = brief.subject_diagnosis
      .map(s => {
        const otherText = (s.same_teacher_other_classes || [])
          .map(o => `${o.class}班 ${pctText(o.main_rate)}`)
          .join(' · ');
        return `<tr>
        <td><strong>${e(s.subject)}</strong></td>
        <td class="center">${e(s.teacher || '—')}${s.teacher_changed ? '<span class="p-tag p-tag-warn">换师</span>' : ''}</td>
        <td class="number">${n(s.mean)} <small>(${signSpan(s.mean_diff, 1)})</small></td>
        <td class="number">${n(s.high.achievers, 0)} / ${n(s.high.concentrated, 0)} <small>(${signSpan(s.high.gap, 0)})</small></td>
        <td class="number">${n(s.main.achievers, 0)} / ${n(s.main.concentrated, 0)} <small>(${signSpan(s.main.gap, 0)})</small></td>
        <td class="center"><span class="p-tag ${toneClass(s.mismatch_tone)}">${e(s.mismatch_label)}</span></td>
        <td>${e(otherText || '—')}</td>
      </tr>`;
      })
      .join('');
    const flow = brief.flow;
    const curEe = brief.vs_prev?.current_elite_cohort;
    const eeNote = curEe?.main?.prev_count
      ? ` ｜ <b>原${mL}优生走势：</b>${curEe.main.declined_count}/${curEe.main.prev_count}人(${n(curEe.main.declined_rate, 0)}%)下降，均变 ${signed(curEe.main.avg_rank_change, 1, '名')}`
      : '';
    const flowLine = flow.available
      ? `较上次（${e(flow.prev_exam_name)}，跨次匹配 ${flow.matched_count} 人）：<b>${hL}保尖率 ${pctText(flow.high_keep_rate)}</b>（稳住 ${flow.high_keep}/${flow.high_prev} · 掉出 ${flow.high_drop_count} · 冲尖 +${flow.high_rise_count}）｜ <b>${mL}守线率 ${pctText(flow.main_keep_rate)}</b>（稳住 ${flow.main_keep}/${flow.main_prev} · 跌出 ${flow.main_drop_count} · 突围 +${flow.main_rise_count}）${eeNote}`
      : e(flow.reason);
    const borderline = (list, k) =>
      (list || [])
        .slice(0, k)
        .map(
          s =>
            `${s.name}(差${n(s.score_gap)}分:${s.missing_subjects
              .slice(0, 2)
              .map(x => x.subject)
              .join('/')})`
        )
        .join('；') || '无';
    const bHigh = borderline(brief.action_lists.borderline_high, 6);
    const bMain = borderline(brief.action_lists.borderline_main, 7);
    const drops =
      (brief.student_warnings?.available && brief.student_warnings.items?.length
        ? brief.student_warnings.items
            .slice(0, 6)
            .map(
              s =>
                `[${s.level === 'high' ? '红' : '黄'}]${s.name}(${s.prev_rank ?? '?'}→${s.curr_rank ?? '?'}名,${(s.reasons || []).slice(0, 2).join('/')}${s.drop_subjects?.length ? ',' + s.drop_subjects.map(d => `${d.subject}↓${d.drop}`).join('/') : ''})`
            )
            .join('；')
        : (brief.action_lists.drop_alerts || [])
            .slice(0, 5)
            .map(
              s =>
                `${s.name}(${s.prev_tier}→${s.curr_tier}${s.biggest_drop_subjects?.length ? ',' + s.biggest_drop_subjects.map(d => `${d.subject}退${d.drop}`).join('/') : ''})`
            )
            .join('；')) || '无';
    const vs = brief.vs_prev;
    const vsBanner = vs?.available
      ? `<div class="card-verdict is-${e(vs.verdict.tone)}"><strong>${e(vs.verdict.label)}</strong><span>${e(vs.verdict.summary_text)}</span></div>`
      : '';
    const tRows = brief.total_tiers?.rows || [];
    const tierStrip = tRows.length
      ? `<div class="card-tiers">${tRows
          .map(t => {
            const isLast = t.cum_pct >= 99.9;
            const dVal = isLast ? t.delta_count : t.delta_cum_count;
            const dCls = dVal == null || dVal === 0 ? 'p-muted' : (t.is_tail ? dVal < 0 : dVal > 0) ? 'p-pos' : 'p-neg';
            return `<div><small>${e(t.level)} · ${isLast ? '后10%本档' : `累计前${n(t.cum_pct, 0)}%`}</small><b>${n(isLast ? t.count : t.cum_count, 0)}人 <em>${pctText(isLast ? t.rate : t.cum_rate)}</em></b><span>${t.cutoff != null && !isLast ? `线${n(t.cutoff, 1)} · ` : ''}${dVal != null ? `<i class="${dCls}">较上次${signed(dVal, 0)}</i>` : `本档${n(t.count, 0)}人`}</span></div>`;
          })
          .join('')}</div>`
      : '';
    const pWeak =
      (brief.action_lists.persistent_weak || [])
        .slice(0, 5)
        .map(s => `${s.name}(${s.subject} ${s.hits}/${s.exams_checked}次)`)
        .join('；') || '无';
    const mentorItems = brief.action_lists.mentor_list || [];
    const mentorLine = m.mentor_range
      ? `<div><b>导师制（${m.mentor_range[0]}-${m.mentor_range[1]}名，${mentorItems.length}人）：</b>${e(
          mentorItems
            .slice(0, 8)
            .map(s => `${s.name}(#${s.rank}${s.weak?.[0] ? '·' + s.weak[0] : ''})`)
            .join('、') || '无'
        )}</div>`
      : '';

    return `<div class="tpl-sheet card-sheet">
      <div class="card-head">
        <div class="card-title-block">
          <div class="print-brand-tag"><span></span>融侨学迹 · 班情分析会议专用</div>
          <h1>${e(m.grade)} · ${e(m.class)}班 班情双线谈话卡</h1>
          <p class="card-meta-line"><span>${e(m.exam_name)}（${e(m.exam_date)}）</span><span>班主任：<strong>${e(m.homeroom || '未录入')}</strong></span><span>实考 ${n(h.participants, 0)}/${n(h.registered, 0)} 人</span><span>中位数 ${n(h.median)}</span><span>标准差 ${n(h.std)}</span><span>后20% ${n(h.bottom20_count, 0)} 人</span>${h.distribution_shape?.label ? `<span>形态：<strong>${e(h.distribution_shape.label)}</strong></span>` : ''}<span>${e(Z.versionLabel(m))}</span></p>
        </div>
        <div class="card-kpis">
          <div class="kpi-green"><small>${e(hL)}尖优（线 ${n(h.high.cutoff)}）</small><b>${n(h.high.count, 0)}人 <em>${pctText(h.high.rate)}</em></b><span>较上次 ${signed(h.high.delta_prev_count, 0)} · 较首考 ${signed(h.high.delta_entry_count, 0)}</span></div>
          <div class="kpi-purple"><small>${e(mL)}基本盘（线 ${n(h.main.cutoff)}）</small><b>${n(h.main.count, 0)}人 <em>${pctText(h.main.rate)}</em></b><span>较上次 ${signed(h.main.delta_prev_count, 0)} · 较首考 ${signed(h.main.delta_entry_count, 0)}</span></div>
          <div><small>尖优含金量 (${e(hL)}÷${e(mL)})</small><b>${pctText(h.elite_ratio)}</b><span>20%–40%蓄水池 ${Math.max(0, (h.main.count || 0) - (h.high.count || 0))} 人</span></div>
          <div><small>总分均分</small><b>${n(h.mean)} <em>${signed(h.mean_diff, 1)}</em></b><span>年级均分 ${n(h.grade_mean)}</span></div>
        </div>
      </div>

      ${vsBanner}
      ${tierStrip}
      <div class="card-points">
        <div class="card-points-title">班情会核心谈话要点</div>
        <ol>${h.talking_points.map(p => `<li>${e(p)}</li>`).join('')}</ol>
      </div>

      <table class="tpl-table card-sub-table">
        <thead>
          <tr class="tpl-group-row"><th colspan="7">${e(hL)} / ${e(mL)} 双线学科诊断与同师对比</th></tr>
          <tr><th style="width:54px">学科</th><th class="center" style="width:76px">任课教师</th><th class="number" style="width:94px">均分 (离均差)</th><th class="number" style="width:118px">${e(hL)} 达标/集中(差)</th><th class="number" style="width:118px">${e(mL)} 达标/集中(差)</th><th class="center" style="width:108px">双线诊断</th><th>同师另班 (${e(mL)}占比)</th></tr>
        </thead>
        <tbody>${subRows}</tbody>
      </table>

      <div class="card-flow"><strong>跨次人员流动：</strong>${flowLine}</div>

      <div class="card-bottom-grid">
        <div class="card-lists">
          <div class="card-box-title">分层盯人与包干名单</div>
          <div><b>冲${e(hL)}临界：</b>${e(bHigh)}</div>
          <div><b>保冲${e(mL)}临界：</b>${e(bMain)}</div>
          <div><b>中优层流失预警：</b>${e(drops)}</div>
          <div><b>连续顽固偏科：</b>${e(pWeak)}</div>
          ${mentorLine}
        </div>
        <div class="card-notes">
          <div class="card-box-title">班情会纪要与包干落实</div>
          <div class="note-line"><span>核心定性：</span></div>
          <div class="note-line"><span>整改抓手：</span></div>
          <div class="note-line"><span>下阶段目标：</span></div>
          <div class="sign-row"><span>参会领导：______________</span><span>班主任：______________</span><span>日期：____/____</span></div>
        </div>
      </div>
    </div>`;
  }

  function openPrintWindow(title, pagesHTML, landscape = true) {
    return Z.openPrintDocument(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${e(title)} · 融侨学迹</title><style>${Z.designTokensCSS()}
      *{box-sizing:border-box}
      body{margin:0;background:var(--nav-active);color:var(--control-dark-hover);font:11px/1.44 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .controls{position:sticky;top:0;z-index:30;background:var(--surface);padding:10px 24px;border-bottom:1px solid var(--line-strong);display:flex;align-items:center;justify-content:space-between;gap:14px;box-shadow:0 2px 10px rgb(var(--shadow-deep-rgb) / .06)}
      .controls-left{display:flex;align-items:center;gap:12px}
      .controls button{font:inherit;padding:7px 18px;border:1px solid var(--primary);border-radius:6px;background:var(--primary);color:var(--ink-inverse);cursor:pointer;font-weight:600;font-size:12.5px}
      .controls button:hover{background:var(--primary-dark)}
      .controls small{color:var(--print-placeholder-1);font-size:12px}
      .pages-wrap{padding:20px;display:grid;gap:20px;justify-items:center}
      .print-page{width:${landscape ? '277mm' : '190mm'};max-width:100%;background:var(--surface);padding:${landscape ? '9mm 10mm' : '10mm 11mm'};border-radius:4px;box-shadow:0 4px 20px rgb(var(--shadow-deep-rgb) / .10);break-before:page;page-break-before:always}
      .print-page:first-of-type{break-before:auto;page-break-before:auto}
      .print-brand-tag{display:inline-flex;align-items:center;gap:5px;font-size:9.5px;font-weight:650;color:var(--primary);letter-spacing:.3px;margin-bottom:2px}
      .print-brand-tag span{display:inline-block;width:6px;height:6px;border-radius:2px;background:var(--primary)}
      .tpl-header-bar{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;margin-bottom:9px;padding-bottom:6px;border-bottom:2px solid var(--primary-dark)}
      .tpl-main-title{display:block;font-size:16px;font-weight:700;color:var(--control-dark-hover);line-height:1.25}
      .tpl-meta-right{text-align:right;font-size:10px;color:var(--print-muted-1);line-height:1.45}
      .tpl-meta-right strong{display:block;color:var(--primary-dark);font-size:11px}
      .tpl-subject-block{break-inside:avoid;page-break-inside:avoid;margin-bottom:8px}
      .tpl-table{width:100%;border-collapse:collapse;margin-bottom:7px;font-size:10px}
      .tpl-table thead{display:table-header-group}
      .tpl-table tr{break-inside:avoid;page-break-inside:avoid}
      .tpl-table th,.tpl-table td{border:1px solid var(--print-bar-fill-1);padding:3.5px 5px;text-align:left;vertical-align:middle}
      .tpl-table th{background:var(--primary-soft);font-weight:650;color:var(--print-control-dark-3)}
      .tpl-table tr.tpl-group-row th{background:var(--tpl-group-row);color:var(--print-tier-b2-ink-1);text-align:center;font-size:11px;padding:4px}
      .tpl-table tbody tr:nth-child(even) td{background:var(--prompt-surface)}
      .tpl-table td.number,.tpl-table th.number{text-align:right;white-space:nowrap}
      .tpl-table td.center,.tpl-table th.center{text-align:center}
      .tpl-table tr.tpl-current-row td{background:var(--tpl-group-row);font-weight:700}
      .tpl-table tr.tpl-current-row td:first-child{border-left:3px solid var(--primary)}
      .tpl-table th.grp-start,.tpl-table td.grp-start{border-left:1.5px solid var(--print-tier-b2-1)}
      .card-meta-line{display:flex;flex-wrap:wrap;gap:2px 10px;margin:0;color:var(--print-muted-1);font-size:10px}
      .card-meta-line span{white-space:nowrap}
      .tpl2-top{font-size:9px}
      .tpl2-top th,.tpl2-top td{padding:2.5px 3.5px}
      .tpl2-bottom{display:grid;grid-template-columns:1.15fr 1fr;gap:12px;margin-top:8px;align-items:start;break-inside:avoid;page-break-inside:avoid}
      .tpl-foot{display:flex;justify-content:space-between;align-items:center;margin-top:6px;padding-top:5px;border-top:1px solid var(--tpl-group-row);font-size:9.5px;color:var(--print-placeholder-1)}

      /* 领导谈话卡专版 */
      .card-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-end;margin-bottom:8px;padding-bottom:7px;border-bottom:2px solid var(--primary-dark)}
      .card-title-block h1{margin:0 0 3px;font-size:17px;line-height:1.2;color:var(--control-dark-hover)}
      .card-title-block p{margin:0;color:var(--print-muted-1);font-size:10px}
      .card-kpis{display:grid;grid-template-columns:repeat(4,minmax(108px,1fr));gap:6px;flex-shrink:0}
      .card-kpis>div{border:1px solid var(--tpl-group-row);background:var(--surface-subtle);border-radius:5px;padding:4.5px 8px}
      .card-kpis>div.kpi-green{background:var(--tier-a2-bg);border-color:var(--good-border)}
      .card-kpis>div.kpi-purple{background:var(--primary-soft);border-color:var(--print-spotlight-link-3)}
      .card-kpis small{display:block;font-size:9px;color:var(--print-muted-1);font-weight:600}
      .card-kpis b{display:block;font-size:14px;color:var(--control-dark-hover);line-height:1.25;margin:1px 0}
      .card-kpis b em{font-style:normal;font-size:10px;font-weight:600;color:var(--primary-dark);margin-left:3px}
      .card-kpis span{display:block;font-size:9px;color:var(--print-placeholder-1)}
      .card-points{background:var(--surface-tint);border:1px solid var(--tpl-group-row);border-left:3.5px solid var(--primary);border-radius:5px;padding:6px 10px;margin-bottom:8px;font-size:10.5px;break-inside:avoid}
      .card-verdict{display:flex;align-items:baseline;gap:8px;padding:5px 9px;border-radius:5px;border:1px solid var(--tpl-group-row);background:var(--surface-subtle);margin-bottom:7px;font-size:10.5px;break-inside:avoid}
      .card-verdict strong{white-space:nowrap;font-weight:700}
      .card-verdict.is-good{background:var(--tier-a2-bg);border-color:var(--good-border);color:var(--good)}
      .card-verdict.is-warn{background:var(--warn-bg);border-color:var(--warn-border);color:var(--warn)}
      .card-verdict.is-alert{background:var(--danger-bg);border-color:var(--danger-border);color:var(--danger)}
      .card-verdict span{color:var(--control-dark-hover)}
      .card-tiers{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;margin-bottom:7px;break-inside:avoid}
      .card-tiers>div{border:1px solid var(--tpl-group-row);border-radius:4px;padding:3.5px 6px;background:var(--surface-subtle)}
      .card-tiers small{display:block;font-size:8.5px;color:var(--print-muted-1);font-weight:600}
      .card-tiers b{display:block;font-size:11.5px;color:var(--control-dark-hover);line-height:1.25}
      .card-tiers b em{font-style:normal;font-size:9px;font-weight:600;color:var(--primary-dark);margin-left:2px}
      .card-tiers span{display:block;font-size:8.5px;color:var(--print-placeholder-1)}
      .card-tiers i{font-style:normal}
      .card-points-title{font-weight:700;color:var(--primary-dark);margin-bottom:2px;font-size:10.5px}
      .card-points ol{margin:0;padding-left:16px}
      .card-points li{margin:1.5px 0;line-height:1.45}
      .card-sub-table{margin-bottom:7px}
      .p-pos{color:var(--good);font-weight:650}
      .p-neg{color:var(--danger);font-weight:650}
      .p-muted{color:var(--print-placeholder-1)}
      .p-tag{display:inline-block;padding:1px 6px;border-radius:3px;font-size:9.5px;font-weight:600;white-space:nowrap}
      .p-tag-good{background:var(--tier-a2-bg);color:var(--good)}
      .p-tag-warn{background:var(--warn-bg);color:var(--warn)}
      .p-tag-alert{background:var(--danger-bg);color:var(--danger)}
      .p-tag-flat{background:var(--seg-track);color:var(--print-muted-1)}
      .card-flow{padding:5px 9px;background:var(--tier-a2-bg);border:1px solid var(--good-border);border-radius:5px;margin-bottom:7px;font-size:10px;color:var(--control-dark-hover);break-inside:avoid}
      .card-bottom-grid{display:grid;grid-template-columns:1.28fr 1fr;gap:9px;align-items:stretch;break-inside:avoid;page-break-inside:avoid}
      .card-lists,.card-notes{border:1px solid var(--tpl-group-row);border-radius:5px;padding:6px 9px;font-size:10px}
      .card-lists{display:grid;gap:3px;align-content:start}
      .card-box-title{font-weight:700;color:var(--primary-dark);font-size:10.5px;padding-bottom:3px;margin-bottom:3px;border-bottom:1px solid var(--kpi-divider)}
      .card-notes{display:flex;flex-direction:column;background:var(--prompt-surface)}
      .note-line{flex:1;min-height:22px;border-bottom:1px dashed var(--diverge-axis);padding:3px 0;color:var(--print-muted-1);font-weight:600}
      .sign-row{display:flex;justify-content:space-between;gap:8px;padding-top:6px;margin-top:auto;font-size:9.5px;color:var(--print-muted-1)}

      @page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:${landscape ? '8mm 9mm' : '10mm 11mm'}}
      .p-tag-alert{border:1px solid var(--print-heat-low-ink-1);font-weight:700}
      .p-tag-warn{border:1px dashed var(--print-warn-1);font-weight:650}
      body.bw-preview .pages-wrap{filter:grayscale(100%) contrast(1.08)}
      .bw-toggle{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--print-ink-secondary-1);cursor:pointer;user-select:none}
      @media print{
        body{background:var(--surface)}
        .controls{display:none!important}
        .pages-wrap{padding:0;display:block;filter:none!important}
        .print-page{width:auto;padding:0;margin:0;border-radius:0;box-shadow:none}
      }
    </style></head><body>
      <div class="controls">
        <div class="controls-left"><button onclick="window.print()">打印 / 存为 PDF</button><label class="bw-toggle"><input type="checkbox" onchange="document.body.classList.toggle('bw-preview',this.checked)">黑白打印预览</label><small>${e(title)} · 共 ${pagesHTML.length} 份（A4 ${landscape ? '横向' : '纵向'}）</small></div>
        <small>融侨学迹 · 纸面打印预览</small>
      </div>
      <div class="pages-wrap">${pagesHTML.map(p => `<section class="print-page">${p}</section>`).join('')}</div>
    </body></html>`);
  }

  function printBriefs(briefs, kind, ratioMode = 'main') {
    const list = Array.isArray(briefs) ? briefs : [briefs];
    if (!list.length) return;
    const first = list[0];
    const scope = list.length === 1 ? `${first.meta.class}班` : `全年级${list.length}个班`;
    if (kind === 'card') {
      return openPrintWindow(`${first.meta.grade} ${scope} 领导班情谈话卡`, list.map(leaderCardPrintHTML), true);
    }
    if (kind === 'tpl1-leader') {
      return openPrintWindow(
        `${first.meta.grade} ${scope} 历次纵向对比（领导版）`,
        list.map(b => template1HTML(b, 'leader')),
        false
      );
    }
    if (kind === 'tpl1-teacher') {
      return openPrintWindow(
        `${first.meta.grade} ${scope} 历次纵向对比（教师版）`,
        list.map(b => template1HTML(b, 'teacher')),
        false
      );
    }
    return openPrintWindow(
      `${first.meta.grade} ${scope} 有效分与单科薄弱汇总`,
      list.map(b => template2HTML(b, ratioMode)),
      true
    );
  }

  function buildClassQueueHTML(brief, state) {
    const m = brief.meta,
      h = brief.headline;
    const ana = state.analysis;
    const cutoffMain = h.main?.cutoff;
    const gradeMean = h.grade_mean;
    const targetPct = Math.round((m.main_ratio || 0.4) * 100);
    const qDeltas = brief.vs_prev?.available ? brief.vs_prev.queue_deltas || {} : {};
    const hasDeltas = Object.keys(qDeltas).length > 0;
    const studentsByClass = new Map();
    if (ana?.students) {
      ana.students.forEach(s => {
        if (s.rank == null) return;
        const arr = studentsByClass.get(s.class) || [];
        arr.push(s);
        studentsByClass.set(s.class, arr);
      });
    }
    const statMap = new Map((ana?.class_stats || []).map(c => [c.class, c]));
    const items = (m.classes || [])
      .map(cls => {
        const stus = studentsByClass.get(cls) || [];
        const cs = statMap.get(cls);
        const count = stus.length || cs?.participants || 0;
        let rate = null;
        if (cls === m.class && h.main?.rate != null) {
          rate = Number(h.main.rate);
        } else if (count && cutoffMain != null) {
          const hit = stus.filter(s => s.total != null && s.total >= cutoffMain).length;
          rate = Number(((100 * hit) / count).toFixed(1));
        }
        const mean = cs?.mean ?? (cls === m.class ? h.mean : null);
        const qd = qDeltas[cls];
        const dRate = qd?.delta_main_rate;
        const isAlert =
          qd?.elite_alert === 'high' ||
          qd?.trend === 'down' ||
          (rate != null && rate < targetPct - 8) ||
          (mean != null && gradeMean != null && mean < gradeMean - 15);
        const isLead = qd?.elite_alert !== 'high' && (qd?.trend === 'up' || (rate != null && rate >= targetPct + 12));
        const active = cls === m.class;
        const barPct = rate != null ? Math.max(4, Math.min(100, rate)) : 0;
        const dotCls = isAlert ? 'is-warn' : isLead ? 'is-lead' : '';
        const dotTitle =
          qd?.elite_alert === 'high'
            ? `优生普遍下滑 · ${qd.elite_summary || ''}`
            : qd?.elite_alert === 'warn'
              ? `优生偏弱关注 · ${qd.elite_summary || ''}`
              : qd?.trend === 'down'
                ? '较上次下滑需关注'
                : qd?.trend === 'up'
                  ? '较上次明显进步'
                  : isAlert
                    ? '达标偏低需关注'
                    : isLead
                      ? '达标领先'
                      : '达标常规';
        const deltaHtml =
          dRate != null
            ? `<span class="bq-delta ${dRate > 0 ? 'delta-positive' : dRate < 0 ? 'delta-negative' : 'muted'}">${signed(dRate, 1)}%</span>`
            : '';
        const eliteFlag =
          qd?.elite_alert === 'high'
            ? '<span class="bq-elite-flag is-high">优生↓</span>'
            : qd?.elite_alert === 'warn'
              ? '<span class="bq-elite-flag is-warn">优生弱</span>'
              : '';
        return `<button type="button" class="bq-item${active ? ' is-active' : ''}" data-action="brief-select-class" data-class="${e(cls)}" aria-current="${active ? 'true' : 'false'}" title="${e(cls)}班 · ${e(dotTitle)}">
        <div class="bq-row"><strong>${e(cls)}班${eliteFlag}</strong><span class="bq-meta"><span class="bq-rate">${rate != null ? `${fix(rate, 1)}%` : '—'}</span>${deltaHtml}<i class="bq-dot ${dotCls}" aria-hidden="true"></i></span></div>
        <div class="bq-bar"><span style="width:${barPct}%"></span></div>
      </button>`;
      })
      .join('');
    return `<aside class="brief-queue" aria-label="班级队列">
      <div class="bq-head"><span>班级队列</span><small>${m.classes.length} 班 · ${hasDeltas ? `前${targetPct}%及较上次` : `前${targetPct}%占比`}</small></div>
      <div class="bq-list">${items}</div>
    </aside>`;
  }

  function deltaToneClass(val, invert = false) {
    if (val == null || val === 0) return 'muted';
    const good = invert ? val < 0 : val > 0;
    return good ? 'delta-positive' : 'delta-negative';
  }

  function buildEliteAlertBannerHTML(brief) {
    const ee = brief.vs_prev?.elite_erosion;
    const alerts = ee?.available ? ee.alert_classes || [] : [];
    if (!alerts.length) return '';
    const currCls = brief.meta.class;
    const chips = alerts
      .map(c => {
        const ms = c.main || {};
        const hs = c.high || {};
        const pick = ms.prev_count >= 3 ? [ee.main_label, ms] : [ee.high_label, hs];
        const [lbl, st] = pick;
        const avg = st.avg_rank_change;
        const avgStr = avg != null && avg < 0 ? `均退${n(Math.abs(avg), 1)}名` : `掉线${n(st.drop_out_count, 0)}人`;
        const isCurr = c.class === currCls;
        return `<button type="button" class="elite-cls-chip is-${e(c.alert_level)}${isCurr ? ' is-current' : ''}" data-action="brief-select-class" data-class="${e(c.class)}" title="${e(c.summary_text)}"><strong>${e(c.class)}班</strong><span>上次${e(lbl)} ${n(st.declined_rate, 0)}%降 · ${avgStr}</span></button>`;
      })
      .join('');
    return `<div class="elite-alert-bar" role="region" aria-label="全年级优生普遍下滑预警班">
      <div class="elite-alert-head">
        <strong>全年级优生普遍下滑预警（对比「${e(ee.compare_name)}」· 上次${e(ee.high_label)}/${e(ee.main_label)}）</strong>
        <div class="panel-heading-actions">
          <small>点击班号直达该班诊断</small>
          ${btn('打印下滑与优生专报（每班1页）', 'print-decline-report', '', 'secondary small')}
        </div>
      </div>
      <div class="elite-alert-chips">${chips}</div>
    </div>`;
  }

  function buildVsPrevHTML(brief) {
    const vs = brief.vs_prev;
    if (!vs) return '';
    if (!vs.available) {
      return `<div class="vs-prev-empty">${e(vs.reason || '当前仅 1 场考试，导入更多同年级考试后将自动对比较上次变化。')}</div>`;
    }
    const v = vs.verdict;
    const opts = brief.student_comparison?.compare_options || [];
    const baseExam = vs.compare_exam;
    const w = brief.student_warnings || {};
    const icon =
      v.code === 'strong_up'
        ? '▲'
        : v.code === 'up'
          ? '↗'
          : v.code === 'strong_down'
            ? '▼'
            : v.code === 'down'
              ? '↘'
              : v.code === 'mixed'
                ? '⇅'
                : '●';
    const rankText =
      vs.mean.class_rank_curr && vs.mean.class_rank_prev
        ? `班均第${vs.mean.class_rank_prev}→第${vs.mean.class_rank_curr}名`
        : vs.mean.class_rank_curr
          ? `班均第${vs.mean.class_rank_curr}/${vs.mean.class_rank_total}名`
          : '';
    const stuSummary = vs.students.matched_count
      ? `进步 ${vs.students.improved_count} · 退步 ${vs.students.declined_count}`
      : '无个人匹配';
    const stuSub = w.available
      ? `重点预警 ${w.high_count || 0} 人 · 关注 ${w.warn_count || 0} 人`
      : '导入实名/学号后自动统计';
    const subChips = (list, cls) =>
      list
        .map(
          s =>
            `<span class="vs-sub-chip ${cls}">${e(s.subject)} ${signed(s.delta_mean_diff, 1, '分')}${s.delta_main_count ? ` / ${signed(s.delta_main_count, 0, '人')}` : ''}</span>`
        )
        .join('');
    const hasSubMovers = (vs.rising_subjects || []).length || (vs.falling_subjects || []).length;
    return `<section class="vs-prev-panel is-${e(v.tone)}" aria-label="较上次整体变化">
      <div class="vs-prev-head">
        <div class="vs-prev-verdict">
          <span class="vs-verdict-pill is-${e(v.tone)}">${icon} ${e(v.label)}</span>
          <p class="vs-verdict-summary">${e(v.summary_text)}</p>
        </div>
        <div class="vs-prev-controls">
          ${
            opts.length
              ? `<label class="vs-compare-label">对比
            <select id="brief-compare-exam-top" aria-label="总览对比基准考试">${opts
              .map(
                o =>
                  `<option value="${e(o.id)}"${baseExam && baseExam.id === o.id ? ' selected' : ''}>${e(o.name)}${o.is_prev ? '（上一次）' : ''}</option>`
              )
              .join('')}</select>
          </label>`
              : ''
          }
          ${w.available && w.total ? `<button type="button" class="btn secondary small" data-action="brief-scroll-warnings">看预警名单 (${w.total}) ↓</button>` : ''}
        </div>
      </div>
      <div class="vs-metrics-grid">
        <div class="vs-metric-cell">
          <span class="bk-label">${e(vs.high.label)}尖优变化</span>
          <strong class="vs-metric-val ${deltaToneClass(vs.high.delta_count)}">${signed(vs.high.delta_count, 0, '人')}<em>${signed(vs.high.delta_rate, 1, '%')}</em></strong>
          <span class="bk-sub">${n(vs.high.prev_count, 0)}人 (${pctText(vs.high.prev_rate)}) → ${n(vs.high.curr_count, 0)}人 (${pctText(vs.high.curr_rate)})</span>
        </div>
        <div class="vs-metric-cell">
          <span class="bk-label">${e(vs.main.label)}基本盘变化</span>
          <strong class="vs-metric-val ${deltaToneClass(vs.main.delta_count)}">${signed(vs.main.delta_count, 0, '人')}<em>${signed(vs.main.delta_rate, 1, '%')}</em></strong>
          <span class="bk-sub">${n(vs.main.prev_count, 0)}人 (${pctText(vs.main.prev_rate)}) → ${n(vs.main.curr_count, 0)}人 (${pctText(vs.main.curr_rate)})</span>
        </div>
        <div class="vs-metric-cell">
          <span class="bk-label">总分离均差变化（排难度）</span>
          <strong class="vs-metric-val ${deltaToneClass(vs.mean.delta_mean_diff)}">${signed(vs.mean.delta_mean_diff, 1, '分')}</strong>
          <span class="bk-sub">${signed(vs.mean.prev_mean_diff, 1)} → ${signed(vs.mean.curr_mean_diff, 1)}${rankText ? ` · ${e(rankText)}` : ''}</span>
        </div>
        <div class="vs-metric-cell">
          <span class="bk-label">后20%尾部人数变化</span>
          <strong class="vs-metric-val ${deltaToneClass(vs.bottom20.delta_count, true)}">${signed(vs.bottom20.delta_count, 0, '人')}<em>${signed(vs.bottom20.delta_rate, 1, '%')}</em></strong>
          <span class="bk-sub">${n(vs.bottom20.prev_count, 0)}人 → ${n(vs.bottom20.curr_count, 0)}人（减少为好）</span>
        </div>
        <div class="vs-metric-cell">
          <span class="bk-label">全班进退与预警</span>
          <strong class="vs-metric-val vs-metric-text">${e(stuSummary)}</strong>
          <span class="bk-sub">${e(stuSub)}</span>
        </div>
      </div>
      ${
        hasSubMovers
          ? `<div class="vs-subject-strip">
        ${vs.rising_subjects.length ? `<div class="vs-sub-group"><small>拉升学科</small>${subChips(vs.rising_subjects, 'is-good')}</div>` : ''}
        ${vs.falling_subjects.length ? `<div class="vs-sub-group"><small>下滑学科</small>${subChips(vs.falling_subjects, 'is-danger')}</div>` : ''}
      </div>`
          : ''
      }
    </section>`;
  }

  function tierToneClass(idx) {
    return ['tier-a1', 'tier-a2', 'tier-b1', 'tier-b2', 'tier-c1', 'tier-c2'][idx] || 'tier-c2';
  }

  function buildTotalTiersHTML(brief) {
    const tt = brief.total_tiers;
    const rows = tt?.rows || [];
    if (!rows.length) return '';
    const hasPrev = Boolean(tt.has_prev);
    const baseName = tt.compare_exam?.name || '上一次';
    const tr = tt.transitions || {};
    const ratioLabel = rows.map(r => `${r.level} ${n(r.cum_pct, 0)}%`).join(' · ');

    const stackedRow = (label, rateKey) =>
      `<div class="tiers-bar-row"><span class="tiers-bar-label">${e(label)}</span><div class="lvl-stacked-bar">${rows
        .map((r, i) => {
          const w = Math.max(0, Number(r[rateKey] || 0));
          if (!w) return '';
          return `<span class="lvl-seg ${tierToneClass(i)}" style="width:${w}%" title="${e(r.level)}（前${n(r.cum_pct, 0)}%）：${n(r[rateKey === 'prev_rate' ? 'prev_count' : 'count'], 0)}人 (${pctText(r[rateKey])})">${w >= 8 ? `${e(r.level)} ${n(w, 0)}%` : ''}</span>`;
        })
        .join('')}</div></div>`;

    const trHTML = rows
      .map((r, i) => {
        const isLast = r.cum_pct >= 99.9;
        const benchText = isLast ? `后${n(r.expected_rate, 0)}%` : `前${n(r.cum_pct, 0)}%`;
        const cumTargetText = isLast ? '全员 (100%)' : `累计前${n(r.cum_pct, 0)}%`;
        const cutoffText = isLast || r.cutoff == null ? '—' : `${n(r.cutoff, 1)}分`;
        const rateDiffCls = deltaToneClass(r.rate_diff, r.is_tail);
        const deltaCell = hasPrev
          ? `<td class="number"><span class="${deltaToneClass(r.delta_count, r.is_tail)}">${signed(r.delta_count, 0, '人')}</span> <small class="${deltaToneClass(r.delta_rate, r.is_tail)}">(${signed(r.delta_rate, 1, '%')})</small></td>`
          : '';
        const cumDiffCls = isLast ? 'muted' : deltaToneClass(r.cum_rate_diff);
        const cumDeltaCell = hasPrev
          ? `<td class="number">${isLast ? '<span class="muted">—</span>' : `<span class="${deltaToneClass(r.delta_cum_count)}">${signed(r.delta_cum_count, 0, '人')}</span> <small class="${deltaToneClass(r.delta_cum_rate)}">(${signed(r.delta_cum_rate, 1, '%')})</small>`}</td>`
          : '';
        return `<tr>
          <td><span class="lvl-badge ${tierToneClass(i)}">${e(r.level)}</span></td>
          <td class="number">${e(benchText)} <small class="muted">(段${n(r.expected_rate, 0)}%)</small></td>
          <td class="number">${e(cutoffText)}</td>
          <td class="number"><strong>${n(r.count, 0)}</strong>人 · ${pctText(r.rate)} <small class="${rateDiffCls}">(${signed(r.rate_diff, 1, '%')})</small></td>
          ${deltaCell}
          <td class="number"><strong>${n(r.cum_count, 0)}</strong>人 · <strong>${pctText(r.cum_rate)}</strong>${!isLast ? ` <small class="${cumDiffCls}">(${signed(r.cum_rate_diff, 1, '%')})</small>` : ''}</td>
          ${cumDeltaCell}
          <td class="muted small-text">${e(cumTargetText)}</td>
        </tr>`;
      })
      .join('');

    const flowFoot = tr.available
      ? `<div class="tiers-flow-foot">
          <div class="lvl-flow-counts">
            <span class="badge success">较「${e(baseName)}」升档 ${n(tr.up_count, 0)} 人</span>
            <span class="badge">守档 ${n(tr.same_count, 0)} 人</span>
            <span class="badge ${tr.down_count >= 5 ? 'danger' : 'warning'}">降档 ${n(tr.down_count, 0)} 人</span>
          </div>
          ${
            (tr.top_flows || []).length
              ? `<div class="lvl-flow-chips">${tr.top_flows
                  .slice(0, 5)
                  .map(f => `<span class="warn-reason-chip">${e(f.flow)}：<b>${n(f.count, 0)}人</b></span>`)
                  .join('')}</div>`
              : ''
          }
        </div>`
      : '';

    return `<div class="brief-block brief-tiers-block">
      <div class="brief-block-head">
        <div>
          <h3>总分六档比例与较上次对比</h3>
          <p>按学校等级比例（${e(ratioLabel)}）统计本班总分本档与累计上线情况 · 括号内为较年级基准比例差</p>
        </div>
        ${btn('调整等级比例', 'rules', '', 'quiet small')}
      </div>
      <div class="tiers-dual-bars">
        ${stackedRow('本次', 'rate')}
        ${hasPrev ? stackedRow(`上次 · ${baseName.slice(0, 8)}`, 'prev_rate') : ''}
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>总分等级</th>
            <th class="number">年级比例</th>
            <th class="number">本次分数线</th>
            <th class="number">本档人数 / 占比 (较基准)</th>
            ${hasPrev ? '<th class="number">本档较上次</th>' : ''}
            <th class="number">累计上线人数 / 占比 (较基准)</th>
            ${hasPrev ? '<th class="number">累计较上次</th>' : ''}
            <th>累计口径</th>
          </tr></thead>
          <tbody>${trHTML}</tbody>
        </table>
      </div>
      ${flowFoot}
    </div>`;
  }

  function warningListTable(brief, filterLevel = 'all') {
    const w = brief?.student_warnings || {};
    const items = (w.items || []).filter(x => filterLevel === 'all' || x.level === filterLevel);
    const baseName = w.compare_exam ? `${w.compare_exam.name}（${w.compare_exam.date}）` : '上一场考试';
    return {
      title: `${brief.meta.class}班 · 学生学业预警名单`,
      columns: [
        '预警等级',
        '姓名',
        '总分档位变化',
        '上次名次',
        '本次名次',
        '退步名次',
        '预警原因',
        '骤降学科',
        '跟进建议',
      ],
      rows: items.map(s => [
        s.level_label,
        s.name,
        s.prev_level && s.curr_level ? `${s.prev_level}→${s.curr_level}` : s.curr_level || '—',
        s.prev_rank,
        s.curr_rank,
        s.rank_drop > 0 ? `↓${s.rank_drop}` : '0',
        (s.reasons || []).join('、'),
        (s.drop_subjects || []).map(d => `${d.subject}↓${d.drop}名`).join('、') || '—',
        s.action_hint || '',
      ]),
      note: `${brief.meta.grade} · ${brief.meta.exam_name} · ${brief.meta.class}班 · 对比基准：${baseName}`,
    };
  }

  function buildStudentWarningsHTML(brief, state) {
    const w = brief.student_warnings;
    if (!w) return '';
    if (!w.available) {
      return `<div class="brief-block brief-warnings-block" id="brief-warnings-panel">
        <div class="brief-block-head"><div><h3>本班学生预警名单</h3><p>${e(w.reason)}</p></div></div>
      </div>`;
    }
    const filter = state.briefWarnFilter || 'high';
    const expanded = Boolean(state.briefWarnExpand);
    const allItems = w.items || [];
    const filtered = allItems.filter(x => filter === 'all' || x.level === filter);
    const shown = expanded ? filtered : filtered.slice(0, 10);
    const baseName = w.compare_exam?.name || '上一场考试';
    const rowsHTML = shown
      .map(s => {
        const badgeCls = s.level === 'high' ? 'danger' : 'warning';
        const reasonsHTML = (s.reasons || []).map(r => `<span class="warn-reason-chip">${e(r)}</span>`).join('');
        const subHTML =
          (s.drop_subjects || [])
            .map(d => `<span class="warn-sub-drop">${e(d.subject)}↓${n(d.drop, 0)}</span>`)
            .join(' ') || '<span class="muted">—</span>';
        const rankDelta = s.rank_drop > 0 ? `↓${n(s.rank_drop, 0)}名` : '—';
        const tierList = (brief.total_tiers?.rows || []).map(x => x.level);
        const lvlCell =
          s.prev_level && s.curr_level && s.prev_level !== s.curr_level
            ? `<span class="lvl-badge ${tierToneClass(tierList.indexOf(s.prev_level))}">${e(s.prev_level)}</span> → <span class="lvl-badge ${tierToneClass(tierList.indexOf(s.curr_level))}">${e(s.curr_level)}</span>`
            : s.curr_level
              ? `<span class="lvl-badge ${tierToneClass(tierList.indexOf(s.curr_level))}">${e(s.curr_level)}</span>`
              : '<span class="muted">—</span>';
        return `<tr>
          <td><span class="badge ${badgeCls}">${e(s.level_label)}</span></td>
          <td><button type="button" class="table-action" data-action="open-student-profile" data-grade="${e(brief.meta.grade)}" data-student-id="${e(s.id)}" data-name="${e(s.name)}" data-class="${e(brief.meta.class)}">${e(s.name)}</button></td>
          <td>${lvlCell}</td>
          <td class="number">${n(s.prev_rank, 0)} → <strong>${n(s.curr_rank, 0)}</strong></td>
          <td class="number delta-negative">${rankDelta}</td>
          <td class="warn-reasons-cell">${reasonsHTML}</td>
          <td>${subHTML}</td>
          <td class="warn-hint-cell">${e(s.action_hint || '')}</td>
        </tr>`;
      })
      .join('');

    const bodyHTML = !allItems.length
      ? `<div class="vs-prev-ok">较「${e(baseName)}」，本班暂无触发预警的学生，整体走势稳健。</div>`
      : !filtered.length
        ? '<p class="muted">当前预警级别下暂无学生。</p>'
        : `<div class="table-wrap"><table>
            <thead><tr><th>级别</th><th>姓名</th><th>总分档位</th><th class="number">上次 → 本次名次</th><th class="number">名次变化</th><th>触发预警原因</th><th>骤降学科</th><th>建议跟进</th></tr></thead>
            <tbody>${rowsHTML}</tbody>
          </table></div>
          ${filtered.length > 10 ? `<div class="warn-expand-row"><button type="button" class="text-button" data-action="brief-warn-toggle">${expanded ? '收起至前 10 名 ↑' : `展开全部 ${filtered.length} 名预警学生 ↓`}</button></div>` : ''}`;

    return `<div class="brief-block brief-warnings-block" id="brief-warnings-panel">
      <div class="brief-block-head">
        <div>
          <h3>本班学生预警名单 ${w.high_count ? `<span class="badge danger">重点 ${w.high_count}</span>` : ''} ${w.warn_count ? `<span class="badge warning">关注 ${w.warn_count}</span>` : ''}</h3>
          <p>对比「${e(baseName)}」· ${e(w.basis || '')} 与“历次趋势”使用同一规则 · 点击姓名可直查个人成长档案</p>
        </div>
        <div class="panel-heading-actions">
          ${
            allItems.length
              ? `<div class="seg-pills" role="group" aria-label="预警级别筛选">
            <button type="button" class="${filter === 'all' ? 'active' : ''}" data-action="brief-warn-filter" data-level="all">全部 (${w.total})</button>
            <button type="button" class="${filter === 'high' ? 'active' : ''}" data-action="brief-warn-filter" data-level="high">重点 (${w.high_count})</button>
            <button type="button" class="${filter === 'warn' ? 'active' : ''}" data-action="brief-warn-filter" data-level="warn">关注 (${w.warn_count})</button>
          </div>
          ${btn('复制预警', 'copy-brief-warnings', '', 'secondary small')}
          ${btn('导出 CSV', 'download-brief-warnings-csv', '', 'secondary small')}
          ${btn('打印本班预警页', 'print-decline-current', '', 'secondary small')}`
              : ''
          }
          ${btn('全班对比 →', 'brief-section', 'data-section="students"', 'quiet small')}
        </div>
      </div>
      ${bodyHTML}
    </div>`;
  }

  function buildSubjectTableHTML(brief, h) {
    const m = brief.meta;
    const hasPrev = Boolean(brief.vs_prev?.available);
    const sigDotClass = t =>
      t === 'good' ? 'is-good' : t === 'alert' ? 'is-danger' : t === 'warn' ? 'is-warn' : 'is-flat';
    const subjectRows = brief.subject_diagnosis
      .map(s => {
        const others = (s.same_teacher_other_classes || [])
          .map(o => `<span class="brief-other-inline">${e(o.class)}班 均${n(o.mean)} / ${pctText(o.main_rate)}</span>`)
          .join(' · ');
        const prevCell = hasPrev
          ? `<td class="number">${
              s.delta_prev_mean_diff != null
                ? `<span class="${deltaToneClass(s.delta_prev_mean_diff)}">${signed(s.delta_prev_mean_diff, 1)}分</span> <small class="${deltaToneClass(s.delta_prev_main_count)}">(${signed(s.delta_prev_main_count, 0)}人)</small>`
                : '<span class="muted">—</span>'
            }</td>`
          : '';
        return `<tr>
        <td><strong>${e(s.subject)}</strong></td>
        <td>${e(s.teacher || '—')}${s.teacher_changed ? `<span class="quiet-flag is-warn" title="上次：${e(s.prev_teacher)}">换师</span>` : ''}</td>
        <td class="number">${n(s.mean)} <small class="${s.mean_diff > 0 ? 'delta-positive' : s.mean_diff < 0 ? 'delta-negative' : 'muted'}">(${signed(s.mean_diff, 1)})</small></td>
        ${prevCell}
        <td class="number">${n(s.high.achievers, 0)} / ${n(s.high.concentrated, 0)} <small class="${s.high.gap > 0 ? 'delta-positive' : s.high.gap < 0 ? 'delta-negative' : 'muted'}">(${signed(s.high.gap, 0)})</small></td>
        <td class="number">${n(s.main.achievers, 0)} / ${n(s.main.concentrated, 0)} <small class="${s.main.gap > 0 ? 'delta-positive' : s.main.gap < 0 ? 'delta-negative' : 'muted'}">(${signed(s.main.gap, 0)})</small></td>
        <td><span class="sig-label"><i class="sig-dot ${sigDotClass(s.mismatch_tone)}"></i>${e(s.mismatch_label)}</span></td>
        <td class="brief-other-cell">${others || '<span class="muted">—</span>'}</td>
      </tr>`;
      })
      .join('');
    return `<div class="brief-block">
        <div class="brief-block-head">
          <div><h3>分学科双线数据与同师对比</h3><p>达标/集中括号内为贡献差（单科达标 − 总分达标）${hasPrev ? '；较上次列为离均差变化（排难度）与基本盘达标人数增减' : ''}，同师另班便于横向研判</p></div>
          ${!m.homeroom && !brief.subject_diagnosis.some(s => s.teacher) ? btn('导入任课教师表', 'open-teachers', '', 'secondary small') : ''}
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>学科</th><th>任课教师</th><th class="number">均分（离均差）</th>${hasPrev ? `<th class="number">较上次(离均/达标)</th>` : ''}<th class="number" title="贡献差 = 该科达标人数 − 总分达标人数">${e(h.high.label)} 达标/集中(差)</th><th class="number" title="贡献差 = 该科达标人数 − 总分达标人数">${e(h.main.label)} 达标/集中(差)</th><th>双线诊断</th><th>同师另班对照</th></tr></thead>
            <tbody>${subjectRows}</tbody>
          </table>
        </div>
      </div>`;
  }

  function buildSubjectDivergingHTML(brief, state) {
    const mode = state.briefDivergeMode === 'high' ? 'high' : 'main';
    const items = brief.subject_diagnosis || [];
    if (!items.length) return '';
    const values = items.map(s => Number(mode === 'high' ? (s.high?.gap ?? 0) : (s.main?.gap ?? 0)));
    const maxAbs = Math.max(4, ...values.map(v => Math.abs(v)));
    const rows = items
      .map((s, idx) => {
        const val = values[idx];
        const pct = Math.min(100, Math.round((Math.abs(val) / maxAbs) * 100));
        const pos = val > 0,
          neg = val < 0;
        const severeNeg = neg && (s.mismatch_tone === 'alert' || Math.abs(val) >= maxAbs * 0.65);
        const valText = val === 0 ? '持平' : `${val > 0 ? '+' : ''}${val} 人`;
        return `<div class="div-row">
        <span class="div-sub">${e(s.subject)}</span>
        <span class="div-side-val is-left${neg ? (severeNeg ? ' is-severe' : ' is-neg') : ''}">${neg ? e(valText) : ''}</span>
        <div class="div-neg-track">${neg ? `<span class="div-bar ${severeNeg ? 'is-severe' : 'is-neg'}" style="width:${pct}%"></span>` : ''}</div>
        <div class="div-axis"></div>
        <div class="div-pos-track">${pos ? `<span class="div-bar is-pos" style="width:${pct}%"></span>` : ''}</div>
        <span class="div-side-val is-right${pos ? ' is-pos' : ' is-zero'}">${pos ? e(valText) : val === 0 ? '持平' : ''}</span>
      </div>`;
      })
      .join('');
    return `<div class="brief-block">
      <div class="brief-block-head">
        <div><h3>学科贡献度（与总分达标偏离）</h3><p>向右为托举总分，向左为拖累总分（严重短板高亮警示）· 按单科达标数 − 总分达标数计算</p></div>
        <div class="seg-pills" role="group" aria-label="贡献度口径切换">
          <button type="button" class="${mode === 'main' ? 'active' : ''}" data-action="brief-diverge-mode" data-mode="main">${e(brief.headline.main.label)}基本盘</button>
          <button type="button" class="${mode === 'high' ? 'active' : ''}" data-action="brief-diverge-mode" data-mode="high">${e(brief.headline.high.label)}尖优线</button>
        </div>
      </div>
      <div class="div-chart">${rows}</div>
      <div class="div-scale"><span>−${maxAbs} 人</span><span>0 基准线</span><span>+${maxAbs} 人</span></div>
    </div>`;
  }

  function renderBriefView(brief, state) {
    const m = brief.meta,
      h = brief.headline;
    const hPct = Math.round(m.high_ratio * 100),
      mPct = Math.round(m.main_ratio * 100);

    const flow = brief.flow;
    const curEe = brief.vs_prev?.current_elite_cohort;
    const cohortLine = st => {
      if (!st || !st.prev_count) return '';
      const avg = st.avg_rank_change;
      const avgStr =
        avg == null ? '' : avg > 0 ? `均进 +${n(avg, 1)}名` : avg < 0 ? `均退 ${n(Math.abs(avg), 1)}名` : '均持平';
      return `<small class="${avg != null && avg < 0 ? 'delta-negative' : 'muted'}">原优生 ${st.declined_count}/${st.prev_count}人(${n(st.declined_rate, 0)}%)下降${avgStr ? ` · ${avgStr}` : ''}</small>`;
    };
    const flowHTML = flow.available
      ? `<div class="brief-flow-strip">
      <div class="flow-metric"><span>${e(h.high.label)}保尖率</span><strong>${pctText(flow.high_keep_rate)}</strong><small>稳住 ${flow.high_keep}/${flow.high_prev} · 掉出 ${flow.high_drop_count} · 冲尖 +${flow.high_rise_count}</small>${cohortLine(curEe?.high)}</div>
      <div class="flow-metric"><span>${e(h.main.label)}守线率</span><strong>${pctText(flow.main_keep_rate)}</strong><small>稳住 ${flow.main_keep}/${flow.main_prev} · 跌出 ${flow.main_drop_count} · 突围 +${flow.main_rise_count}</small>${cohortLine(curEe?.main)}</div>
    </div><p class="table-note">较上一场考试（${e(flow.prev_exam_name)}），跨次匹配 ${flow.matched_count} 名学生。</p>`
      : `<p class="muted" style="margin:6px 0 0">${e(flow.reason)}</p>`;

    const tplMode = state.briefTemplateTab || 'tpl1-leader';
    const tpl2Ratio = state.briefTpl2Ratio || 'main';
    const tplPreview =
      tplMode === 'tpl1-leader'
        ? template1HTML(brief, 'leader')
        : tplMode === 'tpl1-teacher'
          ? template1HTML(brief, 'teacher')
          : template2HTML(brief, tpl2Ratio);

    const highChoices = [...new Set([10, 15, 18, 20, 25, 30, Number((m.high_ratio * 100).toFixed(1))])].sort(
      (a, b) => a - b
    );
    const mainChoices = [...new Set([30, 35, 40, 45, 50, 55, 60, Number((m.main_ratio * 100).toFixed(1))])].sort(
      (a, b) => a - b
    );
    const clsIdx = m.classes.indexOf(m.class);
    const hasPrevCls = clsIdx > 0;
    const hasNextCls = clsIdx >= 0 && clsIdx < m.classes.length - 1;
    const section = state.briefSection || 'overview';
    const compCount = (brief.student_comparison?.rows || []).length;
    const slideCount = brief.level_profile?.counts?.slide || 0;
    const warnTotal = brief.student_warnings?.available ? brief.student_warnings.total || 0 : 0;

    const overviewHTML = `
      ${Z.scopeNotice(m)}
      ${buildEliteAlertBannerHTML(brief)}

      ${buildVsPrevHTML(brief)}

      ${buildTotalTiersHTML(brief)}

      <div class="brief-kpi-strip" role="region" aria-label="核心指标">
        <div class="bk-cell">
          <span class="bk-label">${e(h.high.label)}尖优 · 线 ${n(h.high.cutoff)}分</span>
          <strong class="bk-val">${n(h.high.count, 0)}<small>人</small><em>${pctText(h.high.rate)}</em></strong>
          <span class="bk-sub">较上次 <b class="${(h.high.delta_prev_count || 0) >= 0 ? 'delta-positive' : 'delta-negative'}">${signed(h.high.delta_prev_count, 0, '人')}</b> · 较首考 ${signed(h.high.delta_entry_count, 0, '人')}</span>
        </div>
        <div class="bk-cell">
          <span class="bk-label">${e(h.main.label)}基本盘 · 线 ${n(h.main.cutoff)}分</span>
          <strong class="bk-val">${n(h.main.count, 0)}<small>人</small><em>${pctText(h.main.rate)}</em></strong>
          <span class="bk-sub">较上次 <b class="${(h.main.delta_prev_count || 0) >= 0 ? 'delta-positive' : 'delta-negative'}">${signed(h.main.delta_prev_count, 0, '人')}</b> · 较首考 ${signed(h.main.delta_entry_count, 0, '人')}</span>
        </div>
        <div class="bk-cell">
          <span class="bk-label">尖优含金量（${e(h.high.label)}÷${e(h.main.label)}）</span>
          <strong class="bk-val">${pctText(h.elite_ratio)}</strong>
          <span class="bk-sub">${hPct}%–${mPct}%蓄水池：${Math.max(0, (h.main.count || 0) - (h.high.count || 0))} 人</span>
        </div>
        <div class="bk-cell">
          <span class="bk-label">总分均分（离均差）</span>
          <strong class="bk-val">${fix(h.mean, 1)}<em class="${(h.mean_diff || 0) >= 0 ? 'delta-positive' : 'delta-negative'}">${signed(h.mean_diff, 1)}</em></strong>
          <span class="bk-sub">中位数 ${fix(h.median, 1)} · 年级 ${fix(h.grade_mean, 1)} · 标准差 ${fix(h.std, 1)} · <span class="nowrap">后20% ${n(h.bottom20_count, 0)}人</span>${h.distribution_shape?.label && h.distribution_shape.type !== 'insufficient' ? ` · <b title="${e(h.distribution_shape.focus || '')}">${e(h.distribution_shape.label)}</b>` : ''}</span>
        </div>
      </div>

      <div class="anchor-spotlight brief-anchor">
        <div class="anchor-head">
          <span class="anchor-kicker">诊断要点 · 班情会可直接开口</span>
          <div class="anchor-head-right">
            <div class="anchor-tags">${h.tags.map(t => `<span>${e(t.text)}</span>`).join('')}</div>
            <button type="button" class="anchor-prompt-btn" data-action="open-prompt-studio" title="复制脱敏后的结构化提示词，用于 AI 起草发言稿或家长会总结">复制 AI 提示词</button>
          </div>
        </div>
        <ol class="anchor-list">${h.talking_points.map(p => `<li>${e(p)}</li>`).join('')}</ol>
      </div>

      ${buildStudentWarningsHTML(brief, state)}

      ${buildSubjectDivergingHTML(brief, state)}

      ${buildSubjectTableHTML(brief, h)}

      <div class="brief-split-row">
        <div class="brief-block">
          <div class="brief-block-head"><div><h3>历次双线占比走势</h3><p>占本班比例，消除历次年级总人数变化干扰</p></div></div>
          ${dualTimelineSVG(brief.timeline, m.high_ratio, m.main_ratio)}
        </div>
        <div class="brief-block">
          <div class="brief-block-head"><div><h3>双线人员流动</h3><p>区分保尖/守线与掉线/突围，避免净人数掩盖流失</p></div></div>
          ${flowHTML}
        </div>
      </div>
    `;

    const studentsHTML = `
      <div class="brief-block" style="border-top:0;padding-top:4px">
        <div class="brief-block-head">
          <div><h3>现场点名与包干微名单</h3><p>定位最易提分的单科短板生、中优层流失预警与连续薄弱学科学生</p></div>
          <div class="panel-heading-actions">${btn('复制当前名单', 'copy-brief-list', '', 'secondary small')}${btn('下载 CSV', 'csv-brief-list', '', 'secondary small')}</div>
        </div>
        ${renderActionListsHTML(brief, state.briefListTab || 'high')}
      </div>
      ${window.LeaderPrintStudio ? window.LeaderPrintStudio.renderComparisonSectionHTML(brief, state) : ''}
    `;

    const levelsHTML = window.LeaderLevels ? window.LeaderLevels.renderLevelsSectionHTML(brief, state) : '';

    const templatesHTML = `
      <div class="brief-block" style="border-top:0;padding-top:4px">
        <div class="brief-block-head">
          <div><h3>传统打印模板在线预览</h3><p>与学校原有打印习惯一致，支持自动汇总历次考试并分版打印</p></div>
          <div class="toolbar-inline">
            ${tplMode === 'tpl2' ? `<label class="small-text">模板2有效分口径 <select id="brief-tpl2-ratio">${option('main', `前${mPct}%`, tpl2Ratio)}${option('high', `前${hPct}%`, tpl2Ratio)}${option('mid30', '前30%（兼容旧表）', tpl2Ratio)}</select></label>` : ''}
            ${btn('打印此预览模板', tplMode === 'tpl1-leader' ? 'print-tpl1-leader' : tplMode === 'tpl1-teacher' ? 'print-tpl1-teacher' : 'print-tpl2', '', 'primary small')}
          </div>
        </div>
        <div class="tab-strip" style="margin-top:0;margin-bottom:14px">
          <button data-action="brief-tpl-tab" data-tab="tpl1-leader" class="${tplMode === 'tpl1-leader' ? 'active' : ''}">模板1 · 纵向对比（领导版 50–800）</button>
          <button data-action="brief-tpl-tab" data-tab="tpl1-teacher" class="${tplMode === 'tpl1-teacher' ? 'active' : ''}">模板1 · 纵向对比（教师版 200–800）</button>
          <button data-action="brief-tpl-tab" data-tab="tpl2" class="${tplMode === 'tpl2' ? 'active' : ''}">模板2 · 历次有效分 + 单科 + 薄弱科</button>
        </div>
        <div class="tpl-preview-box">${tplPreview}</div>
      </div>
    `;

    const activeBody =
      section === 'students'
        ? studentsHTML
        : section === 'levels'
          ? levelsHTML
          : section === 'elite'
            ? window.LeaderElite.tabHTML(brief, state)
            : section === 'templates'
              ? templatesHTML
              : overviewHTML;

    return `<div class="brief-workspace">
      ${buildClassQueueHTML(brief, state)}
      <div class="brief-stage">
        <header class="brief-stage-header">
          <div class="brief-stage-title-row">
            <div class="brief-stage-id">
              <h2>${e(m.grade)} · ${e(m.class)}班</h2>
              <span class="brief-stage-meta">班主任 ${e(m.homeroom || '未录入')} · 实考 ${n(h.participants, 0)}/${n(h.registered, 0)} 人 · 已追踪 ${m.exam_count} 场</span>
            </div>
            <div class="brief-stage-controls">
              <div class="class-stepper brief-mobile-stepper" role="group" aria-label="逐班切换">
                <button type="button" data-action="brief-prev-class" title="上一班" aria-label="上一班"${hasPrevCls ? '' : ' disabled'}>‹</button>
                <select id="brief-class" aria-label="选择班情分析班级">${m.classes.map(c => option(c, `${c}班`, m.class)).join('')}</select>
                <button type="button" data-action="brief-next-class" title="下一班" aria-label="下一班"${hasNextCls ? '' : ' disabled'}>›</button>
              </div>
              <div class="brief-ratio-inline">
                <label>尖优<select id="brief-high-ratio" aria-label="尖优线比例">${highChoices.map(v => option(Number((v / 100).toFixed(4)), `前${v}%`, Number(m.high_ratio.toFixed(4)))).join('')}</select></label>
                <label>达标<select id="brief-main-ratio" aria-label="达标线比例">${mainChoices.map(v => option(Number((v / 100).toFixed(4)), `前${v}%`, Number(m.main_ratio.toFixed(4)))).join('')}</select></label>
                ${state.briefRatioOverride ? '<button type="button" class="text-button" data-action="save-brief-ratios" title="将当前试算双线写入本场口径">存为口径</button>' : ''}
              </div>
              ${btn('导出 ABC', 'open-abc-export', '', 'secondary small')}
              ${btn('分模块打印', 'open-print-studio', '', 'primary small')}
              <details class="print-menu">
                <summary class="btn quiet small">更多 ▾</summary>
                <div class="print-menu-list">
                  <button type="button" data-action="print-decline-report"><strong>打印 · 下滑与优生预警专报（每班1页）</strong><small>第1页全年级汇总 + 总体下滑/优生薄弱班逐班1页 A4</small></button>
                  <button type="button" data-action="print-brief-card"><strong>打印 · 领导谈话卡（1 页横向）</strong><small>20%/40% 双线定调 + 谈话要点 + 包干名单</small></button>
                  <button type="button" data-action="open-batch-print"><strong>批量打印全年级…</strong><small>一键生成全年级 ${m.classes.length} 个班自动分页稿</small></button>
                  <div class="print-menu-divider"></div>
                  <button type="button" data-action="open-student-cards" data-class="${e(m.class)}"><strong>学生个人诊断卡（发家长/学生）…</strong><small>零他人隐私 · 雷达图 + 百分位 + 一人一档 ZIP</small></button>
                  <button type="button" data-action="download-class-zip"><strong>一键按班拆包导出 ZIP（发班主任）</strong><small>每班独立文件夹 · 成绩明细 + ABC 表 + 打印版</small></button>
                  <button type="button" data-action="open-prompt-studio"><strong>复制脱敏分析提示词（AI 写稿）…</strong><small>班情会发言稿 / 家长会总结 / 短板会诊，离线防编造</small></button>
                  <div class="print-menu-divider"></div>
                  <button type="button" data-action="open-teachers"><strong>任课教师配置与导入…</strong><small>配置班主任与各科教师，支持同师多班对照</small></button>
                </div>
              </details>
            </div>
          </div>
          <div class="brief-stage-tabs" role="tablist" aria-label="班情分析视图切换">
            <button type="button" role="tab" aria-selected="${section === 'overview'}" data-action="brief-section" data-section="overview" class="${section === 'overview' ? 'active' : ''}">班情总览${warnTotal ? `<em class="is-danger">预警 ${warnTotal}</em>` : ''}</button>
            <button type="button" role="tab" aria-selected="${section === 'students'}" data-action="brief-section" data-section="students" class="${section === 'students' ? 'active' : ''}">学生对比与名单<em>${compCount}</em></button>
            <button type="button" role="tab" aria-selected="${section === 'levels'}" data-action="brief-section" data-section="levels" class="${section === 'levels' ? 'active' : ''}">等级与 ABC${slideCount ? `<em class="is-warn">预警 ${slideCount}</em>` : ''}</button>
            <button type="button" role="tab" aria-selected="${section === 'elite'}" data-action="brief-section" data-section="elite" class="${section === 'elite' ? 'active' : ''}">优生追踪${brief.elite_tracking?.summary?.dropped ? `<em class="is-danger">掉出 ${brief.elite_tracking.summary.dropped}</em>` : ''}</button>
            <button type="button" role="tab" aria-selected="${section === 'templates'}" data-action="brief-section" data-section="templates" class="${section === 'templates' ? 'active' : ''}">传统打印预览</button>
          </div>
        </header>
        ${activeBody}
      </div>
    </div>`;
  }

  function teachersDrawerHTML(analysis, teachersList) {
    const byClass = new Map((teachersList || []).map(item => [item.class, item]));
    const subjects = analysis.subjects || [];
    const rows = analysis.classes
      .map(cls => {
        const existing = byClass.get(cls) || { homeroom: '', subjects: {} };
        return `<tr>
        <td><strong>${e(cls)}班</strong></td>
        <td><input type="text" data-t-class="${e(cls)}" data-t-field="homeroom" value="${e(existing.homeroom || '')}" placeholder="班主任"></td>
        ${subjects.map(sub => `<td><input type="text" data-t-class="${e(cls)}" data-t-sub="${e(sub)}" value="${e(existing.subjects?.[sub] || '')}" placeholder="${e(sub)}"></td>`).join('')}
      </tr>`;
      })
      .join('');
    return `
      <div class="drawer-intro"><p>支持直接上传学校的《教师基本信息》Excel/CSV（含“班级、班主任、各学科”，若含“考试名称”列将自动匹配本年级多场考试），也可以在下方直接填写或修改当前考试的任课教师。</p></div>
      <form id="teacher-import-form" class="rules-section">
        <h3>方式一：导入任课教师表（支持多场汇总表）</h3>
        <div class="drawer-upload" style="margin:10px 0">
          <div class="drawer-upload-symbol">${Z.icons('upload')}</div>
          <div><strong id="teacher-file-name">选择教师基本信息 .xlsx / .csv</strong><p>可直接选择包含“教师基本信息”工作表的成绩总表。</p></div>
          <label class="btn secondary">选择文件<input id="teacher-import-file" type="file" accept=".xlsx,.xlsm,.csv" hidden></label>
        </div>
        <div class="form-actions" style="margin-top:10px"><button type="submit" class="btn primary" id="teacher-import-submit" disabled>导入并自动匹配</button></div>
        <div id="teacher-import-error" class="error" hidden></div>
      </form>
      <form id="teacher-edit-form" class="rules-section">
        <h3>方式二：编辑当前考试（${e(analysis.metadata.name)}）任课教师</h3>
        <div class="table-wrap teacher-edit-table"><table><thead><tr><th>班级</th><th>班主任</th>${subjects.map(s => `<th>${e(s)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
        <div id="teacher-edit-error" class="error" hidden></div>
        <div class="form-actions"><button type="submit" class="btn primary">保存当前考试教师配置</button><button type="button" class="btn secondary" data-action="close-drawer">关闭</button></div>
      </form>
    `;
  }

  function batchPrintDrawerHTML(brief) {
    const m = brief.meta;
    const hPct = Math.round(m.high_ratio * 100),
      mPct = Math.round(m.main_ratio * 100);
    return `
      <div class="drawer-intro"><p>按班级自动分页，一键生成 ${e(m.grade)} 全部 <strong>${m.classes.length} 个班</strong> 的可打印报告，打印或另存为 PDF 即可直接下发给领导和班主任。</p></div>
      <div class="batch-print-grid">
        <button type="button" class="batch-print-card is-featured" data-action="print-decline-report"><strong>较上次下滑与优生预警专报（每班 1 页 A4）</strong><span>第1页全年级总体下滑与优生薄弱汇总，后续每班 1 页（默认仅打下滑/预警班，可一键切全年级）</span></button>
        <button type="button" class="batch-print-card" data-action="batch-print-run" data-kind="card"><strong>领导班情谈话卡（全年级 ${m.classes.length} 页）</strong><span>每班一页 A4 横向：20%/40%双线定调、谈话要点、学科诊断、同师对照与包干名单</span></button>
        <button type="button" class="batch-print-card" data-action="batch-print-run" data-kind="tpl1-leader"><strong>打印模板1 · 纵向对比（领导版 50–800）</strong><span>每班一页：总分与各科历次 50—800 名累计人数及任课教师</span></button>
        <button type="button" class="batch-print-card" data-action="batch-print-run" data-kind="tpl1-teacher"><strong>打印模板1 · 纵向对比（教师版 200–800）</strong><span>每班一页：隐去前50/100顶尖列，展示前200—800名历次变化，适合发给科任老师</span></button>
        <button type="button" class="batch-print-card" data-action="batch-print-run" data-kind="tpl2" data-ratio="main"><strong>打印模板2 · 有效分与薄弱科（前${mPct}%口径）</strong><span>每班一页 A4 横向：历次前${mPct}%达标集中 + 本次单科统计 + 本班前200/400/600薄弱科</span></button>
        <button type="button" class="batch-print-card" data-action="batch-print-run" data-kind="tpl2" data-ratio="high"><strong>打印模板2 · 有效分与薄弱科（前${hPct}%口径）</strong><span>每班一页 A4 横向：历次前${hPct}%尖优达标集中 + 本次单科统计 + 本班薄弱科</span></button>
      </div>
    `;
  }

  function abcExportDrawerHTML(analysis, currentClass = '', mode = 'six') {
    const classes = analysis?.classes || [];
    const subjects = analysis?.subjects || [];
    const isAbc = mode === 'abc';
    const cls = currentClass && classes.includes(currentClass) ? currentClass : classes[0] || '';
    const sampleLevels = isAbc ? ['A', 'A', 'B', 'A', 'C'] : ['A1', 'A2', 'B1', 'A2', 'C1'];
    const previewSubs = subjects.slice(0, 4);
    const moreTag = subjects.length > 4 ? ` …等 ${subjects.length} 科` : '';

    return `
      <div class="drawer-intro">
        <p>导出纯脱敏的各班学生等级表：<strong>按学生姓氏拼音（A–Z）排序</strong>，不含任何原始分数与名次，并自动排版为 <strong>A4 竖版一页纸</strong>（含底部等级人数与 A 档占比汇总）。</p>
      </div>

      <div class="studio-section-label">一、选择等级形式</div>
      <div class="abc-mode-grid">
        <button type="button" class="studio-preset-card${!isAbc ? ' active' : ''}" data-action="abc-mode" data-mode="six">
          <strong>六级（A1 / A2 / B1 / B2 / C1 / C2）</strong>
          <span>细分高低档位，便于精准识别升档临界生</span>
        </button>
        <button type="button" class="studio-preset-card${isAbc ? ' active' : ''}" data-action="abc-mode" data-mode="abc">
          <strong>三级（A / B / C）</strong>
          <span>最简洁的三档结构，一眼看清学科整体表现</span>
        </button>
      </div>

      <div class="abc-preview-strip">
        <small>表头与内容示例（按姓氏排序 · 零分零名次）</small>
        <div class="abc-preview-cols">
          <span>序号</span><span>姓名</span><span>总评 <b>${sampleLevels[0]}</b></span>
          ${previewSubs.map((s, i) => `<span>${e(s)} <b>${sampleLevels[(i + 1) % sampleLevels.length]}</b></span>`).join('')}
          ${moreTag ? `<span class="is-muted">${e(moreTag)}</span>` : ''}
        </div>
      </div>

      <div class="studio-section-label">二、选择导出方式（点击即下载）</div>
      <div class="batch-print-grid">
        <button type="button" class="batch-print-card is-featured" data-action="download-abc-xlsx">
          <strong>全年级总簿 Excel（.xlsx · 每班一个工作表）</strong>
          <span>包含全部 ${classes.length} 个班（${e(
            classes
              .slice(0, 4)
              .map(c => c + '班')
              .join('、')
          )}${classes.length > 4 ? '…' : ''}），一个文件方便统一留档或直接整本打印</span>
        </button>
        <button type="button" class="batch-print-card" data-action="download-abc-zip">
          <strong>按班独立文件包 ZIP（每班一个独立 .xlsx）</strong>
          <span>全年级 ${classes.length} 个班拆成独立文件，不含其他班级学生，可直接点对点微信发给各位班主任 / 科任老师</span>
        </button>
        ${
          cls
            ? `<button type="button" class="batch-print-card" data-action="download-abc-class" data-class="${e(cls)}">
          <strong>仅导出当前班（${e(cls)}班 .xlsx）</strong>
          <span>快速下载 ${e(cls)}班单班等级表（按姓氏拼音排序 · 1 页 A4）</span>
        </button>`
            : ''
        }
      </div>
    `;
  }

  window.LeaderBrief = {
    renderBriefView,
    actionListTable,
    warningListTable,
    printBriefs,
    teachersDrawerHTML,
    batchPrintDrawerHTML,
    abcExportDrawerHTML,
  };
})();
