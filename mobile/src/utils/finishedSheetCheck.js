/**
 * 成品细码单查错纯函数（7 项检查）。
 *
 * 从原工具 ximadan.html 的 checkCat/checkGlobal 保真移植，阈值一律以源码为准：
 *  - 米重比突变阈值 0.35；数值重复密度阈值 0.12
 *  - 公斤离群 z>3 且米重比偏差>0.25；米重比异常限量最多 3 条
 *  - 回卷假跳号排除判据：lo <= left && left < lo+gap && hi >= right
 *  - 小数点区间：k∈(0.5,8)/k>200/m∈(3,30)/m>400；大小卷 k>1.9×mean 或 k<0.35×mean
 *
 * 行形状（与 API 契约一致）：{ rollNo, meters, kilograms, isVoid }
 * issue：{ level:'err'|'warn'|'info', tag, msg, fix, rowIdx?, field? }，msg 中 <b> 由视图受控渲染。
 */

const num = (v) => (v === '' || v === null || v === undefined) ? null : (isFinite(Number(v)) ? Number(v) : null);
const r1 = (v) => Math.round((v + Number.EPSILON) * 10) / 10;
const fmt1 = (v) => (Math.round(v * 10) / 10).toFixed(1);

/** 归一为源码形状 {no, m, k, void}（rollNo 保留原值字符串，检查时经 num 解析） */
function normalize(rows) {
  return rows.map((r) => ({
    no: num(r.rollNo),
    m: num(r.meters),
    k: num(r.kilograms),
    void: !!r.isVoid,
    rawNo: r.rollNo,
  }));
}

const validRows = (rows) => rows.filter((r) => !r.void && r.m !== null && r.k !== null);

/**
 * 对单个栏段做全套检查，返回 issue 列表。
 * @param {Array<{rollNo, meters, kilograms, isVoid}>} inputRows
 */
export function checkSection(inputRows) {
  const out = [];
  const rows = normalize(inputRows ?? []);
  const idx = rows.map((r, i) => ({ r, i }));

  /* --- 1. 卷号连续性 --- */
  // 作废行不计入（否则会造出假跳号/假回卷）
  const nos = idx.filter((o) => num(o.r.no) !== null && !o.r.void)
    .map((o) => ({ no: num(o.r.no), i: o.i }));
  if (nos.length) {
    // 重号
    const seen = new Map();
    nos.forEach((o) => {
      if (seen.has(o.no)) {
        out.push({
          level: 'err', tag: '重号', rowIdx: o.i, field: 'no',
          msg: `卷号 <b>${o.no}</b> 重复出现（第 ${seen.get(o.no) + 1} 行与第 ${o.i + 1} 行）`,
          fix: '同一栏段内卷号不应重复；若确为两条不同记录，请核对原件',
        });
      } else seen.set(o.no, o.i);
    });
    // 排序后查跳号（排除「换栏回卷」造成的假跳号）；去重后再排序，重号已单独报过
    const uniqNos = [];
    const seenNo = new Set();
    nos.forEach((o) => { if (!seenNo.has(o.no)) { seenNo.add(o.no); uniqNos.push(o); } });
    const sorted = [...uniqNos].sort((a, b) => a.no - b.no);
    // 回卷点（按原始行序卷号变小）：[回卷前的卷号, 回卷后的卷号]
    const backs = [];
    for (let t = 1; t < nos.length; t++) {
      if (nos[t].no < nos[t - 1].no) backs.push([nos[t - 1].no, nos[t].no]);
    }
    for (let t = 1; t < sorted.length; t++) {
      const gap = sorted[t].no - sorted[t - 1].no;
      if (gap > 1) {
        // 排除换栏假跳号：…100,101,102 → 7,8,9,10 排序后 (10,100) 会被误判。
        // 判据：空隙左端是某次回卷后的实际末号，右端是其回卷前的实际末号。
        const left = sorted[t - 1].no, right = sorted[t].no;
        const isBack = backs.some((bk) => {
          const [hi, lo] = bk;                    // 回卷: …hi → lo…
          return lo <= left && left < lo + gap && hi >= right;
        });
        if (!isBack) {
          out.push({
            level: 'warn', tag: '跳号',
            msg: `卷号 <b>${sorted[t - 1].no}</b> → <b>${sorted[t].no}</b> 之间跳过 ${gap - 1} 个号`,
            fix: '原件此处是否有空行/换栏？若为其他批次请单独建栏段',
          });
        }
      }
    }
    // 首卷号
    const first = sorted[0].no;
    if (first !== 1) {
      out.push({
        level: 'info', tag: '起始',
        msg: `首卷号为 <b>${first}</b>，不是 1`,
        fix: `若这是上一段的接续，应能与上一栏段末号首尾相接（${first - 1} → ${first}）；否则核对是否漏读前段`,
      });
    }
    // 尾栏回卷（卷号突然变小）
    for (let t = 1; t < nos.length; t++) {
      if (nos[t].no < nos[t - 1].no - 1 && nos[t - 1].no - nos[t].no > 3) {
        out.push({
          level: 'info', tag: '换栏',
          msg: `卷号在第 ${nos[t].i + 1} 行由 <b>${nos[t - 1].no}</b> 跳回 <b>${nos[t].no}</b>，疑似进入下一栏（尾栏）`,
          fix: '主栏写满后转尾栏，属正常情况，无需处理；若为另一张原单，建议拆成独立栏段',
        });
        break;
      }
    }
  }

  /* --- 2. 完全重复的（卷号, 米, 公斤）三元组 —— 真正的重复登记 --- */
  // 仅"米数+公斤"相同并不算重复（成卷规格相近，实测 57 卷有 5 对）。连卷号都相同才是重复登记。
  const triple = new Map();
  idx.forEach((o) => {
    const no = num(o.r.no), m = num(o.r.m), k = num(o.r.k);
    if (no === null || m === null || k === null || o.r.void) return;
    const key = no + '|' + m + '|' + k;
    if (triple.has(key)) {
      const p = triple.get(key);
      out.push({
        level: 'err', tag: '重复登记', rowIdx: o.i,
        msg: `卷 <b>${no}</b>（${m} / ${k}）在第 ${p.i + 1} 行已出现过一次`,
        fix: '同一卷被登记了两遍，删除多出的一行或标作废',
      });
    } else triple.set(key, o);
  });

  /* --- 2b. 尾栏回卷时的首行重号 --- */
  // 换栏后卷号跳回小号；若新栏首行数值与上一栏末行完全相同，多半是换栏时又抄了一遍
  const noSeq = idx.filter((o) => num(o.r.no) !== null);
  for (let t = 1; t < noSeq.length; t++) {
    if (num(noSeq[t].r.no) > num(noSeq[t - 1].r.no)) continue;   // 未回卷
    const back = noSeq[t];
    const m = num(back.r.m), k = num(back.r.k);
    if (m === null || k === null) continue;
    const hit = noSeq.slice(0, t).find((o) => num(o.r.m) === m && num(o.r.k) === k
      && num(o.r.no) !== num(back.r.no));
    if (hit && t >= 2) {
      const prev = noSeq[t - 1];
      if (num(prev.r.m) === m && num(prev.r.k) === k) {
        out.push({
          level: 'warn', tag: '疑似重登', rowIdx: noSeq[t - 1].i,
          msg: `换栏处：上一栏末行卷 ${prev.r.no}（${m} / ${k}）与尾栏卷 ${back.r.no} 数值完全相同`,
          fix: '常见于把上一栏末行又抄了一遍。若尾栏确实有同规格的一卷，可忽略；否则删除上一栏末行',
        });
      }
    }
  }

  /* --- 2c. 数值巧合（仅提示，不算错） --- */
  const pair = new Map();
  const dupPairs = [];
  idx.forEach((o) => {
    const m = num(o.r.m), k = num(o.r.k);
    if (m === null || k === null || o.r.void) return;
    const key = m + '|' + k;
    if (pair.has(key)) dupPairs.push([pair.get(key), o]);
    else pair.set(key, o);
  });
  if (dupPairs.length) {
    // 只提示密度：同栏 20 卷出现 3 对以上才提；否则视为正常巧合不打扰
    const density = dupPairs.length / Math.max(1, validRows(rows).length);
    if (density > 0.12) {
      out.push({
        level: 'info', tag: '数值重复',
        msg: `本栏有 ${dupPairs.length} 组卷的米数/公斤完全相同（如卷 ${dupPairs[0][0].r.no} 与卷 ${dupPairs[0][1].r.no}）`,
        fix: '成卷规格相近时属正常现象，一般不必处理；若整栏大面积重复，检查是否整段误粘',
      });
    }
  }

  /* --- 3. 残留行（只填一半） --- */
  idx.forEach((o) => {
    const hasM = num(o.r.m) !== null, hasK = num(o.r.k) !== null;
    if (hasM !== hasK && !o.r.void) {
      out.push({
        level: 'warn', tag: '缺格', rowIdx: o.i,
        msg: `卷 ${o.r.no || '(未填)'} 只填了${hasM ? '米数' : '公斤'}，另一项为空`,
        fix: '整行补齐，或整行清空',
      });
    }
  });

  /* --- 4. 离群值：公斤分布 + 米重比 --- */
  // 两套判据互补：公斤分布抓「公斤读错」；米重比抓「米数或公斤之一读错」，
  // 且能区分「大卷/小卷」与「读数错」（米重比正常=真大/小卷，不报）。
  const vr = validRows(rows);
  if (vr.length >= 5) {
    const ks = vr.map((r) => num(r.k));
    const kmean = ks.reduce((a, b) => a + b, 0) / ks.length;
    const ksd = Math.sqrt(ks.reduce((a, b) => a + (b - kmean) ** 2, 0) / ks.length);

    const rs = vr.filter((r) => num(r.m) > 0).map((r) => num(r.k) / num(r.m));
    const rmean = rs.reduce((a, b) => a + b, 0) / rs.length;

    const ratioHits = [];
    idx.forEach((o) => {
      const m = num(o.r.m), k = num(o.r.k);
      if (k === null || o.r.void) return;

      /* 4a 公斤离群（米重比正常=真大/小卷，不报；米重比异常才是读数错） */
      const rt0 = (m && m > 0) ? (k / m) : null;
      const dev0 = (rt0 !== null && rmean > 0) ? Math.abs(rt0 / rmean - 1) : 0;
      const z = ksd > 0 ? Math.abs(k - kmean) / ksd : 0;
      if (z > 3 && dev0 > 0.25) {
        const times = Math.round(k * 100) / 100, divide = Math.round(k / 10 * 100) / 100;
        const near = (v) => Math.abs(v - kmean) < kmean * 0.25;
        let suggest = null;
        if (k < kmean && near(times)) suggest = times;
        else if (k > kmean && near(divide)) suggest = divide;
        out.push({
          level: 'warn', tag: '公斤离群', rowIdx: o.i, field: 'k',
          msg: `卷 ${o.r.no} 公斤 <b>${k}</b> 偏离本栏均值 ${fmt1(kmean)} 达 ${z.toFixed(1)} 个标准差` +
            (suggest !== null ? `，疑似小数点移位（应为 ${suggest}）` : ''),
          fix: suggest !== null
            ? `按同栏均值判断，此处应为 ${suggest} 公斤`
            : '小卷（尾料）属正常；否则检查是否读数错',
        });
      }

      /* 4b 米重比突变（先收集，循环外统一限量输出） */
      if (m && m > 0) {
        const rt = k / m;
        const dev = rmean > 0 ? (rt / rmean - 1) : 0;
        // 偏差超过 35% 才报；米重比稳定说明只是卷长不同
        if (Math.abs(dev) > 0.35) {
          // 判定到底是哪一栏读错：反推值必须落在该栏均值 25% 带内才算可信
          const byK = Math.round(m * rmean * 10) / 10;          // 按均值反推公斤
          const byM = Math.round(k / rmean * 10) / 10;          // 按均值反推米数
          const trust = (v, mean) => mean > 0 && Math.abs(v - mean) < mean * 0.25;
          const ms2 = vr.map((r) => num(r.m)).filter((v) => v !== null);
          const mmean = ms2.reduce((a, b) => a + b, 0) / ms2.length;
          const kTrust = trust(byK, kmean);   // 用米数反推的公斤是否像本栏的公斤
          const mTrust = trust(byM, mmean);   // 用公斤反推的米数是否像本栏的米数
          // 小数点场景（49 读成 4.9）：×10 的答案比均值反推更准，优先采纳
          const dec = (v) => {
            if (v === null || v === 0) return null;
            const t = Math.round(v * 10 * 10) / 10, d = Math.round(v / 10 * 10) / 10;
            if (v < kmean && Math.abs(t - kmean) < kmean * 0.25) return t;
            if (v > kmean && Math.abs(d - kmean) < kmean * 0.25) return d;
            return null;
          };
          let suspect = null, fixTxt = '';
          if (kTrust && !mTrust) {
            const exact = dec(k);
            suspect = 'k';
            fixTxt = exact !== null
              ? `米数 ${m} 米较合理，公斤疑似小数点移位，应为 ${exact}`
              : `米数 ${m} 米较合理，公斤应为 ${byK}`;
          } else if (mTrust && !kTrust) { suspect = 'm'; fixTxt = `公斤 ${k} 较合理，米数应为 ${byM} 米`; } else if (kTrust && mTrust) {
            // 两边都可信时，选偏离更大的那个当错
            suspect = (Math.abs(k - byK) / kmean > Math.abs(m - byM) / mmean) ? 'k' : 'm';
            fixTxt = suspect === 'k' ? `米数 ${m} 米较合理，公斤应为 ${byK}` : `公斤 ${k} 较合理，米数应为 ${byM} 米`;
          } else {
            // 两个反推值都不落在均值带内 → 无法判断哪栏错，只说异常，不给数字
            suspect = 'k';
            fixTxt = '米数与公斤至少有一项读错，且不在同栏均值区间，无法反推，回原件核对';
          }
          ratioHits.push({
            devAbs: Math.abs(dev), level: 'warn', tag: '米重比', rowIdx: o.i, field: suspect,
            msg: `卷 ${o.r.no}（${m} 米 / ${k} 公斤）米重比 <b>${rt.toFixed(3)}</b> kg/m，本栏均值 ${rmean.toFixed(3)}，偏差 ${(dev * 100).toFixed(0)}%`,
            fix: fixTxt,
          });
        }
      }
    });

    // 米重比异常限量：一卷读错会连带改变均值，故只报偏差最大的最多 3 条
    if (ratioHits.length) {
      ratioHits.sort((x, y) => y.devAbs - x.devAbs);
      ratioHits.slice(0, 3).forEach((h) => {
        delete h.devAbs;
        out.push(h);
      });
    }

    /* 4c 大卷/小卷（米重比正常，仅提示） */
    idx.forEach((o) => {
      const m = num(o.r.m), k = num(o.r.k);
      if (!m || k === null || o.r.void) return;
      const rt = k / m;
      const dev = rmean > 0 ? Math.abs(rt / rmean - 1) : 0;
      if (dev <= 0.35 && (k > kmean * 1.9 || k < kmean * 0.35)) {
        out.push({
          level: 'info', tag: '大小卷', rowIdx: o.i,
          msg: `卷 ${o.r.no} ${m} 米 / ${k} 公斤，是本栏的${k > kmean ? '大卷' : '小卷'}（米重比 ${rt.toFixed(3)} 正常）`,
          fix: '米重比正常，说明只是卷长不同，无需处理',
        });
      }
    });
  }

  /* --- 5. 小数点疑似移位 --- */
  idx.forEach((o) => {
    const k = num(o.r.k);
    if (k === null || k === 0 || o.r.void) return;
    if (k < 8 && k > 0.5) {
      out.push({
        level: 'warn', tag: '小数点', rowIdx: o.i, field: 'k',
        msg: `卷 ${o.r.no} 公斤 <b>${k}</b> 过小，疑似小数点左移（×10 = ${r1(k * 10)}）`,
        fix: '对照同栏均值判断：若平均值在 40–55，此处应为 ' + r1(k * 10),
      });
    }
    if (k > 200) {
      out.push({
        level: 'warn', tag: '小数点', rowIdx: o.i, field: 'k',
        msg: `卷 ${o.r.no} 公斤 <b>${k}</b> 过大，疑似小数点右移（÷10 = ${r1(k / 10)}）`,
        fix: '对照同栏均值判断',
      });
    }
  });
  // 米数同理
  idx.forEach((o) => {
    const m = num(o.r.m);
    if (m === null || o.r.void) return;
    if (m < 30 && m > 3) {
      out.push({
        level: 'warn', tag: '小数点', rowIdx: o.i, field: 'm',
        msg: `卷 ${o.r.no} 米数 <b>${m}</b> 过小，疑似小数点左移（×10 = ${m * 10}）`,
        fix: '对照同栏米数均值（多在 85–130）',
      });
    }
    if (m > 400) {
      out.push({
        level: 'warn', tag: '小数点', rowIdx: o.i, field: 'm',
        msg: `卷 ${o.r.no} 米数 <b>${m}</b> 过大，疑似多录一位`,
        fix: '',
      });
    }
  });

  /* --- 6. 作废行是否还填了数 --- */
  idx.forEach((o) => {
    if (o.r.void && (num(o.r.m) !== null || num(o.r.k) !== null)) {
      out.push({
        level: 'info', tag: '作废', rowIdx: o.i,
        msg: `卷 ${o.r.no} 已标作废，但仍填有数值（不计入合计）`,
        fix: '作废行的数值会被忽略；若不想看到，可清空米数与公斤',
      });
    }
  });

  return out;
}

/** 全表级检查：同品名栏段之间的接续 / 卷号重叠 */
export function checkGlobal(inputSections) {
  const out = [];
  // 只把"去掉日期批次后完全同名"的栏段视为同品名。
  // 「初见黄-黑（10.17）」与「初见黄黑（宽）（10.18）」归一化后仍不同，是两个品种。
  const norm = (s) => String(s)
    .replace(/[（(][^）)]*\d{1,4}[.\-月]?\d{0,2}[）)]/g, '')  // 去掉含日期的括号批次
    .replace(/[（(]\s*[)）]/g, '')
    .replace(/[\s\-－—_·]/g, '')
    .trim();
  const sections = (inputSections ?? []).map((s) => ({
    name: s.name,
    rolls: normalize(s.rolls ?? []),
  }));
  const groups = new Map();
  sections.forEach((c) => {
    const key = norm(c.name);
    if (!key) return;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  });
  groups.forEach((list) => {
    if (list.length < 2) return;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const A = list[i], B = list[j];
      const aNo = A.rolls.filter((r) => num(r.no) !== null && !r.void).map((r) => num(r.no));
      const bNo = B.rolls.filter((r) => num(r.no) !== null && !r.void).map((r) => num(r.no));
      if (!aNo.length || !bNo.length) continue;
      const overlap = [...new Set(aNo.filter((n) => bNo.includes(n)))];
      if (overlap.length) {
        out.push({
          level: 'warn', tag: '卷号重叠',
          msg: `同品名两栏段「${A.name}」与「${B.name}」卷号重叠 ${overlap.length} 个：${overlap.slice(0, 12).join('、')}${overlap.length > 12 ? '…' : ''}`,
          fix: '若两者是同一批货被登记两次 → 会重复计算，需删其一；若确为不同批次 → 建议在品名上加区分（如「-A/-B」或不同日期）',
        });
      } else {
        const aMin = Math.min(...aNo), aMax = Math.max(...aNo);
        const bMin = Math.min(...bNo), bMax = Math.max(...bNo);
        if (bMin === aMax + 1 || aMin === bMax + 1) {
          out.push({
            level: 'info', tag: '可接续',
            msg: `「${A.name}」（${aMin}–${aMax}）与「${B.name}」（${bMin}–${bMax}）卷号首尾相接`,
            fix: '看起来是同一品名的不同批次。若确认同品名，可合并为一栏段',
          });
        }
      }
    }
  });
  return out;
}

export default { checkSection, checkGlobal };
