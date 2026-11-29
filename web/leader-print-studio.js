'use strict';
/* 融侨学迹 · 学生较上次对比分析 + 班情分析 8 大模块自由组合打印台 */
(() => {
  const e = v => Z.escape(v ?? '');
  const n = (v, d = 1) => Z.num(v, d);
  const { signed, pct: pctText } = Z;
  const STORAGE_KEY = 'zhixu-print-studio-v2';

  const MODULES = [
    {
      id: 'M1',
      name: '班情核心 KPI 与谈话要点',
      desc: '双线人数/占比、较上次与首考增减、尖优含金量、均分及核心谈话要点',
    },
    { id: 'M2', name: '双线分学科诊断与同师对比', desc: '任课教师、各科均分、双线达标/集中与贡献差、同师另班对照' },
    { id: 'M3', name: '历次双线走势与人员流动', desc: '历次 20%/40% 双线走势图 + 较上次保尖率、守线率、掉线/突围流动' },
    {
      id: 'M4',
      name: '学生较上次对比明细表',
      desc: 'A4 竖版超大字号 5 列：默认仅展示前 20% / 前 40% 学生（自动画双线标记），可切换全班',
    },
    {
      id: 'M5',
      name: '分层抓手与包干微名单',
      desc: '冲尖优临界、保达标临界、中优层流失预警、连续薄弱学科、导师制名单',
    },
    {
      id: 'M6',
      name: '历次单科名次段纵向对比',
      desc: '原模板1：总分与各科历次名次段趋势（可选领导版 50–800 或教师版 200–800）',
    },
    {
      id: 'M7',
      name: '有效分与薄弱科统计矩阵',
      desc: '原模板2：历次达标集中率 + 本次单科前 100–500 矩阵 + 薄弱学科统计',
    },
    { id: 'M8', name: '班情会手写纪要与签字栏', desc: '核心定性、整改抓手、包干责任人、下次复盘节点及领导/班主任签字' },
    { id: 'M9', name: '等级分布与学科协同表', desc: 'A1/A2/B1/B2/C1/C2 分布与跃迁、各科 A档率/待转化率、认领名单' },
    {
      id: 'M10',
      name: '学生学情与帮扶清单（教师版）',
      desc: 'A4 竖版精简 1 页排全班：状态信号、升档临门一脚、拖档薄弱科与优势鼓励科（按姓氏排序）',
    },
  ];

  const PRESETS = {
    leader: {
      id: 'leader',
      name: '领导精简汇报册',
      desc: '适合行政会与约谈 · 按名次排序（M1+M2+M3+M5+M8）',
      enabled: ['M1', 'M2', 'M3', 'M5', 'M8'],
      order: ['M1', 'M2', 'M3', 'M5', 'M8', 'M4', 'M9', 'M10', 'M6', 'M7'],
      m4Filter: 'top_main',
      m4Sort: 'rank',
      m4PageBreak: true,
      m6Variant: 'leader',
      m7Ratio: 'main',
      m10Filter: 'all',
      m10Sort: 'surname',
      m10PageBreak: true,
      m10IncludeGroups: false,
    },
    full: {
      id: 'full',
      name: '班情分析完整作战册（领导版）',
      desc: '班情会全套材料 · 仅展示前 20%/40% 大字号对比（含 M4）',
      enabled: ['M1', 'M2', 'M3', 'M4', 'M5', 'M8'],
      order: ['M1', 'M2', 'M3', 'M4', 'M5', 'M8', 'M9', 'M10', 'M6', 'M7'],
      m4Filter: 'top_main',
      m4Sort: 'rank',
      m4PageBreak: true,
      m6Variant: 'leader',
      m7Ratio: 'main',
      m10Filter: 'all',
      m10Sort: 'surname',
      m10PageBreak: true,
      m10IncludeGroups: false,
    },
    teacher: {
      id: 'teacher',
      name: '班主任 / 科任复盘册（教师版）',
      desc: '学生按姓氏拼音排序 · 含较上次对比、薄弱科与单科名次段',
      enabled: ['M1', 'M2', 'M4', 'M6', 'M7'],
      order: ['M1', 'M2', 'M4', 'M6', 'M7', 'M3', 'M5', 'M9', 'M10', 'M8'],
      m4Filter: 'all',
      m4Sort: 'surname',
      m4PageBreak: true,
      m6Variant: 'teacher',
      m7Ratio: 'main',
      m10Filter: 'all',
      m10Sort: 'surname',
      m10PageBreak: true,
      m10IncludeGroups: false,
    },
    teacher_safe: {
      id: 'teacher_safe',
      name: '教师学情帮扶册（仅等级）',
      desc: '仅呈现等级与教学抓手 · 按姓氏拼音排序：等级分布 + 学生帮扶清单 + 分层分组',
      enabled: ['M9', 'M10', 'M8'],
      order: ['M9', 'M10', 'M8', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7'],
      m4Filter: 'all',
      m4Sort: 'surname',
      m4PageBreak: true,
      m6Variant: 'teacher',
      m7Ratio: 'main',
      m10Filter: 'all',
      m10Sort: 'surname',
      m10PageBreak: true,
      m10IncludeGroups: true,
    },
  };

  function defaultConfig() {
    return {
      preset: 'full',
      enabled: [...PRESETS.full.enabled],
      order: [...PRESETS.full.order],
      scope: 'current',
      m4Filter: 'top_main',
      m4Sort: 'rank',
      m4PageBreak: true,
      m6Variant: 'leader',
      m7Ratio: 'main',
      m10Filter: 'all',
      m10Sort: 'surname',
      m10PageBreak: true,
      m10IncludeGroups: true,
    };
  }

  function loadConfig() {
    const def = defaultConfig();
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return def;
      const validIds = new Set(MODULES.map(m => m.id));
      const order = Array.isArray(raw.order) ? raw.order.filter(id => validIds.has(id)) : [];
      MODULES.forEach(m => {
        if (!order.includes(m.id)) order.push(m.id);
      });
      const enabled = Array.isArray(raw.enabled) ? raw.enabled.filter(id => validIds.has(id)) : def.enabled;
      return {
        preset: raw.preset || 'custom',
        enabled: enabled.length ? enabled : def.enabled,
        order,
        scope: raw.scope === 'all' ? 'all' : 'current',
        m4Filter: ['top_main', 'all', 'big_drop', 'big_gain', 'big_shift', 'borderline', 'mentor'].includes(
          raw.m4Filter
        )
          ? raw.m4Filter
          : 'top_main',
        m4Sort: ['rank', 'surname', 'drop', 'gain'].includes(raw.m4Sort) ? raw.m4Sort : 'rank',
        m4PageBreak: raw.m4PageBreak !== false,
        m6Variant: raw.m6Variant === 'teacher' ? 'teacher' : 'leader',
        m7Ratio: ['main', 'high', 'mid30'].includes(raw.m7Ratio) ? raw.m7Ratio : 'main',
        m10Filter: ['all', 'slide', 'push', 'drag', 'surge'].includes(raw.m10Filter) ? raw.m10Filter : 'all',
        m10Sort: ['surname', 'level'].includes(raw.m10Sort) ? raw.m10Sort : 'surname',
        m10PageBreak: raw.m10PageBreak !== false,
        m10IncludeGroups: raw.m10IncludeGroups !== false,
      };
    } catch (_) {
      return def;
    }
  }

  function saveConfig(cfg) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    } catch (_) {}
  }

  function filterComparisonRows(rows, filterMode = 'all', sortMode = 'rank') {
    const list = (rows || [])
      .filter(r => {
        if (filterMode === 'top_main') return r.tier === 'high' || r.tier === 'main';
        if (filterMode === 'big_gain') return r.is_big_gain;
        if (filterMode === 'big_drop') return r.is_big_drop;
        if (filterMode === 'big_shift') return r.is_big_gain || r.is_big_drop;
        if (filterMode === 'borderline') return r.in_borderline_high || r.in_borderline_main;
        if (filterMode === 'mentor') return r.in_mentor;
        return true;
      })
      .slice();

    if (sortMode === 'surname') {
      list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN'));
    } else if (sortMode === 'drop') {
      list.sort((a, b) => (a.rank_gain ?? 999999) - (b.rank_gain ?? 999999) || (a.rank ?? 999999) - (b.rank ?? 999999));
    } else if (sortMode === 'gain') {
      list.sort(
        (a, b) => (b.rank_gain ?? -999999) - (a.rank_gain ?? -999999) || (a.rank ?? 999999) - (b.rank ?? 999999)
      );
    } else {
      list.sort(
        (a, b) => (a.class_rank ?? 999999) - (b.class_rank ?? 999999) || (a.rank ?? 999999) - (b.rank ?? 999999)
      );
    }
    return list;
  }

  function formatGainText(gain) {
    if (gain === null || gain === undefined) return '—';
    if (gain === 0) return '持平';
    return gain > 0 ? `↑${gain}` : `↓${Math.abs(gain)}`;
  }

  function formatWeakDetail(w) {
    const parts = [];
    if (w.score !== null && w.score !== undefined) parts.push(`${n(w.score, 1)}`);
    if (w.rank !== null && w.rank !== undefined) parts.push(`${n(w.rank, 0)}名`);
    return parts.length ? parts.join('/') : '';
  }

  function formatWeakText(items) {
    if (!items || !items.length) return '—';
    return items
      .map(w => {
        const tag = w.persistent ? `${w.subject}★` : w.subject;
        const detail = formatWeakDetail(w);
        return detail ? `${tag}(${detail})` : tag;
      })
      .join('、');
  }

  function formatWeakPrintHTML(items) {
    if (!items || !items.length) return '—';
    return items
      .map(w => {
        const detail = formatWeakDetail(w);
        const nameHtml = w.persistent ? `<b>${e(w.subject)}★</b>` : e(w.subject);
        return `<span class="wk-item">${nameHtml}${detail ? `<small> ${e(detail)}</small>` : ''}</span>`;
      })
      .join('<span class="wk-sep">、</span>');
  }

  function comparisonTableObj(brief, filterMode = 'all', sortMode = 'rank') {
    const comp = brief?.student_comparison || {};
    const rows = filterComparisonRows(comp.rows || [], filterMode, sortMode);
    const baseName = comp.compare_exam ? `${comp.compare_exam.name}（${comp.compare_exam.date}）` : '暂无对比基准';
    return {
      title: `${brief.meta.class}班 · 学生较上次对比与薄弱学科`,
      columns: [
        '班内序',
        '姓名',
        '层级',
        '本次总分',
        '本次年级名次',
        '上次总分',
        '上次年级名次',
        '名次进退',
        '薄弱学科（分数/名次 · ★连弱）',
        '单科波动归因',
      ],
      rows: rows.map(r => [
        r.class_rank,
        r.name,
        r.tier_label,
        r.total,
        r.rank,
        r.prev_total,
        r.prev_rank,
        formatGainText(r.rank_gain),
        formatWeakText(r.weak),
        r.sub_mover_text || '—',
      ]),
      note: `${brief.meta.grade} · ${brief.meta.exam_name}（${brief.meta.exam_date}） · 对比基准：${baseName} · ★表示连续两场位列薄弱学科`,
    };
  }

  function renderComparisonSectionHTML(brief, state) {
    const comp = brief?.student_comparison;
    if (!comp) return '';
    const allRows = comp.rows || [];
    const filterMode = state.briefCompFilter || 'all';
    const sortMode = state.briefCompSort || 'rank';
    const rows = filterComparisonRows(allRows, filterMode, sortMode);
    const opts = comp.compare_options || [];
    const baseExam = comp.compare_exam;
    const borderCount = allRows.filter(r => r.in_borderline_high || r.in_borderline_main).length;
    const mentorCount = allRows.filter(r => r.in_mentor).length;

    const topMainCount = allRows.filter(r => r.tier === 'high' || r.tier === 'main').length;
    const filterTabs = [
      ['all', `全班学生 (${allRows.length})`],
      ['top_main', `仅前20%/40% (${topMainCount})`],
      ['big_drop', `显著退步 (${comp.big_drop_count || 0})`],
      ['big_gain', `显著进步 (${comp.big_gain_count || 0})`],
      ['borderline', `双线临界 (${borderCount})`],
      ['mentor', `导师制 (${mentorCount})`],
    ];

    const bodyRows = rows.length
      ? rows
          .map(r => {
            const g = r.rank_gain;
            const gainCls = g == null || g === 0 ? '' : g > 0 ? 'delta-positive' : 'delta-negative';
            const gainBadge =
              g == null
                ? '—'
                : g === 0
                  ? '<span class="muted">持平</span>'
                  : `<span class="comp-gain ${gainCls} ${r.is_big_gain || r.is_big_drop ? 'is-strong' : ''}">${g > 0 ? `↑${g}` : `↓${Math.abs(g)}`}</span>`;
            const tierBadge =
              r.tier === 'high'
                ? `<span class="badge success">${e(r.tier_label)}</span>`
                : r.tier === 'main'
                  ? `<span class="badge">${e(r.tier_label)}</span>`
                  : '<span class="muted">—</span>';
            const weakHtml = (r.weak || []).length
              ? r.weak
                  .map(w => {
                    const detail = formatWeakDetail(w);
                    const detailHtml = detail ? ` <small>${e(detail)}</small>` : '';
                    return w.persistent
                      ? `<span class="weak-pill is-persist" title="连续薄弱学科 · 本次得分/年级名次">${e(w.subject)}★${detailHtml}</span>`
                      : `<span class="weak-pill" title="本次得分/年级名次">${e(w.subject)}${detailHtml}</span>`;
                  })
                  .join(' ')
              : '<span class="muted">—</span>';
            const mover = r.sub_mover_text || '—';
            const moverCls = mover.includes('↓') ? 'delta-negative' : mover.includes('↑') ? 'delta-positive' : 'muted';
            return `<tr>
        <td class="number">${n(r.class_rank, 0)}</td>
        <td><strong>${e(r.name)}</strong></td>
        <td>${tierBadge}</td>
        <td class="number">${n(r.total, 1)}</td>
        <td class="number">${n(r.rank, 0)}</td>
        <td class="number">${r.prev_total == null ? '—' : n(r.prev_total, 1)}</td>
        <td class="number">${r.prev_rank == null ? '—' : n(r.prev_rank, 0)}</td>
        <td class="number">${gainBadge}</td>
        <td>${weakHtml}</td>
        <td class="${moverCls}">${e(mover)}</td>
      </tr>`;
          })
          .join('')
      : '<tr><td colspan="10" class="muted" style="text-align:center">当前筛选条件下没有学生记录。</td></tr>';

    return `<section class="panel">
      <div class="section-title">
        <div>
          <h2>学生较上次对比与薄弱学科</h2>
          <p>${
            baseExam
              ? `对比基准：<strong>${e(baseExam.name)}</strong>（${e(baseExam.date)}） · 匹配 ${n(comp.matched_count, 0)} 人 · 显著进步 ${n(comp.big_gain_count, 0)} 人 · 显著退步 ${n(comp.big_drop_count, 0)} 人`
              : '当前年级仅保存 1 场考试；导入更多考试后将自动计算较上次总分、名次进退与单科波动归因。'
          }</p>
        </div>
        <div class="toolbar-inline">
          ${
            opts.length
              ? `<label class="small-text">对比基准
            <select id="brief-compare-exam" aria-label="选择对比基准考试">${opts
              .map(
                o =>
                  `<option value="${e(o.id)}"${baseExam && baseExam.id === o.id ? ' selected' : ''}>${e(o.name)}${o.is_prev ? '（上一场）' : ''} · ${e(o.date)}</option>`
              )
              .join('')}</select>
          </label>`
              : ''
          }
          <label class="small-text">排序
            <select id="brief-comp-sort" aria-label="学生对比排序">
              <option value="rank"${sortMode === 'rank' ? ' selected' : ''}>按本次名次（领导版）</option>
              <option value="surname"${sortMode === 'surname' ? ' selected' : ''}>按姓氏拼音（教师版）</option>
              <option value="drop"${sortMode === 'drop' ? ' selected' : ''}>按退步最多优先</option>
              <option value="gain"${sortMode === 'gain' ? ' selected' : ''}>按进步最多优先</option>
            </select>
          </label>
          <button type="button" class="btn secondary small" data-action="copy-brief-comp">复制</button>
          <button type="button" class="btn secondary small" data-action="csv-brief-comp">CSV</button>
          <button type="button" class="btn primary small" data-action="print-brief-comp">打印本表</button>
        </div>
      </div>
      <div class="tab-strip compact-tabs">${filterTabs
        .map(
          ([id, label]) =>
            `<button type="button" data-action="brief-comp-filter" data-filter="${id}" class="${filterMode === id ? 'active' : ''}">${e(label)}</button>`
        )
        .join('')}</div>
      <div class="table-wrap comp-table-wrap">
        <table>
          <thead><tr>
            <th class="number">序</th><th>姓名</th><th>层级</th>
            <th class="number">本次总分</th><th class="number">本次名次</th>
            <th class="number">上次总分</th><th class="number">上次名次</th>
            <th class="number">名次进退</th><th>薄弱学科（分数/名次 · ★连弱）</th><th>单科波动归因</th>
          </tr></thead>
          <tbody>${bodyRows}</tbody>
        </table>
      </div>
      <p class="table-note">名次进退 = 上次年级名次 − 本次年级名次（↑ 为进步，↓ 为退步）；★ 表示该生连续两场考试位列该弱科；点击顶部「分模块组合打印」可将本表与谈话要点、学科诊断等自由拼装成班情会议材料。</p>
    </section>`;
  }

  function studioDrawerHTML(brief, cfg) {
    const m = brief.meta;
    const comp = brief.student_comparison || {};
    const opts = comp.compare_options || [];
    const baseExam = comp.compare_exam;
    const enabledSet = new Set(cfg.enabled || []);
    const orderedMods = (cfg.order || MODULES.map(x => x.id)).map(id => MODULES.find(x => x.id === id)).filter(Boolean);

    const presetBtns = Object.values(PRESETS)
      .map(
        p => `<button type="button" class="studio-preset-card${cfg.preset === p.id ? ' active' : ''}" data-action="studio-preset" data-preset="${p.id}">
      <strong>${e(p.name)}</strong>
      <span>${e(p.desc)}</span>
    </button>`
      )
      .join('');

    const modRows = orderedMods
      .map((mod, idx) => {
        const checked = enabledSet.has(mod.id);
        let extra = '';
        if (mod.id === 'M4') {
          extra = `<div class="studio-sub-opts">
          <label>人群
            <select data-studio-opt="m4Filter">
              <option value="top_main"${cfg.m4Filter === 'top_main' ? ' selected' : ''}>仅前 20% / 前 40%（领导聚焦 · 超大字号）</option>
              <option value="all"${cfg.m4Filter === 'all' ? ' selected' : ''}>全班全部学生</option>
              <option value="big_shift"${cfg.m4Filter === 'big_shift' ? ' selected' : ''}>仅显著进退学生</option>
              <option value="big_drop"${cfg.m4Filter === 'big_drop' ? ' selected' : ''}>仅显著退步学生</option>
              <option value="borderline"${cfg.m4Filter === 'borderline' ? ' selected' : ''}>仅双线临界生</option>
              <option value="mentor"${cfg.m4Filter === 'mentor' ? ' selected' : ''}>仅导师制名单</option>
            </select>
          </label>
          <label>排序
            <select data-studio-opt="m4Sort">
              <option value="rank"${cfg.m4Sort === 'rank' ? ' selected' : ''}>按本次名次（领导版）</option>
              <option value="surname"${cfg.m4Sort === 'surname' ? ' selected' : ''}>按姓氏拼音（教师版）</option>
              <option value="drop"${cfg.m4Sort === 'drop' ? ' selected' : ''}>退步最多优先</option>
              <option value="gain"${cfg.m4Sort === 'gain' ? ' selected' : ''}>进步最多优先</option>
            </select>
          </label>
          <label class="studio-inline-check"><input type="checkbox" data-studio-opt="m4PageBreak"${cfg.m4PageBreak ? ' checked' : ''}><span>独立起页（1 页排全班）</span></label>
        </div>`;
        } else if (mod.id === 'M6') {
          extra = `<div class="studio-sub-opts">
          <label>名次段版本
            <select data-studio-opt="m6Variant">
              <option value="leader"${cfg.m6Variant === 'leader' ? ' selected' : ''}>领导版（前 50–800 名）</option>
              <option value="teacher"${cfg.m6Variant === 'teacher' ? ' selected' : ''}>教师版（前 200–800 名）</option>
            </select>
          </label>
        </div>`;
        } else if (mod.id === 'M7') {
          extra = `<div class="studio-sub-opts">
          <label>有效分口径
            <select data-studio-opt="m7Ratio">
              <option value="main"${cfg.m7Ratio === 'main' ? ' selected' : ''}>主达标线（前 ${Math.round(m.main_ratio * 100)}%）</option>
              <option value="high"${cfg.m7Ratio === 'high' ? ' selected' : ''}>尖优线（前 ${Math.round(m.high_ratio * 100)}%）</option>
              <option value="mid30"${cfg.m7Ratio === 'mid30' ? ' selected' : ''}>前 30%（兼容旧表）</option>
            </select>
          </label>
        </div>`;
        } else if (mod.id === 'M10') {
          extra = `<div class="studio-sub-opts">
          <label>人群
            <select data-studio-opt="m10Filter">
              <option value="all"${cfg.m10Filter === 'all' ? ' selected' : ''}>全班全部学生</option>
              <option value="slide"${cfg.m10Filter === 'slide' ? ' selected' : ''}>仅滑坡 / 降档学生</option>
              <option value="push"${cfg.m10Filter === 'push' ? ' selected' : ''}>仅升档临界生</option>
              <option value="drag"${cfg.m10Filter === 'drag' ? ' selected' : ''}>仅拖档偏科生</option>
            </select>
          </label>
          <label>排序
            <select data-studio-opt="m10Sort">
              <option value="surname"${(cfg.m10Sort || 'surname') === 'surname' ? ' selected' : ''}>按姓氏拼音（教师版默认）</option>
              <option value="level"${cfg.m10Sort === 'level' ? ' selected' : ''}>按档位归组</option>
            </select>
          </label>
          <label class="studio-inline-check"><input type="checkbox" data-studio-opt="m10PageBreak"${cfg.m10PageBreak !== false ? ' checked' : ''}><span>独立起页</span></label>
          <label class="studio-inline-check"><input type="checkbox" data-studio-opt="m10IncludeGroups"${cfg.m10IncludeGroups ? ' checked' : ''}><span>附带各科四层教学分组</span></label>
        </div>`;
        }

        return `<div class="studio-mod-row${checked ? ' is-on' : ''}">
        <div class="studio-mod-main">
          <label class="studio-mod-check">
            <input type="checkbox" data-studio-mod="${mod.id}"${checked ? ' checked' : ''}>
            <span class="studio-mod-id">${mod.id}</span>
            <span><b>${e(mod.name)}</b><small>${e(mod.desc)}</small></span>
          </label>
          <div class="studio-mod-move">
            <button type="button" class="studio-move-btn" data-action="studio-move" data-mod="${mod.id}" data-dir="-1" title="上移"${idx === 0 ? ' disabled' : ''}>↑</button>
            <button type="button" class="studio-move-btn" data-action="studio-move" data-mod="${mod.id}" data-dir="1" title="下移"${idx === orderedMods.length - 1 ? ' disabled' : ''}>↓</button>
          </div>
        </div>
        ${checked && extra ? extra : ''}
      </div>`;
      })
      .join('');

    const enabledOrderLabels =
      orderedMods
        .filter(mod => enabledSet.has(mod.id))
        .map(mod => mod.id)
        .join(' · ') || '未选';
    const customOpen = cfg.preset === 'custom' ? ' open' : '';

    return `<div class="studio-wrap">
      <div class="drawer-intro">
        <p>选好下方场景方案，再选择单班或全年级，点击底部<strong>「生成打印预览」</strong>即可 2 步出稿；如需自由增删或调整模块顺序，展开高级设置即可。</p>
      </div>

      <div class="studio-section-label">一、快捷场景方案（按角色自动匹配排序与脱敏）</div>
      <div class="studio-presets">${presetBtns}</div>

      <div class="studio-section-label">二、打印范围与对比基准</div>
      <div class="studio-scope-box">
        <label class="field">
          <span>打印范围</span>
          <select id="studio-scope" data-studio-opt="scope">
            <option value="current"${cfg.scope === 'current' ? ' selected' : ''}>仅打印当前班（${e(m.class)}班）</option>
            <option value="all"${cfg.scope === 'all' ? ' selected' : ''}>全年级批量套打（全部 ${m.classes.length} 个班，每班自动换新页）</option>
          </select>
        </label>
        ${
          opts.length
            ? `<label class="field">
          <span>学生对比基准考试（M4）</span>
          <select id="studio-compare-exam">
            ${opts.map(o => `<option value="${e(o.id)}"${baseExam && baseExam.id === o.id ? ' selected' : ''}>${e(o.name)}${o.is_prev ? '（上一场）' : ''} · ${e(o.date)}</option>`).join('')}
          </select>
        </label>`
            : ''
        }
      </div>

      <details class="studio-custom-details"${customOpen}>
        <summary>
          <span>自定义增删与排序模块（已选 <strong>${enabledSet.size}</strong> / ${MODULES.length} 项：${e(enabledOrderLabels)}）</span>
          <small>点击展开微调 ▾</small>
        </summary>
        <div class="studio-mod-list">${modRows}</div>
      </details>

      <div id="studio-error" class="error" hidden></div>
      <div class="rules-footer-bar">
        <div class="rules-footer-left">
          <button type="button" class="btn quiet small" data-action="studio-select-all">全选模块</button>
          <button type="button" class="btn quiet small" data-action="studio-preset" data-preset="full">恢复默认</button>
        </div>
        <div class="rules-footer-right">
          <button type="button" class="btn secondary" data-action="close-drawer">取消</button>
          <button type="button" class="btn primary" data-action="studio-print">生成打印预览</button>
        </div>
      </div>
    </div>`;
  }

  /* ==================== A4 Portrait Modular Print Renderers ==================== */

  function modM1HTML(brief) {
    const m = brief.meta,
      h = brief.headline;
    const hL = h.high.label,
      mL = h.main.label;
    const vs = brief.vs_prev;
    const vsBar = vs?.available
      ? `<div class="pm-list-item" style="margin-bottom:7px"><b>较上次整体定性（${e(vs.verdict.label)}）：</b>${e(vs.verdict.summary_text)}</div>`
      : '';
    const tRows = brief.total_tiers?.rows || [];
    const tierLine = tRows.length
      ? `<div class="pm-list-item" style="margin-bottom:7px"><b>总分六档累计上线（本次 / 较上次）：</b>${tRows
          .map(t => {
            const isLast = t.cum_pct >= 99.9;
            const cnt = isLast ? t.count : t.cum_count;
            const rate = isLast ? t.rate : t.cum_rate;
            const dVal = isLast ? t.delta_count : t.delta_cum_count;
            const head = isLast ? `${t.level}(后10%)` : `${t.level}(前${n(t.cum_pct, 0)}%)`;
            return `${e(head)} ${n(cnt, 0)}人/${pctText(rate)}${dVal != null ? `(${signed(dVal, 0)})` : ''}`;
          })
          .join(' ｜ ')}</div>`
      : '';
    return `<section class="pm-mod pm-avoid">
      <div class="pm-mod-head"><h3>班情核心 KPI 与谈话要点</h3><span>${e(m.exam_name)} · 实考 ${n(h.participants, 0)}/${n(h.registered, 0)} 人 · 中位数 ${n(h.median)} · 标准差 ${n(h.std)} · 后20% ${n(h.bottom20_count, 0)} 人${h.distribution_shape?.label ? ` · ${e(h.distribution_shape.label)}` : ''}</span></div>
      ${vsBar}${tierLine}
      <div class="pm-kpis">
        <div class="pm-kpi accent-green"><small>${e(hL)}尖优（线 ${n(h.high.cutoff)}）</small><strong>${n(h.high.count, 0)}人 <em>${pctText(h.high.rate)}</em></strong><span>较上次 ${signed(h.high.delta_prev_count, 0)} · 较首考 ${signed(h.high.delta_entry_count, 0)}</span></div>
        <div class="pm-kpi accent-purple"><small>${e(mL)}基本盘（线 ${n(h.main.cutoff)}）</small><strong>${n(h.main.count, 0)}人 <em>${pctText(h.main.rate)}</em></strong><span>较上次 ${signed(h.main.delta_prev_count, 0)} · 较首考 ${signed(h.main.delta_entry_count, 0)}</span></div>
        <div class="pm-kpi"><small>尖优含金量（${e(hL)}÷${e(mL)}）</small><strong>${pctText(h.elite_ratio)}</strong><span>中层蓄水池 ${Math.max(0, (h.main.count || 0) - (h.high.count || 0))} 人</span></div>
        <div class="pm-kpi"><small>总分均分（年级 ${n(h.grade_mean)}）</small><strong>${n(h.mean)} <em>${signed(h.mean_diff, 1)}</em></strong><span>${
          h.tags
            .slice(0, 2)
            .map(t => e(t.text))
            .join(' · ') || '常态平稳'
        }</span></div>
      </div>
      <div class="pm-points">
        <div class="pm-points-title">核心谈话要点</div>
        <ol>${(h.talking_points || []).map(p => `<li>${e(p)}</li>`).join('')}</ol>
      </div>
    </section>`;
  }

  function modM2HTML(brief) {
    const h = brief.headline,
      hL = h.high.label,
      mL = h.main.label;
    const rows = (brief.subject_diagnosis || [])
      .map(s => {
        const other =
          (s.same_teacher_other_classes || []).map(o => `${o.class}班(${pctText(o.main_rate)})`).join('、') || '—';
        const toneCls =
          s.mismatch_tone === 'good'
            ? 't-good'
            : s.mismatch_tone === 'alert'
              ? 't-alert'
              : s.mismatch_tone === 'warn'
                ? 't-warn'
                : '';
        return `<tr>
        <td><b>${e(s.subject)}</b></td>
        <td class="c">${e(s.teacher || '—')}${s.teacher_changed ? '<small>(换)</small>' : ''}</td>
        <td class="num">${n(s.mean)} <small>(${signed(s.mean_diff, 1)})</small></td>
        <td class="num">${n(s.high.achievers, 0)}/${n(s.high.concentrated, 0)} <small>(${signed(s.high.gap, 0)})</small></td>
        <td class="num">${n(s.main.achievers, 0)}/${n(s.main.concentrated, 0)} <small>(${signed(s.main.gap, 0)})</small></td>
        <td class="c"><span class="pm-tag ${toneCls}">${e(s.mismatch_label)}</span></td>
        <td>${e(other)}</td>
      </tr>`;
      })
      .join('');
    return `<section class="pm-mod pm-avoid">
      <div class="pm-mod-head"><h3>双线分学科诊断与同师对比</h3><span>括号内为贡献差（单科达标 − 总分达标），正数托举、负数拖累</span></div>
      <table class="pm-table">
        <thead><tr><th style="width:42px">学科</th><th class="c" style="width:58px">任课教师</th><th class="num" style="width:76px">均分(离均)</th><th class="num" style="width:94px">${e(hL)} 达/集(差)</th><th class="num" style="width:94px">${e(mL)} 达/集(差)</th><th class="c" style="width:82px">双线诊断</th><th>同师另班(${e(mL)})</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </section>`;
  }

  function miniDualTimelineSVG(timeline, highRatio, mainRatio) {
    if (!timeline || timeline.length < 2) return '<div class="pm-empty">仅 1 场考试，暂不绘制走势图</div>';
    const w = 420,
      h = 112,
      pl = 34,
      pr = 36,
      top = 16,
      bot = 86;
    const hVals = timeline.map(x => x.high_rate ?? 0);
    const mVals = timeline.map(x => x.main_rate ?? 0);
    const maxV = Math.max(55, Math.ceil((Math.max(...hVals, ...mVals, mainRatio * 100) + 6) / 10) * 10);
    const xFor = i => pl + (i * (w - pl - pr)) / (timeline.length - 1);
    const yFor = v => bot - (v / maxV) * (bot - top);
    const hPts = timeline.map((x, i) => [xFor(i), yFor(x.high_rate ?? 0)]);
    const mPts = timeline.map((x, i) => [xFor(i), yFor(x.main_rate ?? 0)]);
    const ticks = [0, 0.5, 1]
      .map(t => {
        const v = Math.round(maxV * t),
          y = yFor(v);
        return `<line x1="${pl}" y1="${y}" x2="${w - pr}" y2="${y}" stroke="var(--tpl-group-row)" stroke-width="0.8"/><text x="${pl - 4}" y="${y + 3}" text-anchor="end" font-size="8.5" fill="var(--print-placeholder-4)">${v}%</text>`;
      })
      .join('');
    const labels = timeline
      .map((it, i) => {
        const [mx, my] = mPts[i],
          [hx, hy] = hPts[i];
        return (
          `<circle cx="${mx}" cy="${my}" r="3" fill="var(--surface)" stroke="var(--primary)" stroke-width="1.8"/><text x="${mx}" y="${my - 5}" text-anchor="middle" font-size="8.5" fill="var(--print-primary-dark-1)" font-weight="650">${n(it.main_rate, 0)}%</text>` +
          `<circle cx="${hx}" cy="${hy}" r="3" fill="var(--surface)" stroke="var(--tier-a1)" stroke-width="1.8"/><text x="${hx}" y="${hy + 11}" text-anchor="middle" font-size="8.5" fill="var(--tier-a1)" font-weight="650">${n(it.high_rate, 0)}%</text>` +
          `<text x="${xFor(i)}" y="${h - 4}" text-anchor="middle" font-size="8" fill="var(--print-muted-4)">${e((it.name || '').slice(0, 7))}</text>`
        );
      })
      .join('');
    return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;max-height:112px;display:block">${ticks}<polyline fill="none" stroke="var(--primary)" stroke-width="2" points="${mPts.map(p => p.join(',')).join(' ')}"/><polyline fill="none" stroke="var(--tier-a1)" stroke-width="2" points="${hPts.map(p => p.join(',')).join(' ')}"/>${labels}</svg>`;
  }

  function modM3HTML(brief) {
    const m = brief.meta,
      h = brief.headline,
      f = brief.flow || {};
    const flowHtml = f.available
      ? `
      <div class="pm-flow-grid">
        <div class="pm-flow-card">
          <small>${e(h.high.label)}保尖率（较 ${e(f.prev_exam_name)}）</small>
          <strong>${pctText(f.high_keep_rate)}</strong>
          <span>稳住 ${f.high_keep}/${f.high_prev} · 掉出 ${f.high_drop_count} · 冲尖 +${f.high_rise_count}</span>
        </div>
        <div class="pm-flow-card">
          <small>${e(h.main.label)}守线率（匹配 ${f.matched_count} 人）</small>
          <strong>${pctText(f.main_keep_rate)}</strong>
          <span>稳住 ${f.main_keep}/${f.main_prev} · 跌出 ${f.main_drop_count} · 突围 +${f.main_rise_count}</span>
        </div>
      </div>`
      : `<div class="pm-empty">${e(f.reason || '暂无跨次人员流动数据')}</div>`;
    return `<section class="pm-mod pm-avoid">
      <div class="pm-mod-head"><h3>历次双线走势与人员流动</h3><span>紫色实线：${e(h.main.label)}占比 ｜ 绿色实线：${e(h.high.label)}占比</span></div>
      <div class="pm-m3-grid">
        <div class="pm-chart-frame">${miniDualTimelineSVG(brief.timeline, m.high_ratio, m.main_ratio)}</div>
        <div>${flowHtml}</div>
      </div>
    </section>`;
  }

  function modM4HTML(brief, cfg, isFirstModule, hasNextModule = false) {
    const comp = brief.student_comparison || {};
    const rows = filterComparisonRows(comp.rows || [], cfg.m4Filter, cfg.m4Sort);
    const base = comp.compare_exam;
    const h = brief.headline || {};
    const hLabel = h.high?.label || '前20%';
    const mLabel = h.main?.label || '前40%';
    const hShort = hLabel.replace(/^前/, '');
    const mShort = mLabel.replace(/^前/, '');
    const hCutoff = h.high?.cutoff;
    const mCutoff = h.main?.cutoff;
    const filterNames = {
      top_main: `仅${hLabel}/${mLabel}`,
      all: '全班学生',
      big_shift: '显著进退学生',
      big_drop: '显著退步学生',
      big_gain: '显著进步学生',
      borderline: '双线临界生',
      mentor: '导师制名单',
    };
    const sortLabels = {
      rank: '按本次名次排序',
      surname: '按姓氏拼音排序',
      drop: '按退步优先排序',
      gain: '按进步优先排序',
    };
    const totalClassCount = (comp.rows || []).length;
    const omittedCount = cfg.m4Filter === 'top_main' ? Math.max(0, totalClassCount - rows.length) : 0;

    const isRankOrder = cfg.m4Sort === 'rank';
    const highCount = rows.filter(r => r.tier === 'high').length;
    const mainCumCount = rows.filter(r => r.tier === 'high' || r.tier === 'main').length;
    let lastHighIdx = -1;
    let lastMainIdx = -1;
    if (isRankOrder) {
      rows.forEach((r, idx) => {
        if (r.tier === 'high') lastHighIdx = idx;
        if (r.tier === 'high' || r.tier === 'main') lastMainIdx = idx;
      });
    }

    const cutRowHTML = (kind, text) =>
      `<tr class="pm-cut-row is-${kind}"><td colspan="5"><div class="pm-cut-line"><span class="pm-cut-badge is-${kind}">${e(text)}</span></div></td></tr>`;
    const highCutText = `▲ 以上为 ${hLabel} 尖优线（本班 ${highCount} 人${hCutoff != null ? ` · 线 ${n(hCutoff, 1)}分` : ''}）`;
    const mainCutText = `▲ 以上为 ${mLabel} 基本盘线（本班累计 ${mainCumCount} 人${mCutoff != null ? ` · 线 ${n(mCutoff, 1)}分` : ''}）`;

    const trParts = [];
    if (rows.length && isRankOrder && highCount === 0) {
      trParts.push(cutRowHTML('high', highCutText));
      if (mainCumCount === 0) trParts.push(cutRowHTML('main', mainCutText));
    }

    rows.forEach((r, idx) => {
      const g = r.rank_gain;
      const gText = g == null ? '—' : g === 0 ? '0' : g > 0 ? `▲+${g}` : `▼-${Math.abs(g)}`;
      const gCls = g == null || g === 0 ? '' : g > 0 ? 'g-up' : 'g-dn';
      const strong = r.is_big_gain || r.is_big_drop ? ' is-bold' : '';
      const weakHtmlPrint = formatWeakPrintHTML(r.weak);
      const seqNo = isRankOrder ? n(r.class_rank, 0) : idx + 1;
      const tierChip =
        !isRankOrder && (r.tier === 'high' || r.tier === 'main')
          ? ` <span class="pm-tier-chip is-${r.tier}">${e(r.tier === 'high' ? hShort : mShort)}</span>`
          : '';
      trParts.push(`<tr class="${r.is_big_drop ? 'row-alert' : r.is_big_gain ? 'row-good' : ''}">
        <td class="num">${seqNo}</td>
        <td class="nm-cell"><b>${e(r.name)}</b>${tierChip}</td>
        <td class="num">${n(r.rank, 0)}</td>
        <td class="num ${gCls}${strong}">${gText}</td>
        <td class="wk-cell">${weakHtmlPrint}</td>
      </tr>`);
      if (isRankOrder && idx === lastHighIdx) {
        trParts.push(cutRowHTML('high', highCutText));
      }
      if (isRankOrder && idx === lastMainIdx) {
        trParts.push(cutRowHTML('main', mainCutText));
      }
    });

    const trs = trParts.join('') || '<tr><td colspan="5" class="c">当前筛选范围内没有学生记录。</td></tr>';
    const totalRows = Math.max(1, trParts.length + 1);
    const estRowH = (isFirstModule ? 900 : 960) / totalRows;
    const initFs = Math.max(8.0, Math.min(14.5, Math.floor(estRowH * 0.48 * 10) / 10));
    const initPy = Math.max(1.0, Math.min(6.0, Math.floor(((estRowH - initFs * 1.28 - 1.2) / 2) * 10) / 10));
    const pageBreakCls =
      (cfg.m4PageBreak && !isFirstModule ? ' pm-break-before' : '') +
      (cfg.m4PageBreak && hasNextModule ? ' pm-break-after' : '');
    const omitNote =
      omittedCount > 0
        ? `<p class="pm-omit-note">注：本表仅展示${e(hLabel)}（${highCount}人）与${e(mLabel)}（累计${mainCumCount}人）学生，已略去${e(mLabel)}以下 ${omittedCount} 人以放大字号便于汇报阅读。</p>`
        : '';
    return `<section class="pm-mod pm-m4${pageBreakCls}" data-m4-first="${isFirstModule ? '1' : '0'}" style="--m4-fs:${initFs}px;--m4-py:${initPy}px;--m4-sm:${Math.max(7.4, Number((initFs - 1.2).toFixed(1)))}px;--m4-cut:${Math.max(8.2, Number((initFs - 1.4).toFixed(1)))}px">
      <div class="pm-mod-head">
        <h3>学生较上次对比明细表（${e(filterNames[cfg.m4Filter] || '全班学生')} · ${rows.length} 人）</h3>
        <span>${e(hLabel)} ${highCount} 人 · ${e(mLabel)} ${mainCumCount} 人 · ${e(sortLabels[cfg.m4Sort] || '按本次名次排序')} · 对比：${base ? `${e(base.name)}` : '无'} · ★连弱</span>
      </div>
      <table class="pm-table pm-comp-table">
        <thead><tr>
          <th class="num" style="width:36px">序</th>
          <th style="width:88px">姓名</th>
          <th class="num" style="width:64px">本次名</th>
          <th class="num" style="width:78px">名次进退</th>
          <th>薄弱学科（本次分数/年级名次 · ★连弱）</th>
        </tr></thead>
        <tbody>${trs}</tbody>
      </table>
      ${omitNote}
    </section>`;
  }

  function modM5HTML(brief) {
    const m = brief.meta,
      h = brief.headline,
      lists = brief.action_lists || {};
    const hL = h.high.label,
      mL = h.main.label;
    const fmtBorder = arr =>
      (arr || [])
        .slice(0, 10)
        .map(
          s =>
            `${s.name}(#${s.rank},差${n(s.score_gap)}分:${
              (s.missing_subjects || [])
                .slice(0, 2)
                .map(x => x.subject)
                .join('/') || '全达'
            })`
        )
        .join('；') || '无';
    const warnItems = brief.student_warnings?.available ? brief.student_warnings.items || [] : [];
    const drops =
      (warnItems.length
        ? warnItems
            .slice(0, 10)
            .map(
              s =>
                `[${s.level === 'high' ? '红' : '黄'}]${s.name}(${s.prev_rank ?? '?'}→${s.curr_rank ?? '?'}名,${(s.reasons || []).slice(0, 2).join('/')}${s.drop_subjects?.[0] ? ',' + s.drop_subjects[0].subject + '↓' + s.drop_subjects[0].drop : ''})`
            )
            .join('；')
        : (lists.drop_alerts || [])
            .slice(0, 8)
            .map(
              s =>
                `${s.name}(${s.prev_tier}→${s.curr_tier}${s.biggest_drop_subjects?.[0] ? ',' + s.biggest_drop_subjects[0].subject + '↓' + s.biggest_drop_subjects[0].drop : ''})`
            )
            .join('；')) || '无';
    const pWeak =
      (lists.persistent_weak || [])
        .slice(0, 8)
        .map(s => `${s.name}(${s.subject} ${s.hits}/${s.exams_checked}次)`)
        .join('；') || '无';
    const mentor =
      (lists.mentor_list || [])
        .slice(0, 12)
        .map(s => `${s.name}(#${s.rank}${s.weak?.[0] ? '·' + s.weak[0] : ''})`)
        .join('、') || '无';
    return `<section class="pm-mod pm-avoid">
      <div class="pm-mod-head"><h3>分层抓手与包干微名单</h3><span>现场点名认领，优先转化单科短板与中优层流失预警学生</span></div>
      <div class="pm-lists-grid">
        <div class="pm-list-item"><b>冲 ${e(hL)} 临界：</b>${e(fmtBorder(lists.borderline_high))}</div>
        <div class="pm-list-item"><b>保冲 ${e(mL)} 临界：</b>${e(fmtBorder(lists.borderline_main))}</div>
        <div class="pm-list-item"><b>中优层流失预警：</b>${e(drops)}</div>
        <div class="pm-list-item"><b>连续顽固偏科：</b>${e(pWeak)}</div>
        ${m.mentor_range ? `<div class="pm-list-item wide"><b>导师制名单（${m.mentor_range[0]}-${m.mentor_range[1]}名，共 ${(lists.mentor_list || []).length} 人）：</b>${e(mentor)}</div>` : ''}
      </div>
    </section>`;
  }

  function modM6HTML(brief, cfg) {
    const m = brief.meta;
    const isLeader = cfg.m6Variant !== 'teacher';
    const cols = isLeader
      ? brief.template_columns?.leader_top || [50, 100, 200, 300, 400, 500, 600, 700, 800]
      : brief.template_columns?.teacher_top || [200, 300, 400, 500, 600, 700, 800];
    const blocks = ['总分', ...(m.all_subjects || [])]
      .map(sub => {
        const rows = (brief.timeline || [])
          .map((tl, idx) => {
            const isLast = idx === brief.timeline.length - 1;
            const teacher = sub === '总分' ? tl.homeroom || '—' : tl.subjects?.[sub]?.teacher || '—';
            const topMap = sub === '总分' ? tl.top_total || {} : tl.subjects?.[sub]?.top || {};
            const hasSub = sub === '总分' || !!tl.subjects?.[sub];
            return `<tr class="${isLast ? 'row-latest' : ''}">
          <td class="c">${idx + 1}</td>
          <td>${e(tl.name)}</td>
          <td class="c">${e(teacher)}</td>
          ${cols.map(c => `<td class="num">${hasSub ? n(topMap[String(c)] ?? 0, 0) : ''}</td>`).join('')}
        </tr>`;
          })
          .join('');
        return `<div class="pm-avoid pm-sub-block">
        <div class="pm-sub-bar">${e(sub)}</div>
        <table class="pm-table pm-tight">
          <thead><tr><th class="c" style="width:24px">序</th><th>考试名称</th><th class="c" style="width:52px">${sub === '总分' ? '班主任' : '教师'}</th>${cols.map(c => `<th class="num">${c}</th>`).join('')}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
      })
      .join('');
    return `<section class="pm-mod">
      <div class="pm-mod-head"><h3>历次单科名次段纵向对比（${isLeader ? '领导版 50–800' : '教师版 200–800'}）</h3><span>粗框底纹为本场最新考试</span></div>
      ${blocks}
    </section>`;
  }

  function modM7HTML(brief, cfg) {
    const m = brief.meta;
    const ratioKey = cfg.m7Ratio || 'main';
    const pctNum =
      ratioKey === 'high' ? Math.round(m.high_ratio * 100) : ratioKey === 'mid30' ? 30 : Math.round(m.main_ratio * 100);
    const rateKey = ratioKey === 'high' ? 'high_rate' : ratioKey === 'mid30' ? 'mid30_rate' : 'main_rate';
    const concKey =
      ratioKey === 'high' ? 'high_conc_rate' : ratioKey === 'mid30' ? 'mid30_conc_rate' : 'main_conc_rate';
    const subs = brief.current_subject_matrix?.subjects || [];

    const tlRows = (brief.timeline || [])
      .map((tl, idx) => {
        const isLast = idx === brief.timeline.length - 1;
        const totRate = ratioKey === 'high' ? tl.high_rate : ratioKey === 'mid30' ? tl.mid30_rate : tl.main_rate;
        return `<tr class="${isLast ? 'row-latest' : ''}">
        <td>${e(tl.name)}</td>
        <td class="num">${pctText(totRate)}</td>
        ${subs
          .map(s => {
            const d = tl.subjects?.[s];
            return `<td class="num">${d ? `${n(d[rateKey], 0)}%/${n(d[concKey], 0)}%` : '—'}</td>`;
          })
          .join('')}
      </tr>`;
      })
      .join('');

    const matRows = (brief.current_subject_matrix?.rows || [])
      .map(
        row =>
          `<tr><td><b>${e(row[0])}</b></td>${row
            .slice(1)
            .map(v => `<td class="num">${v == null ? '—' : n(v, row[0] === '平均分' ? 1 : 0)}</td>`)
            .join('')}</tr>`
      )
      .join('');

    const weakRows = (brief.current_weak_summary || [])
      .map(
        w =>
          `<tr><td><b>前${w.cutoff}名</b></td>${subs.map(s => `<td class="num">${n(w.counts?.[s] ?? 0, 0)}</td>`).join('')}<td class="num"><b>${n(w.total, 0)}</b></td></tr>`
      )
      .join('');

    return `<section class="pm-mod">
      <div class="pm-mod-head"><h3>有效分达标集中率与薄弱科统计矩阵（前 ${pctNum}% 口径）</h3><span>单元格为「达标率 / 集中率」</span></div>
      <div class="pm-avoid pm-sub-block">
        <div class="pm-sub-bar">历次测试各科达标率 / 集中率</div>
        <table class="pm-table pm-tight">
          <thead><tr><th>考试名称</th><th class="num">总分达标</th>${subs.map(s => `<th class="num">${e(s)}</th>`).join('')}</tr></thead>
          <tbody>${tlRows}</tbody>
        </table>
      </div>
      <div class="pm-avoid pm-sub-block">
        <div class="pm-sub-bar">本次各科成绩与名次段分布</div>
        <table class="pm-table pm-tight">
          <thead><tr><th>指标</th>${subs.map(s => `<th class="num">${e(s)}</th>`).join('')}</tr></thead>
          <tbody>${matRows}</tbody>
        </table>
      </div>
      <div class="pm-avoid pm-sub-block">
        <div class="pm-sub-bar">本次第 ${n(m.weak_rank_index || 1, 0)} 薄弱学科人数分布</div>
        <table class="pm-table pm-tight">
          <thead><tr><th>总分范围</th>${subs.map(s => `<th class="num">${e(s)}</th>`).join('')}<th class="num">合计</th></tr></thead>
          <tbody>${weakRows}</tbody>
        </table>
      </div>
    </section>`;
  }

  function modM8HTML() {
    return `<section class="pm-mod pm-avoid">
      <div class="pm-mod-head"><h3>班情会纪要与包干签字</h3><span>现场记录整改措施、包干责任人与复盘时间</span></div>
      <div class="pm-notes-box">
        <div class="pm-note-line"><span>核心定性：</span></div>
        <div class="pm-note-line"><span>学科整改抓手：</span></div>
        <div class="pm-note-line"><span>重点生包干分工：</span></div>
        <div class="pm-note-line"><span>下次复盘节点与目标：</span></div>
        <div class="pm-sign-row">
          <span>年级/校领导签字：<u>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</u></span>
          <span>班主任签字：<u>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</u></span>
          <span>日期：<u>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</u></span>
        </div>
      </div>
    </section>`;
  }

  function renderClassPacket(brief, cfg) {
    const m = brief.meta;
    const enabledSet = new Set(cfg.enabled || []);
    const activeIds = (cfg.order || MODULES.map(x => x.id)).filter(id => enabledSet.has(id));
    const base = brief.student_comparison?.compare_exam;
    const isPureDesensitized = activeIds.length > 0 && activeIds.every(id => ['M9', 'M10', 'M8'].includes(id));
    const modHTML = activeIds
      .map((id, idx) => {
        if (id === 'M1') return modM1HTML(brief);
        if (id === 'M2') return modM2HTML(brief);
        if (id === 'M3') return modM3HTML(brief);
        if (id === 'M4') return modM4HTML(brief, cfg, idx === 0, idx < activeIds.length - 1);
        if (id === 'M5') return modM5HTML(brief);
        if (id === 'M6') return modM6HTML(brief, cfg);
        if (id === 'M7') return modM7HTML(brief, cfg);
        if (id === 'M8') return modM8HTML();
        if (id === 'M9' && window.LeaderLevels) return window.LeaderLevels.modM9HTML(brief);
        if (id === 'M10' && window.LeaderLevels) return window.LeaderLevels.modM10HTML(brief, cfg, idx === 0);
        return '';
      })
      .join('');

    return `<article class="pm-class-packet">
      <header class="pm-masthead">
        <div>
          <div class="pm-brand"><i></i>${isPureDesensitized ? '融侨学迹 · 教师学情分析册' : '融侨学迹 · 班情分析定制打印册'}</div>
          <h1>${e(m.grade)} · ${e(m.class)}班 ${isPureDesensitized ? '班情与教学帮扶报告' : '班情分析报告'}</h1>
        </div>
        <div class="pm-meta-right">
          <strong>${e(m.exam_name)}（${e(m.exam_date)}）</strong>
          <span>班主任：${e(m.homeroom || '未录入')} ｜ 对比基准：${e(base ? base.name : '暂无')} ｜ ${e(Z.versionLabel(m))}</span>
        </div>
      </header>
      ${Z.scopeNotice(m)}
      ${modHTML}
    </article>`;
  }

  function printModularBriefs(briefOrList, cfg) {
    const list = Array.isArray(briefOrList) ? briefOrList : [briefOrList];
    if (!list.length) return;
    const activeIds = (cfg.order || MODULES.map(x => x.id)).filter(id => (cfg.enabled || []).includes(id));
    if (!activeIds.length) {
      Z.notice('请至少勾选一个打印模块。', true);
      return;
    }
    const first = list[0].meta;
    const title =
      list.length > 1
        ? `${first.grade} · 全年级班情分析打印册（${list.length}班）`
        : `${first.grade} ${first.class}班 · 班情分析打印册（${first.exam_name}）`;

    const doc = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${e(title)}</title>
<style>${Z.designTokensCSS()}
  @page { size: A4 portrait; margin: 8mm 9mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "PingFang SC","Microsoft YaHei","Hiragino Sans GB",sans-serif; color: var(--control-dark-hover); background: var(--nav-active); font-size: 10px; line-height: 1.4; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .print-bar { position: sticky; top: 0; z-index: 30; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 20px; background: var(--print-control-dark-1); color: var(--ink-inverse); font-size: 13px; }
  .print-bar button { background: var(--primary); color: var(--ink-inverse); border: 0; border-radius: 6px; padding: 7px 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
  .print-bar button:hover { background: var(--primary-dark); }
  .print-canvas { padding: 18px 0 36px; display: flex; flex-direction: column; align-items: center; gap: 20px; }
  .pm-class-packet { width: 210mm; min-height: 297mm; background: var(--surface); padding: 8mm 9mm; box-shadow: 0 8px 28px rgb(var(--print-shadow-rgb) / .16); }
  .pm-masthead { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; border-bottom: 2px solid var(--primary); padding-bottom: 6px; margin-bottom: 10px; }
  .pm-brand { font-size: 9px; font-weight: 650; color: var(--primary); letter-spacing: 0.04em; display: flex; align-items: center; gap: 5px; }
  .pm-brand i { display: inline-block; width: 6px; height: 6px; border-radius: 2px; background: var(--primary); }
  .pm-masthead h1 { margin: 2px 0 0; font-size: 16.5px; color: var(--control-dark-hover); }
  .pm-meta-right { text-align: right; }
  .pm-meta-right strong { display: block; font-size: 11px; color: var(--print-control-dark-2); }
  .pm-meta-right span { font-size: 9px; color: var(--print-placeholder-7); }
  .pm-mod { margin-bottom: 10px; }
  .pm-avoid { break-inside: avoid; page-break-inside: avoid; }
  .pm-break-before { break-before: page; page-break-before: always; }
  .pm-break-after { break-after: page; page-break-after: always; }
  .pm-mod-head { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; margin-bottom: 5px; border-left: 3px solid var(--primary); padding-left: 7px; }
  .pm-mod-head h3 { margin: 0; font-size: 11.5px; color: var(--print-anchor-1); }
  .pm-mod-head span { font-size: 8.8px; color: var(--print-placeholder-3); }
  .pm-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 7px; }
  .pm-kpi { border: 1px solid var(--tpl-group-row); border-radius: 5px; padding: 5px 8px; background: var(--prompt-surface); }
  .pm-kpi.accent-green { background: var(--tier-a2-bg); border-color: var(--good-border); }
  .pm-kpi.accent-purple { background: var(--tier-b2-bg); border-color: var(--print-spotlight-link-2); }
  .pm-kpi small { display: block; font-size: 8.8px; color: var(--print-muted-2); }
  .pm-kpi strong { display: block; font-size: 13.5px; color: var(--control-dark-hover); margin: 1px 0; font-variant-numeric: tabular-nums; }
  .pm-kpi strong em { font-style: normal; font-size: 9.5px; font-weight: 550; color: var(--print-ink-secondary-4); }
  .pm-kpi span { display: block; font-size: 8.5px; color: var(--print-placeholder-3); }
  .pm-points { border: 1px solid var(--tpl-group-row); border-radius: 5px; background: var(--prompt-surface); padding: 6px 10px; }
  .pm-points-title { font-size: 9.5px; font-weight: 650; color: var(--print-tier-b2-ink-2); margin-bottom: 3px; }
  .pm-points ol { margin: 0; padding-left: 16px; font-size: 9.5px; line-height: 1.48; }
  .pm-table { width: 100%; border-collapse: collapse; font-size: 9.3px; }
  .pm-table thead { display: table-header-group; }
  .pm-table th, .pm-table td { border: 1px solid var(--tpl-group-row); padding: 3px 5px; text-align: left; }
  .pm-table th { background: var(--primary-soft); color: var(--print-anchor-2); font-weight: 650; }
  .pm-table .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .pm-table .c { text-align: center; }
  .pm-table small { font-size: 8.2px; color: var(--print-placeholder-2); }
  .pm-comp-table { font-size: var(--m4-fs, 12px); line-height: 1.28; }
  .pm-comp-table th, .pm-comp-table td { padding: var(--m4-py, 3.5px) 7px; }
  .pm-comp-table .nm-cell { white-space: nowrap; }
  .pm-omit-note { margin: 4px 0 0; font-size: 9px; color: var(--print-muted-2); }
  .pm-m10-table { font-size: 8.1px; line-height: 1.18; table-layout: auto; }
  .pm-m10-table th, .pm-m10-table td { padding: 1.8px 3.5px; }
  .pm-m10-table.is-ultra-dense { font-size: 7.5px; line-height: 1.14; }
  .pm-m10-table.is-ultra-dense th, .pm-m10-table.is-ultra-dense td { padding: 1.35px 3px; }
  .pm-m10-table .nw { white-space: nowrap; }
  .pm-m10-table tbody tr:nth-child(even) { background: var(--prompt-surface); }
  .pm-m10-table tr.row-alert { background: var(--heat-low); }
  .pm-m10-table tr.row-good { background: var(--good-bg); }
  .pm-comp-table .wk-cell { font-variant-numeric: tabular-nums; }
  .pm-comp-table .wk-item { white-space: nowrap; }
  .pm-comp-table .wk-item small { font-size: var(--m4-sm, 10.5px); color: var(--print-ink-secondary-6); font-weight: 400; }
  .pm-comp-table .wk-sep { color: var(--print-diverge-neg-3); }
  .pm-comp-table tbody tr:nth-child(even) { background: var(--prompt-surface); }
  .pm-comp-table tr.row-alert { background: var(--heat-low); }
  .pm-comp-table tr.row-good { background: var(--good-bg); }
  .pm-comp-table tr.pm-cut-row td { padding: 2px 6px !important; background: var(--surface) !important; border-left: 1px solid var(--tpl-group-row); border-right: 1px solid var(--tpl-group-row); }
  .pm-comp-table tr.pm-cut-row.is-high td { border-top: 2px solid var(--tier-a1); border-bottom: 1px solid var(--tpl-group-row); background: var(--tier-a2-bg) !important; }
  .pm-comp-table tr.pm-cut-row.is-main td { border-top: 2px dashed var(--primary-dark); border-bottom: 1px solid var(--tpl-group-row); background: var(--tier-b2-bg) !important; }
  .pm-cut-line { display: flex; align-items: center; justify-content: center; gap: 6px; }
  .pm-cut-badge { display: inline-block; font-size: var(--m4-cut, 10px); font-weight: 700; letter-spacing: 0.02em; padding: 1px 10px; border-radius: 99px; }
  .pm-cut-badge.is-high { color: var(--tier-a1-ink); background: var(--tier-a1-bg); border: 1px solid var(--print-tier-a2-1); }
  .pm-cut-badge.is-main { color: var(--print-primary-dark-2); background: var(--tpl-group-row); border: 1px solid var(--tier-b2); }
  .pm-tier-chip { display: inline-block; font-size: 8px; font-weight: 650; padding: 0 3.5px; border-radius: 3px; vertical-align: middle; margin-left: 3px; }
  .pm-tier-chip.is-high { background: var(--tier-a1-bg); color: var(--tier-a1-ink); border: 1px solid var(--print-good-border-1); }
  .pm-tier-chip.is-main { background: var(--heat-lead); color: var(--print-primary-dark-4); border: 1px solid var(--print-tier-b2-3); }
  .pm-tight { font-size: 8.5px; }
  .pm-tight th, .pm-tight td { padding: 2.2px 3.8px; }
  .row-latest td { background: var(--tier-b2-bg) !important; font-weight: 650; border-top: 1.4px solid var(--primary); border-bottom: 1.4px solid var(--primary); }
  .g-up { color: var(--good); }
  .g-dn { color: var(--print-danger-2); }
  .is-bold { font-weight: 700; text-decoration: underline; }
  .pm-tag { display: inline-block; padding: 0.5px 4px; border-radius: 3px; font-size: 8.2px; border: 1px solid var(--tpl-group-row); }
  .pm-tag.t-good { background: var(--tier-a2-bg); color: var(--good); border-color: var(--print-good-border-2); }
  .pm-tag.t-warn { background: var(--warn-bg); color: var(--print-warn-2); border-color: var(--warn-border); }
  .pm-tag.t-alert { background: var(--danger-bg); color: var(--print-danger-1); border-color: var(--print-danger-border-1); font-weight: 650; }
  .pm-m3-grid { display: grid; grid-template-columns: 1.35fr 1fr; gap: 8px; align-items: stretch; }
  .pm-chart-frame { border: 1px solid var(--tpl-group-row); border-radius: 5px; padding: 4px 6px; background: var(--prompt-surface); }
  .pm-flow-grid { display: grid; gap: 6px; height: 100%; }
  .pm-flow-card { border: 1px solid var(--tpl-group-row); border-radius: 5px; padding: 6px 9px; background: var(--prompt-surface); display: flex; flex-direction: column; justify-content: center; }
  .pm-flow-card small { font-size: 8.5px; color: var(--print-muted-5); }
  .pm-flow-card strong { font-size: 14px; color: var(--print-primary-dark-3); margin: 1px 0; }
  .pm-flow-card span { font-size: 8.5px; color: var(--print-ink-secondary-3); }
  .pm-lists-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .pm-list-item { border: 1px solid var(--tpl-group-row); border-radius: 5px; padding: 5px 8px; background: var(--prompt-surface); font-size: 8.8px; line-height: 1.45; }
  .pm-list-item.wide { grid-column: 1 / -1; }
  .pm-sub-block { margin-bottom: 6px; }
  .pm-sub-bar { background: var(--heat-lead); color: var(--print-anchor-1); font-weight: 650; font-size: 9px; padding: 2.5px 7px; border: 1px solid var(--tpl-group-row); border-bottom: 0; }
  .pm-lvl-grid { display: grid; gap: 5px; margin-bottom: 5px; }
  .pm-lvl-box { border: 1px solid var(--tpl-group-row); border-radius: 5px; padding: 4px 6px; background: var(--prompt-surface); text-align: center; }
  .pm-lvl-box small { display: block; font-size: 8px; color: var(--print-muted-3); }
  .pm-lvl-box strong { display: block; font-size: 11.5px; color: var(--print-control-dark-6); margin: 1px 0; }
  .pm-lvl-box strong em { font-style: normal; font-size: 8.5px; font-weight: 500; color: var(--print-ink-secondary-3); }
  .pm-lvl-box span { display: block; font-size: 8px; color: var(--print-placeholder-8); }
  .pm-flow-bar { border: 1px solid var(--tpl-group-row); border-radius: 4px; background: var(--prompt-surface); padding: 4px 8px; font-size: 8.8px; color: var(--print-control-dark-9); }
  .pm-notes-box { border: 1px solid var(--print-tpl-group-row-2); border-radius: 5px; padding: 8px 11px; background: var(--surface); }
  .pm-note-line { border-bottom: 1px dashed var(--print-diverge-axis-1); min-height: 22px; padding-top: 4px; font-size: 9.2px; color: var(--print-ink-secondary-2); }
  .pm-sign-row { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; font-size: 9.2px; color: var(--print-ink-secondary-2); }
  .pm-empty { padding: 12px; text-align: center; color: var(--print-placeholder-5); border: 1px dashed var(--tpl-group-row); border-radius: 5px; font-size: 9px; }
  .pm-table tr.row-alert td:first-child { border-left: 2.5px solid var(--print-ink-1); }
  .pm-badge.alert { border: 1px solid var(--print-heat-low-ink-1); font-weight: 700; }
  .pm-badge.warn { border: 1px dashed var(--print-warn-1); font-weight: 650; }
  .print-bar-actions { display: flex; align-items: center; gap: 14px; }
  .bw-toggle { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--tpl-group-row); cursor: pointer; user-select: none; }
  body.bw-preview .print-canvas { filter: grayscale(100%) contrast(1.08); }
  @media print {
    body { background: var(--surface); }
    .print-bar { display: none; }
    .print-canvas { padding: 0; gap: 0; display: block; filter: none !important; }
    .pm-class-packet { width: auto; min-height: 0; padding: 0; box-shadow: none; page-break-after: always; break-after: page; }
    .pm-class-packet:last-child { page-break-after: auto; break-after: auto; }
  }
</style></head>
<body>
  <div class="print-bar">
    <span>${e(title)} · 已选模块：${activeIds.join(' · ')}</span>
    <div class="print-bar-actions">
      <label class="bw-toggle"><input type="checkbox" onchange="document.body.classList.toggle('bw-preview',this.checked)">黑白打印预览</label>
      <button type="button" onclick="window.print()">打印 / 另存为 PDF</button>
    </div>
  </div>
  <div class="print-canvas">${list.map(b => renderClassPacket(b, cfg)).join('')}</div>
  <script>
    (function fitM4OnePage() {
      const mmProbe = document.createElement('div');
      mmProbe.style.cssText = 'position:fixed;visibility:hidden;height:273mm;width:1px;';
      document.body.appendChild(mmProbe);
      const pageMaxPx = mmProbe.getBoundingClientRect().height || 1030;
      mmProbe.remove();

      const apply = (sec, fs, py) => {
        sec.style.setProperty('--m4-fs', fs.toFixed(2) + 'px');
        sec.style.setProperty('--m4-py', py.toFixed(2) + 'px');
        sec.style.setProperty('--m4-sm', Math.max(6.8, fs - 1.2).toFixed(2) + 'px');
        sec.style.setProperty('--m4-cut', Math.max(7.6, fs - 1.4).toFixed(2) + 'px');
      };

      const run = () => {
        document.querySelectorAll('.pm-m4').forEach(sec => {
          const packet = sec.closest('.pm-class-packet');
          const mast = sec.dataset.m4First === '1' ? packet?.querySelector('.pm-masthead') : null;
          const mastH = mast ? (mast.getBoundingClientRect().height + 12) : 0;
          const limit = Math.max(600, pageMaxPx - mastH);
          let fs = parseFloat(sec.style.getPropertyValue('--m4-fs')) || 12;
          let py = parseFloat(sec.style.getPropertyValue('--m4-py')) || 3.5;

          // Grow gently if plenty of room so smaller classes get maximum legible font
          let guard = 0;
          while (sec.getBoundingClientRect().height < limit * 0.90 && fs < 14.8 && guard < 24) {
            const nextFs = Math.min(14.8, fs + 0.35);
            const nextPy = Math.min(6.8, py + 0.22);
            apply(sec, nextFs, nextPy);
            if (sec.getBoundingClientRect().height > limit) {
              apply(sec, fs, py);
              break;
            }
            fs = nextFs;
            py = nextPy;
            guard++;
          }

          // Shrink strictly until guaranteed <= 1 A4 page even for 55+ students
          guard = 0;
          while (sec.getBoundingClientRect().height > limit && (fs > 7.2 || py > 0.6) && guard < 45) {
            if (py > 1.2) py = Math.max(0.6, py - 0.35);
            else fs = Math.max(7.2, fs - 0.3);
            apply(sec, fs, py);
            guard++;
          }
        });
      };

      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
      else run();
      window.addEventListener('beforeprint', run);
    })();
  </script>
</body></html>`;

    Z.openPrintDocument(doc, 'width=980,height=880');
  }

  function printSingleComparison(brief, filterMode = 'all', sortMode = 'rank') {
    const cfg = {
      ...defaultConfig(),
      enabled: ['M4'],
      order: ['M4'],
      m4Filter: filterMode,
      m4Sort: sortMode,
      m4PageBreak: false,
    };
    printModularBriefs([brief], cfg);
  }

  function printSingleLevers(brief, filterMode = 'all', sortMode = 'surname') {
    printModularBriefs([brief], {
      ...defaultConfig(),
      enabled: ['M10'],
      order: ['M10'],
      m10Filter: filterMode,
      m10Sort: sortMode,
      m10PageBreak: false,
      m10IncludeGroups: false,
    });
  }

  function printTeacherSafePacket(brief) {
    printModularBriefs([brief], { ...defaultConfig(), ...PRESETS.teacher_safe, scope: 'current' });
  }

  function isDeclineFocusClass(brief) {
    const vs = brief?.vs_prev;
    if (!vs?.available) return false;
    const vCode = vs.verdict?.code || '';
    const eeLv = vs.current_elite_cohort?.alert_level || '';
    const highWarn = brief?.student_warnings?.high_count || 0;
    return (
      vCode === 'strong_down' ||
      vCode === 'down' ||
      vCode === 'mixed' ||
      eeLv === 'high' ||
      eeLv === 'warn' ||
      highWarn >= 2
    );
  }

  function mergeClassDeclineStudents(brief) {
    const map = new Map();
    const hL = brief.headline?.high?.label || '前20%';
    const mL = brief.headline?.main?.label || '前40%';
    const wItems = brief.student_warnings?.available ? brief.student_warnings.items || [] : [];
    wItems.forEach(s => {
      map.set(s.id, {
        id: s.id,
        name: s.name,
        tag: s.level === 'high' ? '红色重点' : '黄色关注',
        tagCls: s.level === 'high' ? 'dp-tag-alert' : 'dp-tag-warn',
        priority: s.level === 'high' ? 0 : 3,
        prev_level: s.prev_level,
        curr_level: s.curr_level,
        prev_rank: s.prev_rank,
        curr_rank: s.curr_rank,
        rank_drop: s.rank_drop || 0,
        reasons: [...(s.reasons || [])],
        drop_subjects: s.drop_subjects || [],
        action_hint: s.action_hint || '',
      });
    });
    const ee = brief.vs_prev?.current_elite_cohort;
    const addCohort = (list, label, prio, skipIfLabel = '') => {
      (list || []).forEach(s => {
        const prev = map.get(s.id);
        const cohortTag = `原${label}下滑`;
        if (prev) {
          const hasHigher = skipIfLabel && prev.reasons.some(r => r.includes(skipIfLabel));
          if (!hasHigher && !prev.reasons.some(r => r.includes(label)) && !prev.reasons.includes(cohortTag)) {
            prev.reasons.unshift(cohortTag);
          }
          if (prio < prev.priority) prev.priority = prio;
          if (!prev.drop_subjects.length && s.drop_subjects?.length) prev.drop_subjects = s.drop_subjects;
        } else {
          map.set(s.id, {
            id: s.id,
            name: s.name,
            tag: cohortTag,
            tagCls: prio === 1 ? 'dp-tag-alert' : 'dp-tag-warn',
            priority: prio,
            prev_level: s.prev_level,
            curr_level: s.curr_level,
            prev_rank: s.prev_rank,
            curr_rank: s.curr_rank,
            rank_drop: s.rank_drop || 0,
            reasons: [s.dropped_out ? `掉出${label}` : `${cohortTag}(退${s.rank_drop}名)`],
            drop_subjects: s.drop_subjects || [],
            action_hint: s.drop_subjects?.[0] ? `关注${s.drop_subjects[0].subject}失分复盘` : '关注状态波动与薄弱环节',
          });
        }
      });
    };
    addCohort(ee?.high?.declining_students, hL, 1);
    addCohort(ee?.main?.declining_students, mL, 2, hL);
    return [...map.values()].sort(
      (a, b) =>
        a.priority - b.priority ||
        (b.rank_drop || 0) - (a.rank_drop || 0) ||
        (a.curr_rank || 999999) - (b.curr_rank || 999999)
    );
  }

  function declineDeltaSpan(val, digits = 0, unit = '', invert = false) {
    if (val == null) return '<span class="dp-muted">—</span>';
    if (val === 0) return `<span class="dp-muted">0${e(unit)}</span>`;
    const good = invert ? val < 0 : val > 0;
    return `<span class="${good ? 'dp-pos' : 'dp-neg'}">${signed(val, digits, unit)}</span>`;
  }

  function declineSummaryPageHTML(briefs) {
    const first = briefs[0];
    const m = first.meta;
    const baseName = first.vs_prev?.compare_exam?.name || '上一场考试';
    const hL = first.headline?.high?.label || '前20%';
    const mL = first.headline?.main?.label || '前40%';

    const classDeclines = briefs
      .filter(b => b.vs_prev?.available)
      .slice()
      .sort(
        (a, b) =>
          (a.vs_prev.verdict?.score ?? 0) - (b.vs_prev.verdict?.score ?? 0) ||
          (a.vs_prev.mean?.delta_mean_diff ?? 0) - (b.vs_prev.mean?.delta_mean_diff ?? 0)
      );
    const downClasses = classDeclines.filter(
      b =>
        ['strong_down', 'down', 'mixed'].includes(b.vs_prev.verdict?.code) ||
        (b.vs_prev.mean?.delta_mean_diff ?? 0) <= -2
    );
    const shownDown = downClasses.length ? downClasses : classDeclines.slice(0, 8);

    const tierPick = (b, idx) => (b.total_tiers?.rows || [])[idx];
    const downRows = shownDown
      .map(b => {
        const vs = b.vs_prev;
        const v = vs.verdict;
        const tA1 = tierPick(b, 0),
          tA2 = tierPick(b, 1),
          tB1 = tierPick(b, 2);
        const vCls =
          v.tone === 'alert'
            ? 'dp-tag-alert'
            : v.tone === 'warn'
              ? 'dp-tag-warn'
              : v.tone === 'good'
                ? 'dp-tag-good'
                : 'dp-tag-flat';
        const rk =
          vs.mean.class_rank_prev && vs.mean.class_rank_curr
            ? `第${vs.mean.class_rank_prev}→${vs.mean.class_rank_curr}`
            : '—';
        const fallSubs =
          (vs.falling_subjects || []).map(s => `${s.subject}(${signed(s.delta_mean_diff, 1)})`).join('、') || '—';
        return `<tr>
          <td><b>${e(b.meta.class)}班</b></td>
          <td class="c">${e(b.meta.homeroom || '—')}</td>
          <td class="c"><span class="dp-tag ${vCls}">${e(v.label)}</span></td>
          <td class="num">${declineDeltaSpan(vs.mean.delta_mean_diff, 1, '分')} <small>(${e(rk)})</small></td>
          <td class="num">${declineDeltaSpan(tA1?.delta_cum_count, 0)} / ${declineDeltaSpan(tA2?.delta_cum_count, 0)} / ${declineDeltaSpan(tB1?.delta_cum_count, 0)}</td>
          <td class="num">${declineDeltaSpan(vs.high.delta_count, 0)} / ${declineDeltaSpan(vs.main.delta_count, 0)}</td>
          <td class="num">${declineDeltaSpan(vs.bottom20.delta_count, 0, '人', true)}</td>
          <td>${e(fallSubs)}</td>
        </tr>`;
      })
      .join('');

    const ee = first.vs_prev?.elite_erosion;
    const eeRowsList = ee?.available
      ? ee.alert_classes?.length
        ? ee.alert_classes
        : (ee.classes || []).slice(0, 8)
      : [];
    const fmtCohort = st => {
      if (!st?.prev_count) return '—';
      const avg = st.avg_rank_change;
      const avgHtml =
        avg == null
          ? ''
          : `<span class="${avg < 0 ? 'dp-neg' : 'dp-pos'}">${avg < 0 ? `均退${n(Math.abs(avg), 1)}` : `均进+${n(avg, 1)}`}</span>`;
      return `${st.declined_count}/${st.prev_count}(${n(st.declined_rate, 0)}%) · ${avgHtml} · 掉${st.drop_out_count}`;
    };
    const eeRows = eeRowsList
      .map(c => {
        const bCls =
          c.alert_level === 'high' ? 'dp-tag-alert' : c.alert_level === 'warn' ? 'dp-tag-warn' : 'dp-tag-flat';
        const subs = (c.top_drop_subjects || []).map(s => `${s.subject}(${s.count})`).join('、') || '—';
        const stus =
          (c.worst_students || [])
            .slice(0, 3)
            .map(s => `${s.name}(↓${n(s.rank_drop, 0)})`)
            .join('、') || '—';
        return `<tr>
          <td class="c"><span class="dp-tag ${bCls}">${e(c.alert_label)}</span></td>
          <td><b>${e(c.class)}班</b></td>
          <td>${fmtCohort(c.high)}</td>
          <td>${fmtCohort(c.main)}</td>
          <td>${e(subs)}</td>
          <td>${e(stus)}</td>
        </tr>`;
      })
      .join('');

    return `<section class="dp-page dp-summary-page" data-focus-class="1">
      <header class="dp-head">
        <div>
          <div class="dp-brand"><span></span>融侨学迹 · 全年级下滑与优生预警专报（总览页）</div>
          <h1>${e(m.grade)} 较上次总体下滑与优生薄弱班级汇总</h1>
        </div>
        <div class="dp-head-meta">
          <strong>${e(m.exam_name)}（${e(m.exam_date)}）</strong>
          <small>对比基准：${e(baseName)} ｜ 共 ${briefs.length} 个班 · 重点下滑/预警 ${briefs.filter(isDeclineFocusClass).length} 个班</small>
        </div>
      </header>
      ${Z.scopeNotice(m)}

      <div class="dp-sec-title">一、总体较上次下滑班级一览（按综合走势从弱到强排序）</div>
      <table class="dp-table">
        <thead><tr>
          <th style="width:42px">班级</th><th class="c" style="width:54px">班主任</th><th class="c" style="width:76px">整体定性</th>
          <th class="num" style="width:94px">离均差(排位)</th><th class="num" style="width:92px">A1/A2/B1累计</th>
          <th class="num" style="width:74px">${e(hL)}/${e(mL)}</th><th class="num" style="width:52px">后20%</th><th>下滑明显学科</th>
        </tr></thead>
        <tbody>${downRows || '<tr><td colspan="8" class="c dp-muted">暂无可对比的历史考试数据</td></tr>'}</tbody>
      </table>

      <div class="dp-sec-title">二、上次${e(hL)} / ${e(mL)}优生普遍下滑（优生薄弱）班级排查</div>
      <table class="dp-table">
        <thead><tr>
          <th class="c" style="width:76px">预警级别</th><th style="width:42px">班级</th>
          <th>上次${e(hL)}优生（降/总 · 均变 · 掉线）</th><th>上次${e(mL)}优生（降/总 · 均变 · 掉线）</th>
          <th style="width:100px">主要拖累学科</th><th>典型退步优生</th>
        </tr></thead>
        <tbody>${eeRows || '<tr><td colspan="6" class="c dp-muted">暂无跨次实名匹配的优生追踪数据</td></tr>'}</tbody>
      </table>

      <div class="dp-note-box">
        <b>说明：</b>后续每班独立占 1 页 A4，呈现该班总体较上次升降（含初三总分六档 A1前18% / A2前30% / B1前55% / B2前80% / C1前90% / C2后10% 累计增减）、学科升降对照及本次下滑优生与预警学生明细，可直接分发给班主任与教研组长逐班约谈。
      </div>
      <footer class="dp-foot"><span>${e(m.grade)} · ${e(m.exam_name)} · 对比基准：${e(baseName)}</span><span>${e(Z.versionLabel(m))} · 全年级总览页</span></footer>
    </section>`;
  }

  function declineClassPageHTML(brief) {
    const m = brief.meta;
    const vs = brief.vs_prev;
    const hL = brief.headline?.high?.label || '前20%';
    const mL = brief.headline?.main?.label || '前40%';
    const baseName = vs?.compare_exam?.name || '暂无历史对比';
    const focus = isDeclineFocusClass(brief);
    const v = vs?.available
      ? vs.verdict
      : { label: '单场考试', tone: 'neutral', summary_text: vs?.reason || '暂无上一次考试对比' };
    const ee = vs?.current_elite_cohort;
    const vCls =
      v.tone === 'alert'
        ? 'dp-tag-alert'
        : v.tone === 'warn'
          ? 'dp-tag-warn'
          : v.tone === 'good'
            ? 'dp-tag-good'
            : 'dp-tag-flat';
    const eeBadge =
      ee?.alert_level === 'high'
        ? '<span class="dp-tag dp-tag-alert">优生普遍下滑</span>'
        : ee?.alert_level === 'warn'
          ? '<span class="dp-tag dp-tag-warn">优生偏弱关注</span>'
          : '';

    const kpiStrip = vs?.available
      ? `<div class="dp-kpis">
        <div><small>${e(hL)}尖优变化</small><b>${declineDeltaSpan(vs.high.delta_count, 0, '人')} <em>${signed(vs.high.delta_rate, 1, '%')}</em></b><span>${n(vs.high.prev_count, 0)} → ${n(vs.high.curr_count, 0)}人</span></div>
        <div><small>${e(mL)}基本盘变化</small><b>${declineDeltaSpan(vs.main.delta_count, 0, '人')} <em>${signed(vs.main.delta_rate, 1, '%')}</em></b><span>${n(vs.main.prev_count, 0)} → ${n(vs.main.curr_count, 0)}人</span></div>
        <div><small>总分离均差(排难度)</small><b>${declineDeltaSpan(vs.mean.delta_mean_diff, 1, '分')}</b><span>班均第${vs.mean.class_rank_prev ?? '—'}→第${vs.mean.class_rank_curr ?? '—'}名</span></div>
        <div><small>后20%尾部人数</small><b>${declineDeltaSpan(vs.bottom20.delta_count, 0, '人', true)}</b><span>${n(vs.bottom20.prev_count, 0)} → ${n(vs.bottom20.curr_count, 0)}人</span></div>
        <div><small>原${e(mL)}优生走势</small><b>${ee?.main?.prev_count ? `<span class="${(ee.main.avg_rank_change || 0) < 0 ? 'dp-neg' : 'dp-pos'}">${ee.main.declined_count}/${ee.main.prev_count}降</span>` : '—'}</b><span>${ee?.main?.prev_count ? `均变${signed(ee.main.avg_rank_change, 1)} · 掉线${ee.main.drop_out_count}` : '无匹配'}</span></div>
      </div>`
      : '';

    const tRows = brief.total_tiers?.rows || [];
    const tierStrip = tRows.length
      ? `<div class="dp-tiers">${tRows
          .map(t => {
            const isLast = t.cum_pct >= 99.9;
            const cnt = isLast ? t.count : t.cum_count;
            const rate = isLast ? t.rate : t.cum_rate;
            const dVal = isLast ? t.delta_count : t.delta_cum_count;
            return `<div><small>${e(t.level)} · ${isLast ? '后10%' : `前${n(t.cum_pct, 0)}%`}</small><b>${n(cnt, 0)}人 <em>${pctText(rate)}</em></b><span>${dVal != null ? `较上次 ${declineDeltaSpan(dVal, 0, '人', isLast)}` : `本档${n(t.count, 0)}人`}</span></div>`;
          })
          .join('')}</div>`
      : '';

    const subRows = (brief.subject_diagnosis || [])
      .map(s => {
        const tCls =
          s.mismatch_tone === 'alert'
            ? 'dp-tag-alert'
            : s.mismatch_tone === 'warn'
              ? 'dp-tag-warn'
              : s.mismatch_tone === 'good'
                ? 'dp-tag-good'
                : 'dp-tag-flat';
        return `<tr>
          <td><b>${e(s.subject)}</b></td>
          <td class="c">${e(s.teacher || '—')}</td>
          <td class="num">${n(s.mean)} <small>(${signed(s.mean_diff, 1)})</small></td>
          <td class="num">${declineDeltaSpan(s.delta_prev_mean_diff, 1, '分')}</td>
          <td class="num">${declineDeltaSpan(s.delta_prev_high_count, 0)} / ${declineDeltaSpan(s.delta_prev_main_count, 0)}</td>
          <td class="num">${n(s.high.achievers, 0)} (${signed(s.high.gap, 0)}) / ${n(s.main.achievers, 0)} (${signed(s.main.gap, 0)})</td>
          <td class="c"><span class="dp-tag ${tCls}">${e(s.mismatch_label)}</span></td>
        </tr>`;
      })
      .join('');

    const allDeclining = mergeClassDeclineStudents(brief);
    const shownStu = allDeclining.slice(0, 22);
    const omitted = Math.max(0, allDeclining.length - shownStu.length);
    const stuRows = shownStu.length
      ? shownStu
          .map(s => {
            const lvl = s.prev_level && s.curr_level ? `${e(s.prev_level)}→${e(s.curr_level)}` : e(s.curr_level || '—');
            const subs = (s.drop_subjects || []).map(d => `${d.subject}↓${d.drop}`).join('、') || '—';
            const reasons = (s.reasons || []).slice(0, 3).join(' · ');
            return `<tr>
              <td class="c"><span class="dp-tag ${s.tagCls}">${e(s.tag)}</span></td>
              <td><b>${e(s.name)}</b></td>
              <td class="c">${lvl}</td>
              <td class="num">${n(s.prev_rank, 0)}→<b>${n(s.curr_rank, 0)}</b></td>
              <td class="num dp-neg">${s.rank_drop > 0 ? `↓${n(s.rank_drop, 0)}` : '—'}</td>
              <td>${e(reasons)}</td>
              <td class="dp-neg">${e(subs)}</td>
              <td>${e(s.action_hint)}</td>
            </tr>`;
          })
          .join('')
      : '<tr><td colspan="8" class="c dp-pos">本班较上次无明显下滑优生或红/黄预警学生，整体走势稳健。</td></tr>';

    return `<section class="dp-page dp-class-page" data-focus-class="${focus ? '1' : '0'}">
      <header class="dp-head">
        <div>
          <div class="dp-brand"><span></span>融侨学迹 · 较上次下滑与优生预警专报</div>
          <h1>${e(m.grade)} · ${e(m.class)}班 <span class="dp-tag ${vCls}">${e(v.label)}</span> ${eeBadge}</h1>
        </div>
        <div class="dp-head-meta">
          <strong>${e(m.exam_name)}（${e(m.exam_date)}）</strong>
          <small>对比：${e(baseName)} ｜ 班主任：${e(m.homeroom || '未录入')} ｜ 实考 ${n(brief.headline.participants, 0)} 人</small>
        </div>
      </header>
      ${Z.scopeNotice(m)}

      <div class="dp-verdict-line"><b>总体定调：</b>${e(v.summary_text)}</div>
      ${kpiStrip}
      ${tierStrip}

      <div class="dp-sec-title">一、分学科较上次变化与双线贡献</div>
      <table class="dp-table dp-sub-table">
        <thead><tr>
          <th style="width:42px">学科</th><th class="c" style="width:52px">教师</th>
          <th class="num" style="width:74px">均分(离均)</th><th class="num" style="width:66px">较上次离均</th>
          <th class="num" style="width:72px">较上次${e(hL)}/${e(mL)}</th><th class="num">${e(hL)}(差) / ${e(mL)}(差)</th>
          <th class="c" style="width:78px">双线诊断</th>
        </tr></thead>
        <tbody>${subRows}</tbody>
      </table>

      <div class="dp-sec-title">二、本次下滑优生与重点预警学生明细（共 ${allDeclining.length} 人${omitted ? `，本页列前 ${shownStu.length} 人` : ''}）</div>
      <table class="dp-table dp-stu-table">
        <thead><tr>
          <th class="c" style="width:62px">级别/来源</th><th style="width:52px">姓名</th><th class="c" style="width:52px">总分档</th>
          <th class="num" style="width:64px">上→本次</th><th class="num" style="width:38px">退步</th>
          <th>预警原因</th><th style="width:94px">骤降学科</th><th>约谈跟进建议</th>
        </tr></thead>
        <tbody>${stuRows}</tbody>
      </table>
      ${omitted ? `<div class="dp-omit">注：另有 ${omitted} 名轻度波动学生未在本页展开，以保证每班 1 页 A4 清晰排版。</div>` : ''}

      <div class="dp-notes">
        <div class="dp-note-row"><span>约谈原因与整改措施：</span></div>
        <div class="dp-sign-row"><span>参会领导：______________</span><span>班主任：______________</span><span>复盘节点：____/____</span></div>
      </div>
      <footer class="dp-foot"><span>${e(m.grade)} · ${e(m.class)}班 · 对比：${e(baseName)}</span><span>${e(Z.versionLabel(m))} · 融侨学迹</span></footer>
    </section>`;
  }

  function printDeclineReport(briefs, opts = {}) {
    const list = (Array.isArray(briefs) ? briefs : [briefs]).filter(Boolean);
    if (!list.length) return;
    const singleClass = Boolean(opts.singleClass) || list.length === 1;
    const focusCount = list.filter(isDeclineFocusClass).length;
    const defaultFocusOnly = !singleClass && opts.defaultFocusOnly !== false && focusCount > 0;
    const first = list[0];
    const title = singleClass
      ? `${first.meta.grade} ${first.meta.class}班 较上次下滑与优生预警页`
      : `${first.meta.grade} 较上次下滑与优生预警专报`;

    const summaryHTML = singleClass ? '' : declineSummaryPageHTML(list);
    const classPagesHTML = list
      .slice()
      .sort((a, b) => {
        const fa = isDeclineFocusClass(a) ? 0 : 1;
        const fb = isDeclineFocusClass(b) ? 0 : 1;
        if (fa !== fb) return fa - fb;
        return (a.vs_prev?.verdict?.score ?? 0) - (b.vs_prev?.verdict?.score ?? 0);
      })
      .map(declineClassPageHTML)
      .join('');

    const doc = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${e(title)} · 融侨学迹</title><style>${Z.designTokensCSS()}
      *{box-sizing:border-box}
      body{margin:0;background:var(--nav-active);color:var(--control-dark-hover);font:10px/1.38 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .controls{position:sticky;top:0;z-index:40;background:var(--surface);padding:9px 20px;border-bottom:1px solid var(--line-strong);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;box-shadow:0 2px 10px rgb(var(--shadow-deep-rgb) / .06)}
      .controls-left{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
      .controls button{font:inherit;padding:6px 14px;border:1px solid var(--primary);border-radius:6px;background:var(--primary);color:var(--ink-inverse);cursor:pointer;font-weight:650;font-size:12px}
      .controls button:hover{background:var(--primary-dark)}
      .controls label{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--ink-secondary);cursor:pointer;user-select:none}
      .controls small{color:var(--print-placeholder-1);font-size:11.5px}
      .pages{padding:16px;display:grid;gap:16px;justify-items:center}
      .dp-page{width:194mm;max-width:100%;background:var(--surface);padding:8mm 9mm;border-radius:4px;box-shadow:0 4px 18px rgb(var(--shadow-deep-rgb) / .10);break-before:page;page-break-before:always;--dp-fs:9.4px;--dp-py:2.5px}
      .dp-page:first-of-type{break-before:auto;page-break-before:auto}
      body.focus-only .dp-class-page[data-focus-class="0"]{display:none}
      body.bw-preview .pages{filter:grayscale(100%) contrast(1.08)}
      .dp-head{display:flex;justify-content:space-between;align-items:flex-end;gap:10px;padding-bottom:5px;margin-bottom:6px;border-bottom:2px solid var(--primary-dark)}
      .dp-brand{display:inline-flex;align-items:center;gap:5px;font-size:9px;font-weight:700;color:var(--primary);margin-bottom:2px}
      .dp-brand span{display:inline-block;width:6px;height:6px;border-radius:2px;background:var(--primary)}
      .dp-head h1{margin:0;font-size:15.5px;line-height:1.25;color:var(--control-dark-hover);display:flex;align-items:center;gap:6px;flex-wrap:wrap}
      .dp-head-meta{text-align:right;font-size:9.2px;color:var(--print-muted-1);line-height:1.4}
      .dp-head-meta strong{display:block;font-size:10.5px;color:var(--primary-dark)}
      .dp-verdict-line{padding:5px 8px;border-radius:4px;background:var(--surface-tint);border:1px solid var(--tpl-group-row);border-left:3px solid var(--primary);font-size:9.8px;margin-bottom:6px}
      .dp-kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px;margin-bottom:5px}
      .dp-kpis>div{border:1px solid var(--tpl-group-row);border-radius:4px;padding:3.5px 6px;background:var(--surface-subtle)}
      .dp-kpis>div>small,.dp-tiers>div>small{display:block;font-size:8.4px;color:var(--print-muted-1);font-weight:600}
      .dp-kpis b{display:block;font-size:12px;color:var(--control-dark-hover);line-height:1.25}
      .dp-kpis b em,.dp-tiers b em{font-style:normal;font-size:8.8px;font-weight:600;color:var(--primary-dark);margin-left:2px}
      .dp-kpis>div>span,.dp-tiers>div>span{display:block;font-size:8.3px;color:var(--print-placeholder-1)}
      .dp-tiers{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;margin-bottom:6px}
      .dp-tiers>div{border:1px solid var(--line-strong);border-radius:4px;padding:3px 5px;background:var(--surface)}
      .dp-tiers b{display:block;font-size:10.8px;color:var(--control-dark-hover);line-height:1.2}
      .dp-sec-title{font-size:10.4px;font-weight:700;color:var(--primary-dark);margin:6px 0 3.5px;padding-left:6px;border-left:3px solid var(--primary)}
      .dp-table{width:100%;border-collapse:collapse;font-size:var(--dp-fs);margin-bottom:5px}
      .dp-table thead{display:table-header-group}
      .dp-table tr{break-inside:avoid;page-break-inside:avoid}
      .dp-table th,.dp-table td{border:1px solid var(--print-bar-fill-1);padding:var(--dp-py) 4px;text-align:left;vertical-align:middle}
      .dp-table th{background:var(--primary-soft);color:var(--print-control-dark-3);font-weight:650;font-size:calc(var(--dp-fs) - 0.3px)}
      .dp-table tbody tr:nth-child(even) td{background:var(--prompt-surface)}
      .dp-table .num{text-align:right;white-space:nowrap}
      .dp-table .c{text-align:center}
      .dp-pos{color:var(--good);font-weight:650}
      .dp-neg{color:var(--danger);font-weight:650}
      .dp-muted{color:var(--print-placeholder-1)}
      .dp-tag{display:inline-block;padding:0.5px 5px;border-radius:3px;font-size:8.6px;font-weight:650;white-space:nowrap}
      .dp-tag-alert{background:var(--danger-bg);color:var(--danger);border:1px solid var(--danger-border)}
      .dp-tag-warn{background:var(--warn-bg);color:var(--warn);border:1px solid var(--warn-border)}
      .dp-tag-good{background:var(--tier-a2-bg);color:var(--good);border:1px solid var(--good-border)}
      .dp-tag-flat{background:var(--seg-track);color:var(--print-muted-1)}
      .dp-omit{font-size:8.5px;color:var(--print-muted-1);margin:-2px 0 4px}
      .dp-note-box{margin-top:8px;padding:6px 9px;border-radius:4px;background:var(--surface-subtle);border:1px solid var(--line-strong);font-size:9.3px;color:var(--ink-secondary);line-height:1.5}
      .dp-notes{margin-top:6px;padding:5px 8px;border:1px solid var(--tpl-group-row);border-radius:4px;background:var(--prompt-surface);font-size:9px;color:var(--print-muted-1)}
      .dp-note-row{min-height:22px;border-bottom:1px dashed var(--diverge-axis);padding-bottom:3px;font-weight:600}
      .dp-sign-row{display:flex;justify-content:space-between;gap:8px;padding-top:5px}
      .dp-foot{display:flex;justify-content:space-between;align-items:center;margin-top:6px;padding-top:4px;border-top:1px solid var(--tpl-group-row);font-size:8.5px;color:var(--print-placeholder-1)}
      @page{size:A4 portrait;margin:7mm 8mm}
      @media print{
        body{background:var(--surface)}
        .controls{display:none!important}
        .pages{padding:0;display:block;filter:none!important}
        .dp-page{width:auto;padding:0;margin:0;border-radius:0;box-shadow:none}
      }
    </style></head><body class="${defaultFocusOnly ? 'focus-only' : ''}">
      <div class="controls">
        <div class="controls-left">
          <button onclick="window.print()">打印 / 存为 PDF</button>
          ${
            !singleClass && focusCount > 0 && focusCount < list.length
              ? `<label><input type="checkbox" id="dp-focus-toggle" checked onchange="document.body.classList.toggle('focus-only',this.checked);window._fitDeclinePages()">仅打印下滑/预警班（${focusCount}/${list.length} 班 + 1页总览）</label>`
              : ''
          }
          <label><input type="checkbox" onchange="document.body.classList.toggle('bw-preview',this.checked)">黑白打印预览</label>
          <small>${e(title)} · 每班严格 1 页 A4 竖版</small>
        </div>
        <small>融侨学迹 · 较上次下滑与优生预警专报</small>
      </div>
      <div class="pages">${summaryHTML}${classPagesHTML}</div>
      <script>
        (function(){
          const LIMIT_PX = 1015;
          function fitAll(){
            document.querySelectorAll('.dp-class-page').forEach(pg => {
              if (pg.offsetParent === null) return;
              let fs = 9.4, py = 2.5, guard = 0;
              pg.style.setProperty('--dp-fs', fs + 'px');
              pg.style.setProperty('--dp-py', py + 'px');
              while (pg.getBoundingClientRect().height > LIMIT_PX && (fs > 7.4 || py > 0.9) && guard < 36) {
                if (py > 1.1) py = Math.max(0.9, py - 0.3);
                else fs = Math.max(7.4, fs - 0.25);
                pg.style.setProperty('--dp-fs', fs.toFixed(2) + 'px');
                pg.style.setProperty('--dp-py', py.toFixed(2) + 'px');
                guard++;
              }
            });
          }
          window._fitDeclinePages = fitAll;
          if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fitAll);
          else fitAll();
          window.addEventListener('beforeprint', fitAll);
        })();
      </script>
    </body></html>`;

    Z.openPrintDocument(doc, 'width=1000,height=880');
  }

  window.LeaderPrintStudio = {
    MODULES,
    PRESETS,
    loadConfig,
    saveConfig,
    filterComparisonRows,
    comparisonTableObj,
    renderComparisonSectionHTML,
    studioDrawerHTML,
    printModularBriefs,
    printSingleComparison,
    printSingleLevers,
    printTeacherSafePacket,
    printDeclineReport,
  };
})();
