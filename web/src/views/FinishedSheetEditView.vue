<template>
  <div class="page editor">
    <!-- ===== 顶栏 ===== -->
    <div class="page-header">
      <div class="head-left">
        <XxlButton text @click="goBack">
          <template #icon><ArrowLeft /></template>
          返回
        </XxlButton>
        <div class="head-title">
          <input v-model="state.title" class="title-input" placeholder="细码单标题" @input="touch" />
          <p class="page-subtitle">
            录数 · 自动查错 · 按发货客户区分 · 导出定稿版
            <span v-if="dirty" class="dirty-dot">● 未保存</span>
            <span v-else class="saved-dot">已保存</span>
          </p>
        </div>
      </div>
      <div class="page-actions">
        <XxlButton @click="openDoc">工作流说明</XxlButton>
        <XxlButton @click="openPaste">批量粘贴</XxlButton>
        <XxlButton @click="() => fileInput?.click()">导入 Excel</XxlButton>
        <XxlButton type="primary" @click="openExport">导出定稿版</XxlButton>
        <XxlButton type="success" :loading="saving" @click="save(false)">保存</XxlButton>
        <input ref="fileInput" type="file" accept=".xlsx,.xls,.csv" hidden @change="onImportFile" />
      </div>
    </div>

    <!-- ===== 统计卡 ===== -->
    <div class="stats-row">
      <XxlStatCard title="栏段数" :value="stats.sectionCount" unit="" kind="int" icon="Files" />
      <XxlStatCard title="总卷数" :value="stats.rollCount" unit="卷" kind="int" icon="Tickets" />
      <XxlStatCard title="米数合计" :value="stats.totalMeters.toFixed(1)" unit="M" kind="raw" icon="Rank" />
      <XxlStatCard title="公斤合计" :value="stats.totalKg.toFixed(1)" unit="KG" kind="raw" icon="Scale" />
      <XxlStatCard title="平均米重比" :value="stats.avgRatio" unit="kg/m" kind="raw" icon="TrendCharts" />
    </div>

    <div class="body">
      <!-- ===== 左侧栏段列表 ===== -->
      <aside class="side">
        <div class="side-head">
          <span class="side-title">品类 / 栏段</span>
          <XxlButton size="small" text type="primary" @click="addSection">+ 新增</XxlButton>
        </div>
        <div class="side-list">
          <div
            v-for="(sec, i) in state.sections"
            :key="i"
            class="side-item"
            :class="{ active: i === activeIdx }"
            @click="activeIdx = i"
          >
            <div class="side-item__name">{{ sec.name || '未命名' }}</div>
            <div class="side-item__meta">{{ validCount(sec) }} 卷 · {{ sec.sectionDate || '' }}</div>
          </div>
          <div v-if="!state.sections.length" class="side-empty">还没有栏段</div>
        </div>

        <div class="side-head mt">
          <span class="side-title">发货组</span>
          <XxlButton size="small" text type="primary" @click="openGroups">管理</XxlButton>
        </div>
        <div class="side-list">
          <div v-for="g in state.shipGroups" :key="g.id" class="side-item group">
            <div class="side-item__name">
              {{ g.name }}
              <XxlTag :content="groupLabel(g) || '未指定'" :type="g.customerId ? 'primary' : 'info'" class="ml4" />
            </div>
            <div class="side-item__meta">{{ groupRollCount(g.id) }} 卷</div>
          </div>
          <div v-if="!state.shipGroups.length" class="side-empty">未建发货组（全部计入「未指定」）</div>
        </div>
      </aside>

      <!-- ===== 主编辑区 ===== -->
      <main class="main" v-if="current">
        <div class="sec-bar">
          <div class="sec-fields">
            <XxlInput v-model="current.name" placeholder="品类名称（如：黑白格）" class="f-name" @update:model-value="touch" />
            <XxlDatePicker v-model="current.sectionDate" type="date" placeholder="批次日期" class="f-date" @update:model-value="touch" />
          </div>
          <div class="sec-actions">
            <XxlButton size="small" @click="addRows(10)">加 10 行</XxlButton>
            <XxlButton size="small" @click="addRows(1)">加 1 行</XxlButton>
            <XxlButton size="small" @click="openAutoNumber">自动编号</XxlButton>
            <XxlButton size="small" type="warning" @click="clearRows">清空行</XxlButton>
            <XxlButton size="small" type="danger" text @click="removeSection">删除栏段</XxlButton>
          </div>
        </div>

        <!-- 批量分配条 -->
        <div v-if="selectedKeys.size" class="bulk-bar">
          已选 <b>{{ selectedKeys.size }}</b> 行
          <XxlSelect
            v-model="bulkGroupId"
            :options="groupOptions"
            placeholder="选择发货组"
            class="bulk-select"
          />
          <XxlButton size="small" type="primary" @click="bulkAssign">分配到组</XxlButton>
          <XxlButton size="small" text @click="selectedKeys.clear()">取消选择</XxlButton>
        </div>

        <!-- 行编辑表格 -->
        <div class="grid-wrap">
          <table class="grid" @keydown="onGridKeydown">
            <colgroup>
              <col class="col-sel" />
              <col class="col-no" />
              <col class="col-roll" />
              <col class="col-num" />
              <col class="col-num" />
              <col class="col-cum" />
              <col class="col-cum" />
              <col class="col-cum" />
              <col class="col-grp" />
              <col class="col-void" />
              <col class="col-del" />
            </colgroup>
            <thead>
              <tr>
                <th class="c-sel"><input type="checkbox" :checked="allSelected" @change="toggleSelectAll" /></th>
                <th class="c-no">#</th>
                <th class="c-in">卷号</th>
                <th class="c-in c-num">米数(M)</th>
                <th class="c-in c-num">公斤(KG)</th>
                <th class="c-cum">米重比</th>
                <th class="c-cum">累计米</th>
                <th class="c-cum">累计KG</th>
                <th class="c-grp">发货组</th>
                <th class="c-void">作废</th>
                <th class="c-del"></th>
              </tr>
            </thead>
            <tbody @paste="onGridPaste">
              <tr v-for="(r, i) in current.rolls" :key="r._key" :class="{ void: r.isVoid }" :data-i="i">
                <td class="c-sel">
                  <input type="checkbox" :checked="selectedKeys.has(r._key)" @change="toggleSelect(r._key)" />
                </td>
                <td class="c-no">{{ i + 1 }}</td>
                <td class="c-in" :class="cellCls(i, 'no')">
                  <input v-model="r.rollNo" class="cell-in" data-f="no" inputmode="numeric" @input="onCellEdit(r)" />
                </td>
                <td class="c-in c-num" :class="cellCls(i, 'm')">
                  <input v-model="r.meters" class="cell-in num" data-f="m" inputmode="decimal" @input="onCellEdit(r)" />
                </td>
                <td class="c-in c-num" :class="cellCls(i, 'k')">
                  <input v-model="r.kilograms" class="cell-in num" data-f="k" inputmode="decimal" @input="onCellEdit(r)" />
                </td>
                <td class="c-cum">{{ rowRatio(r) }}</td>
                <td class="c-cum">{{ cumAt(i).m }}</td>
                <td class="c-cum">{{ cumAt(i).k }}</td>
                <td class="c-grp">
                  <select v-model="r.shipGroupId" class="cell-in sel" @change="onCellEdit(r)">
                    <option :value="null">未指定</option>
                    <option v-for="g in state.shipGroups" :key="g.id" :value="g.id">{{ g.name }} · {{ groupLabel(g) || '未指定' }}</option>
                  </select>
                </td>
                <td class="c-void">
                  <input type="checkbox" v-model="r.isVoid" class="void-chk" @change="onCellEdit(r)" />
                </td>
                <td class="c-del"><span class="del-btn" title="删除本行" @click="removeRow(i)">×</span></td>
              </tr>
              <tr v-if="!current.rolls.length">
                <td colspan="11" class="empty-row">还没有行，点「加 10 行」或「批量粘贴」</td>
              </tr>
            </tbody>
            <tfoot v-if="current.rolls.length">
              <tr class="total-row">
                <td></td>
                <td class="c-no">合计</td>
                <td class="c-in">{{ currentTotal.n }} 卷</td>
                <td class="c-in c-num">{{ currentTotal.m.toFixed(1) }}</td>
                <td class="c-in c-num">{{ currentTotal.k.toFixed(1) }}</td>
                <td></td>
                <td></td>
                <td></td>
                <td></td>
                <td></td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <!-- 问题面板 + 发货去向 -->
        <div class="panels">
          <XxlPanel title="查错问题" :subtitle="issues.length ? `${issues.length} 条` : '未发现问题'">
            <div v-if="!issues.length" class="ok-tip">本单未发现录入问题。</div>
            <div
              v-for="(it, idx) in issues"
              :key="idx"
              class="issue"
              :class="it.level"
              @click="locate(it)"
            >
              <XxlTag :content="it.tag" :type="it.level === 'err' ? 'danger' : it.level === 'warn' ? 'warning' : 'info'" />
              <!-- eslint-disable-next-line vue/no-v-html -->
              <span class="issue-msg" v-html="it.msg"></span>
              <span class="issue-fix">{{ it.fix }}</span>
            </div>
          </XxlPanel>

          <XxlPanel title="发货去向" subtitle="按发货组小计（实时）">
            <table class="dest-table">
              <thead>
                <tr><th>发货组</th><th>收货客户</th><th>卷数</th><th>米数</th><th>公斤</th></tr>
              </thead>
              <tbody>
                <tr v-for="d in destRows" :key="d.key">
                  <td>{{ d.name }}</td>
                  <td>{{ d.customer }}</td>
                  <td class="num">{{ d.n }}</td>
                  <td class="num">{{ d.m.toFixed(1) }}</td>
                  <td class="num">{{ d.k.toFixed(1) }}</td>
                </tr>
                <tr v-if="!destRows.length"><td colspan="5" class="muted">暂无数据</td></tr>
              </tbody>
            </table>
          </XxlPanel>
        </div>
      </main>
    </div>

    <!-- ===== 批量粘贴弹窗 ===== -->
    <XxlModal v-model="pasteModal.visible" title="批量粘贴" width="640px" confirm-text="导入" @confirm="doPaste">
      <p class="hint">
        每行一条记录，用 <b>Tab</b> / <b>逗号</b> / <b>空格</b> 分隔：<span class="mono">卷号  米数  公斤</span><br />
        可直接从 Excel 复制三列粘贴进来。第一行若不是数字会自动跳过；米数非数字视为作废行。
      </p>
      <textarea v-model="pasteModal.text" class="paste-area" placeholder="1	101	49&#10;2	98	48.8&#10;3	99	51"></textarea>
      <div class="paste-fields">
        <XxlFormItem label="品类名称">
          <XxlInput v-model="pasteModal.name" placeholder="如：黑白格" />
        </XxlFormItem>
        <XxlFormItem label="批次日期">
          <XxlDatePicker v-model="pasteModal.date" type="date" />
        </XxlFormItem>
        <XxlFormItem label="归入发货组">
          <XxlSelect v-model="pasteModal.groupId" :options="groupOptions" placeholder="未指定" />
        </XxlFormItem>
      </div>
    </XxlModal>

    <!-- ===== 导出弹窗（客户筛选） ===== -->
    <XxlModal v-model="exportModal.visible" title="导出定稿版" width="560px" confirm-text="导出" @confirm="doExport">
      <p class="hint">勾选要导出的收货客户（默认全选 = 整单导出）。明细页按「客户×栏段」分页，汇总页含按客户小计。</p>
      <div class="export-list">
        <label v-for="o in exportModal.options" :key="o.value" class="export-item">
          <input type="checkbox" :value="o.value" v-model="exportModal.selected" />
          <span>{{ o.label }}</span>
          <span class="muted">{{ o.count }} 卷</span>
        </label>
      </div>
    </XxlModal>

    <!-- ===== 发货组管理弹窗 ===== -->
    <XxlModal v-model="groupModal.visible" title="发货组管理" width="720px" :confirm-text="'完成'" @confirm="groupModal.visible = false">
      <p class="hint">每组指定一个收货客户（来自客户管理，可留未指定）。删除组时组内卷自动归入「未指定」。</p>
      <table class="group-table">
        <thead>
          <tr><th>组名</th><th>收货客户</th><th>备注</th><th>卷数</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="g in state.shipGroups" :key="g.id">
            <td><XxlInput v-model="g.name" class="g-name" @update:model-value="touch" /></td>
            <td>
              <XxlSelect
                :model-value="g.customerId"
                :options="customerOptions"
                placeholder="未指定"
                @update:model-value="(v) => setGroupCustomer(g, v)"
              />
            </td>
            <td><XxlInput v-model="g.remark" @update:model-value="touch" /></td>
            <td class="num">{{ groupRollCount(g.id) }}</td>
            <td><XxlButton size="small" text type="danger" @click="removeGroup(g)">删除</XxlButton></td>
          </tr>
        </tbody>
      </table>
      <XxlButton size="small" type="primary" @click="addGroup">+ 新增发货组</XxlButton>
    </XxlModal>

    <!-- ===== 自动编号弹窗 ===== -->
    <XxlModal v-model="autoModal.visible" title="自动编号" confirm-text="编号" @confirm="doAutoNumber">
      <XxlFormItem label="起始卷号">
        <XxlNumber v-model="autoModal.start" kind="int" :precision="0" :min="0" />
      </XxlFormItem>
      <p class="hint">按行序顺延：{{ autoModal.start }}、{{ autoModal.start + 1 }}、{{ autoModal.start + 2 }} …（含作废行）</p>
    </XxlModal>

    <!-- ===== 说明/元信息弹窗 ===== -->
    <XxlModal v-model="noteModal.visible" title="单据设置" confirm-text="保存" @confirm="noteModal.visible = false">
      <XxlFormItem label="标题">
        <XxlInput :model-value="state.title" @update:model-value="(v) => { state.title = v; touch(); }" />
      </XxlFormItem>
      <XxlFormItem label="单据日期">
        <XxlDatePicker :model-value="state.sheetDate" type="date" @update:model-value="(v) => { state.sheetDate = v; touch(); }" />
      </XxlFormItem>
      <XxlFormItem label="说明文字">
        <textarea
          :value="state.note"
          class="note-area"
          placeholder="写在导出文件「汇总」页底部的「说明：」下面，每行一条。留空则不写。"
          @input="(e) => { state.note = e.target.value; touch(); }"
        ></textarea>
      </XxlFormItem>
    </XxlModal>

    <!-- ===== 工作流说明弹窗 ===== -->
    <XxlModal v-model="docModal.visible" title="成品细码单工作流" width="720px" confirm-text="知道了" cancel-text="设置说明文字" @confirm="docModal.visible = false" @cancel="openNote">
      <div class="doc">
        <p class="doc-p">
          OCR 与人工读数都会错，而且错得不规律——错在小数点、错在列、错在卷号重复。
          这个工具的设计目标不是「读得准」，而是「错了能被抓出来」。
        </p>
        <h4 class="doc-h">四类高频错误</h4>
        <table class="doc-table">
          <tr><th>类型</th><th>判据</th></tr>
          <tr><td>认错列</td><td>表头跨栏居中，凭表头推列边界必错。要看竖线、分带检测透视偏移</td></tr>
          <tr><td>卷号起始</td><td>首卷不是 1 就要找上一段；同品名应首尾相接（10→11、28→29）</td></tr>
          <tr><td>小数点</td><td>用同栏均值校验，4.9 与 49 差一位</td></tr>
          <tr><td>重复/作废</td><td>同页完全相同的数对查一遍；划掉的卷要剔出合计</td></tr>
        </table>
        <h4 class="doc-h">本工具自动做的检查</h4>
        <ol class="doc-ol">
          <li>卷号连续性 —— 重号、跳号、首卷非 1、卷号回落（换栏）</li>
          <li>同页重复数对 —— 完全相同的（米, 公斤）与（卷号, 米, 公斤）三元组</li>
          <li>离群值 —— 偏离本栏均值 3 个标准差以上</li>
          <li>公斤离群 —— 偏离本栏均值 3 个标准差以上报警</li>
          <li>米重比突变 —— 偏差过大报警，并反推是米数错还是公斤错</li>
          <li>小数点疑似移位 —— 数值 ×10 / ÷10 后是否落回合理区间</li>
          <li>栏段卷号重叠 —— 同品名不同栏段之间是否重复计算</li>
        </ol>
        <h4 class="doc-h">五项自查（改任何数字后）</h4>
        <p class="doc-p">累计米数 · 累计公斤 · 栏段合计 · 汇总 vs 明细 · 图源对照。<br />本工具的累计列与汇总全部由明细实时计算，不会出现「改了一处、其他断链」。</p>
        <h4 class="doc-h">导出的定稿版格式</h4>
        <p class="doc-p">
          汇总页：5 列（序号/品类/卷数/米数合计/公斤合计），末行绿色合计，底部「说明：」<br />
          明细页：3 列（卷号/米数/公斤），无累计列，末行绿色合计，作废行红字<br />
          表头深蓝 #2F5597、合计浅绿 #E2EFDA、隐藏网格线、冻结首行 —— 与手工定稿版一致
        </p>
      </div>
    </XxlModal>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { ArrowLeft } from '@element-plus/icons-vue';
import {
  XxlButton, XxlStatCard, XxlPanel, XxlModal, XxlInput, XxlSelect, XxlTag,
  XxlFormItem, XxlDatePicker, XxlNumber,
} from '@/components/index.js';
import { finishedSheetApi } from '@composite-fabric/api';
import { customerApi } from '@composite-fabric/api';
import { checkSection, checkGlobal } from '@/utils/finishedSheetCheck.js';
import { parsePaste, importFinishedXlsx, exportFinishedXlsx } from '@/utils/finishedSheetXlsx.js';

const route = useRoute();
const router = useRouter();

/* ============ 状态 ============ */
const state = reactive({
  id: null,
  title: '',
  sheetDate: '',
  note: '',
  density: 1.02,
  shipGroups: [],   // { id: number|temp string, name, customerId, remark }
  sections: [],     // { name, sectionDate, rolls: [{ _key, rollNo, meters, kilograms, isVoid, shipGroupId }] }
});
const activeIdx = ref(0);
const dirty = ref(false);
const saving = ref(false);
const selectedKeys = reactive(new Set());
const bulkGroupId = ref(null);
const customerOptions = ref([]);
const fileInput = ref(null);

let _seq = 0;
const uid = () => `k${++_seq}_${Math.random().toString(36).slice(2, 7)}`;
let tempGroupSeq = 0;

const current = computed(() => state.sections[activeIdx.value] || null);

/* ============ 统计 ============ */
const num = (v) => (v === '' || v === null || v === undefined) ? null : (isFinite(Number(v)) ? Number(v) : null);
const r1 = (v) => Math.round((v + Number.EPSILON) * 10) / 10;
const validRolls = (sec) => (sec?.rolls ?? []).filter((r) => !r.isVoid && num(r.meters) !== null && num(r.kilograms) !== null);

const stats = computed(() => {
  let sectionCount = state.sections.length;
  let rollCount = 0, totalMeters = 0, totalKg = 0;
  for (const sec of state.sections) {
    for (const r of validRolls(sec)) {
      rollCount += 1;
      totalMeters += num(r.meters);
      totalKg = r1(totalKg + num(r.kilograms));
    }
  }
  return {
    sectionCount,
    rollCount,
    totalMeters,
    totalKg,
    avgRatio: totalMeters > 0 ? (totalKg / totalMeters).toFixed(3) : '—',
  };
});

const currentTotal = computed(() => {
  const rolls = validRolls(current.value);
  return {
    n: rolls.length,
    m: rolls.reduce((a, r) => a + num(r.meters), 0),
    k: r1(rolls.reduce((a, r) => a + num(r.kilograms), 0)),
  };
});

/** 累计列（实时，含米重比） */
const cumList = computed(() => {
  let cumM = 0, cumK = 0;
  return (current.value?.rolls ?? []).map((r) => {
    const m = num(r.meters), k = num(r.kilograms);
    const ok = !r.isVoid && m !== null && k !== null;
    if (ok) { cumM += m; cumK = r1(cumK + k); }
    return { m: ok ? cumM.toFixed(1) : '', k: ok ? cumK.toFixed(1) : '' };
  });
});
const cumAt = (i) => cumList.value[i] ?? { m: '', k: '' };
const rowRatio = (r) => {
  const m = num(r.meters), k = num(r.kilograms);
  return (!r.isVoid && m !== null && k !== null && m > 0) ? (k / m).toFixed(3) : '';
};

const validCount = (sec) => validRolls(sec).length;
const groupLabel = (g) => {
  // 优先组上已存的名称（新建/复制/加载后不失联），其次查客户下拉
  if (g.customerShortName || g.customerName) return g.customerShortName || g.customerName;
  const c = customerOptions.value.find((x) => String(x.value) === String(g.customerId));
  return c ? c.label : '';
};
/** 选客户时同步客户名到组（导出/去向面板依赖） */
function setGroupCustomer(g, v) {
  g.customerId = v ?? null;
  const c = customerOptions.value.find((x) => String(x.value) === String(v));
  g.customerName = c ? (c.fullName || c.label) : null;
  g.customerShortName = c ? c.label : null;
  touch();
}
const groupRollCount = (gid) => {
  let n = 0;
  for (const sec of state.sections) {
    for (const r of sec.rolls) if (String(r.shipGroupId ?? '') === String(gid ?? '') && !r.isVoid) n += 1;
  }
  return n;
};

/* 发货去向小计 */
const destRows = computed(() => {
  const map = new Map();
  for (const sec of state.sections) {
    for (const r of sec.rolls) {
      if (r.isVoid || num(r.meters) === null || num(r.kilograms) === null) continue;
      const key = r.shipGroupId == null ? '__none__' : String(r.shipGroupId);
      if (!map.has(key)) {
        const g = state.shipGroups.find((x) => String(x.id) === key);
        map.set(key, {
          key,
          name: g ? g.name : '未指定',
          customer: g ? (groupLabel(g) || '未指定') : '未指定',
          n: 0, m: 0, k: 0,
        });
      }
      const d = map.get(key);
      d.n += 1; d.m += num(r.meters); d.k = r1(d.k + num(r.kilograms));
    }
  }
  return [...map.values()];
});

/* ============ 查错 ============ */
const issues = ref([]);
const errCells = ref(new Map());
let checkTimer = null;

function scheduleCheck() {
  clearTimeout(checkTimer);
  checkTimer = setTimeout(() => {
    const rows = (current.value?.rolls ?? []).map((r) => ({
      rollNo: r.rollNo, meters: num(r.meters), kilograms: num(r.kilograms), isVoid: !!r.isVoid,
    }));
    const secIssues = checkSection(rows);
    const globalIssues = checkGlobal(state.sections.map((s) => ({
      name: s.name,
      rolls: s.rolls.map((r) => ({ rollNo: r.rollNo, meters: num(r.meters), kilograms: num(r.kilograms), isVoid: !!r.isVoid })),
    })));
    issues.value = [...secIssues, ...globalIssues];
    const map = new Map();
    for (const it of secIssues) {
      if (it.rowIdx === undefined) continue;
      if (it.level !== 'err' && it.level !== 'warn') continue;
      const k = it.rowIdx + '|' + (it.field || '');
      if (!map.has(k) || it.level === 'err') map.set(k, it.level);
      if (!it.field) map.set(it.rowIdx + '|*', it.level);
    }
    errCells.value = map;
  }, 300);
}

function cellCls(i, field) {
  const lv = errCells.value.get(i + '|' + field) || errCells.value.get(i + '|*');
  return lv === 'err' ? 'cell-err' : lv === 'warn' ? 'cell-warn' : '';
}

function locate(it) {
  if (it.rowIdx === undefined) return;
  const tr = document.querySelector(`.grid tbody tr[data-i="${it.rowIdx}"]`);
  if (tr) {
    tr.scrollIntoView({ block: 'center', behavior: 'smooth' });
    tr.classList.add('rowsel');
    setTimeout(() => tr.classList.remove('rowsel'), 1400);
    const inp = tr.querySelector('input');
    if (inp) { inp.focus(); inp.select(); }
  }
}

/* ============ 编辑操作 ============ */
function touch() {
  dirty.value = true;
  scheduleAutoSave();
}
function onCellEdit() { touch(); }

function emptyRow() {
  return { _key: uid(), rollNo: '', meters: '', kilograms: '', isVoid: false, shipGroupId: null };
}

function addRows(n) {
  if (!current.value) return;
  for (let i = 0; i < n; i++) current.value.rolls.push(emptyRow());
  touch();
}

function removeRow(i) {
  current.value.rolls.splice(i, 1);
  touch();
}

function clearRows() {
  if (!current.value) return;
  ElMessageBox.confirm(`清空「${current.value.name || '未命名'}」的 ${current.value.rolls.length} 行数据？（保留 10 行空行）`, '提示', { type: 'warning' })
    .then(() => {
      current.value.rolls = Array.from({ length: 10 }, emptyRow);
      touch();
    })
    .catch(() => {});
}

function addSection() {
  const today = new Date();
  const p = (n) => String(n).padStart(2, '0');
  state.sections.push({
    name: `栏段 ${state.sections.length + 1}`,
    sectionDate: `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`,
    rolls: Array.from({ length: 10 }, emptyRow),
  });
  activeIdx.value = state.sections.length - 1;
  touch();
}

function removeSection() {
  if (!current.value) return;
  ElMessageBox.confirm(`删除栏段「${current.value.name || '未命名'}」及其 ${current.value.rolls.length} 行数据？`, '提示', { type: 'warning' })
    .then(() => {
      state.sections.splice(activeIdx.value, 1);
      activeIdx.value = Math.max(0, Math.min(activeIdx.value, state.sections.length - 1));
      touch();
    })
    .catch(() => {});
}

/* 多选批量分配 */
const allSelected = computed(() => {
  const rolls = current.value?.rolls ?? [];
  return rolls.length > 0 && rolls.every((r) => selectedKeys.has(r._key));
});
function toggleSelect(key) {
  if (selectedKeys.has(key)) selectedKeys.delete(key);
  else selectedKeys.add(key);
}
function toggleSelectAll() {
  const rolls = current.value?.rolls ?? [];
  if (allSelected.value) selectedKeys.clear();
  else rolls.forEach((r) => selectedKeys.add(r._key));
}
function bulkAssign() {
  if (bulkGroupId.value === undefined) bulkGroupId.value = null;
  for (const sec of state.sections) {
    for (const r of sec.rolls) {
      if (selectedKeys.has(r._key)) r.shipGroupId = bulkGroupId.value;
    }
  }
  selectedKeys.clear();
  touch();
  ElMessage.success('已分配到组');
}

/* 自动编号 */
const autoModal = reactive({ visible: false, start: 1 });
function openAutoNumber() {
  const first = num(current.value?.rolls?.[0]?.rollNo);
  autoModal.start = first !== null ? first : 1;
  autoModal.visible = true;
}
function doAutoNumber() {
  const v = num(autoModal.start);
  if (v === null) { ElMessage.warning('请输入数字'); return; }
  current.value.rolls.forEach((r, i) => { r.rollNo = String(v + i); });
  autoModal.visible = false;
  touch();
  ElMessage.success(`已编号 ${v} – ${v + current.value.rolls.length - 1}`);
}

/* 表格键盘导航（Enter 列内下移，末行自动加行） */
function onGridKeydown(e) {
  if (e.key !== 'Enter') return;
  const inp = e.target;
  if (!inp.classList?.contains('cell-in')) return;
  e.preventDefault();
  const tr = inp.closest('tr');
  const i = +tr.dataset.i;
  const col = inp.closest('td').cellIndex;
  const next = document.querySelector(`.grid tbody tr[data-i="${i + 1}"] td:nth-child(${col + 1}) input`);
  if (next) { next.focus(); next.select(); }
  else {
    addRows(1);
    requestAnimationFrame(() => {
      const n2 = document.querySelector(`.grid tbody tr[data-i="${i + 1}"] td:nth-child(${col + 1}) input`);
      if (n2) n2.focus();
    });
  }
}

/* 表格粘贴：多行/多列填充（与原工具语义一致） */
function onGridPaste(e) {
  const text = (e.clipboardData || window.clipboardData).getData('text');
  if (!text) return;
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim() !== '');
  if (lines.length < 2 && lines[0] && lines[0].split(/[\t,，\s]+/).length < 2) return;
  e.preventDefault();
  const inp = e.target;
  const startRow = +inp.closest('tr').dataset.i;
  const cols = ['rollNo', 'meters', 'kilograms'];
  const startCol = Math.max(0, cols.indexOf(inp.dataset.f || 'rollNo'));
  const parsed = lines.map((l) => l.split(/[\t,，]+|\s{2,}/).map((s) => s.trim()).filter((s) => s !== ''));
  const oneCol = parsed.every((p) => p.length === 1);

  parsed.forEach((p, ri) => {
    const targetRow = startRow + ri;
    while (current.value.rolls.length <= targetRow) current.value.rolls.push(emptyRow());
    const row = current.value.rolls[targetRow];
    if (oneCol) row[cols[startCol]] = p[0];
    else p.forEach((v, ci) => { const c = cols[ci + (startCol > 0 ? startCol : 0)]; if (c) row[c] = v; });
  });
  touch();
  ElMessage.success(`已粘贴 ${parsed.length} 行`);
}

/* ============ 批量粘贴弹窗 ============ */
const pasteModal = reactive({ visible: false, text: '', name: '', date: '', groupId: null });
function openPaste() {
  const today = new Date();
  const p = (n) => String(n).padStart(2, '0');
  Object.assign(pasteModal, {
    visible: true,
    text: '',
    name: `栏段 ${state.sections.length + 1}`,
    date: `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`,
    groupId: null,
  });
}
function doPaste() {
  const rows = parsePaste(pasteModal.text);
  if (!rows.length) { ElMessage.warning('没有解析到数据'); return; }
  state.sections.push({
    name: pasteModal.name.trim() || '未命名',
    sectionDate: pasteModal.date || null,
    rolls: rows.map((r) => ({ _key: uid(), ...r, shipGroupId: pasteModal.groupId ?? null })),
  });
  activeIdx.value = state.sections.length - 1;
  pasteModal.visible = false;
  touch();
  ElMessage.success(`已导入 ${rows.length} 行`);
}

/* ============ 导入 Excel ============ */
async function onImportFile(e) {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  try {
    const cats = await importFinishedXlsx(f);
    if (!cats.length) { ElMessage.warning('没读到明细页（需有「卷号/米数/公斤」表头的页）'); return; }
    if (state.sections.some((s) => s.rolls.length)) {
      await ElMessageBox.confirm(`当前已有 ${state.sections.length} 个栏段，导入将替换全部数据，继续？`, '提示', { type: 'warning' });
    }
    state.sections = cats.map((c) => ({
      name: c.name,
      sectionDate: state.sheetDate || null,
      rolls: c.rows.map((r) => ({ _key: uid(), rollNo: r.rollNo, meters: r.meters ?? '', kilograms: r.kilograms ?? '', isVoid: r.isVoid, shipGroupId: null })),
    }));
    activeIdx.value = 0;
    touch();
    const n = state.sections.reduce((a, s) => a + s.rolls.length, 0);
    ElMessage.success(`已导入 ${cats.length} 个栏段 / ${n} 行`);
  } catch (err) {
    ElMessage.error('导入失败：' + err.message);
  }
}

/* ============ 导出 ============ */
const exportModal = reactive({ visible: false, options: [], selected: [] });
function openExport() {
  // 选项按「收货客户」聚合（与 buildExportData 的 selectedCustomerIds 口径一致：
  // customerId 字符串或 '__none__'=未指定），同客户多组合并为一项
  const map = new Map();
  for (const sec of state.sections) {
    for (const r of sec.rolls) {
      if (r.isVoid || num(r.meters) === null || num(r.kilograms) === null) continue;
      const g = r.shipGroupId != null
        ? state.shipGroups.find((x) => String(x.id) === String(r.shipGroupId))
        : null;
      const key = g && g.customerId != null ? String(g.customerId) : '__none__';
      if (!map.has(key)) {
        map.set(key, {
          value: key,
          label: key === '__none__' ? '未指定（未归组）' : (groupLabel(g) || `客户${g.customerId}`),
          count: 0,
        });
      }
      map.get(key).count += 1;
    }
  }
  exportModal.options = [...map.values()];
  exportModal.selected = exportModal.options.map((o) => o.value);
  exportModal.visible = true;
}
async function doExport() {
  try {
    const res = await exportFinishedXlsx(buildSheetPayload(true), {
      selectedCustomerIds: exportModal.selected.length === exportModal.options.length ? null : exportModal.selected,
    });
    exportModal.visible = false;
    ElMessage.success(`已导出定稿版（${res.sheets} 个明细页）`);
  } catch (err) {
    ElMessage.error(err.message);
  }
}

/* ============ 发货组管理 ============ */
const groupModal = reactive({ visible: false });
const groupOptions = computed(() => state.shipGroups.map((g) => ({
  value: g.id,
  label: `${g.name} · ${groupLabel(g) || '未指定'}`,
})));

function openGroups() { groupModal.visible = true; }
function addGroup() {
  tempGroupSeq += 1;
  state.shipGroups.push({ id: `g${tempGroupSeq}`, name: `组${tempGroupSeq}`, customerId: null, remark: '' });
  touch();
}
function removeGroup(g) {
  for (const sec of state.sections) {
    for (const r of sec.rolls) if (String(r.shipGroupId ?? '') === String(g.id)) r.shipGroupId = null;
  }
  state.shipGroups = state.shipGroups.filter((x) => x.id !== g.id);
  touch();
}

/* ============ 元信息 / 说明 ============ */
const noteModal = reactive({ visible: false });
const docModal = reactive({ visible: false });
function openDoc() { docModal.visible = true; }
function openNote() { docModal.visible = false; noteModal.visible = true; }

/* ============ 保存 ============ */
function buildSheetPayload(forExport = false) {
  return {
    id: state.id,
    title: state.title,
    sheetDate: state.sheetDate,
    note: state.note,
    density: state.density,
    shipGroups: state.shipGroups.map((g) => ({
      id: g.id,
      name: g.name,
      customerId: g.customerId ?? null,
      customerName: g.customerName ?? null,
      customerShortName: g.customerShortName ?? null,
      remark: g.remark ?? '',
    })),
    sections: state.sections.map((s) => ({
      name: s.name,
      sectionDate: s.sectionDate ?? null,
      rolls: s.rolls
        .filter((r) => forExport || r.rollNo !== '' || num(r.meters) !== null || num(r.kilograms) !== null || r.isVoid)
        .map((r) => ({
          rollNo: String(r.rollNo ?? '').trim(),
          meters: num(r.meters),
          kilograms: num(r.kilograms),
          isVoid: !!r.isVoid,
          shipGroupId: r.shipGroupId ?? null,
        })),
    })),
  };
}

let autoTimer = null;
function scheduleAutoSave() {
  clearTimeout(autoTimer);
  autoTimer = setTimeout(() => save(true), 2000);
}

async function save(silent = false) {
  clearTimeout(autoTimer);
  if (!state.title.trim()) { if (!silent) ElMessage.warning('请填写单据标题'); return; }
  if (!state.sections.length) { if (!silent) ElMessage.warning('至少需要一个栏段'); return; }
  const payload = buildSheetPayload();
  // 完全空行已在 buildSheetPayload 过滤；卷号可空由查错提示，保存不拦截
  saving.value = true;
  try {
    const saved = await finishedSheetApi.update(state.id, payload);
    syncIds(saved);
    dirty.value = false;
    if (!silent) ElMessage.success('已保存');
  } catch (err) {
    if (!silent) ElMessage.error(err.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

/** 保存后把服务端生成的发货组真实 id 同步回本地（顺序一致，按位映射） */
function syncIds(saved) {
  if (!saved?.shipGroups) return;
  const map = new Map();
  state.shipGroups.forEach((g, i) => {
    const real = saved.shipGroups[i]?.id;
    if (real !== undefined) map.set(String(g.id), real);
  });
  for (const sec of state.sections) {
    for (const r of sec.rolls) {
      if (r.shipGroupId != null && map.has(String(r.shipGroupId))) r.shipGroupId = map.get(String(r.shipGroupId));
    }
  }
  state.shipGroups.forEach((g, i) => {
    const real = saved.shipGroups[i]?.id;
    if (real !== undefined) g.id = real;
  });
}

/* ============ 加载 / 离开 ============ */
async function load() {
  const id = Number(route.params.id);
  if (!id) { router.replace({ name: 'finished-sheets' }); return; }
  const data = await finishedSheetApi.detail(id);
  state.id = data.id;
  state.title = data.title;
  state.sheetDate = data.sheetDate;
  state.note = data.note ?? '';
  state.density = data.density ?? 1.02;
  state.shipGroups = (data.shipGroups ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    customerId: g.customerId ?? null,
    customerName: g.customerName ?? null,
    customerShortName: g.customerShortName ?? null,
    remark: g.remark ?? '',
  }));
  state.sections = (data.sections ?? []).map((s) => ({
    name: s.name,
    sectionDate: s.sectionDate ?? null,
    rolls: (s.rolls ?? []).map((r) => ({
      _key: uid(),
      rollNo: r.rollNo ?? '',
      meters: r.meters ?? '',
      kilograms: r.kilograms ?? '',
      isVoid: !!r.isVoid,
      shipGroupId: r.shipGroupId ?? null,
    })),
  }));
  if (!state.sections.length) state.sections.push({ name: '未命名', sectionDate: state.sheetDate, rolls: Array.from({ length: 10 }, emptyRow) });
  activeIdx.value = 0;
  dirty.value = false;
  scheduleCheck();
}

function goBack() { router.push({ name: 'finished-sheets' }); }

onBeforeRouteLeave(async () => {
  if (!dirty.value) return true;
  try {
    await ElMessageBox.confirm('有未保存的修改，离开前保存？', '提示', {
      type: 'warning', confirmButtonText: '保存并离开', cancelButtonText: '不保存', distinguishCancelAndClose: true,
    });
    await save(true);
    return true;
  } catch (action) {
    return action === 'cancel'; // 「不保存」允许离开；关闭弹窗则留页
  }
});

function onBeforeUnload(e) {
  if (dirty.value) { e.preventDefault(); e.returnValue = ''; }
}

watch(activeIdx, () => { selectedKeys.clear(); scheduleCheck(); });

onMounted(async () => {
  window.addEventListener('beforeunload', onBeforeUnload);
  try {
    const opts = await customerApi.options();
    customerOptions.value = (opts || []).map((c) => ({ label: c.short_name || c.name, value: c.id, fullName: c.name }));
  } catch { /* 客户选项失败不阻塞 */ }
  await load();
});

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload);
  clearTimeout(autoTimer);
  clearTimeout(checkTimer);
});
</script>

<style scoped>
.editor { display: flex; flex-direction: column; gap: 12px; }

/* 顶栏 */
.head-left { display: flex; align-items: center; gap: 12px; }
.head-title { display: flex; flex-direction: column; gap: 2px; }
.title-input {
  font-size: 18px; font-weight: 600; border: 1px solid transparent; border-radius: 6px;
  padding: 2px 8px; background: transparent; color: var(--color-text); min-width: 320px;
}
.title-input:hover, .title-input:focus { border-color: var(--color-border); background: var(--color-bg); outline: none; }
.dirty-dot { color: var(--color-danger); margin-left: 8px; }
.saved-dot { color: var(--color-text-secondary); margin-left: 8px; }

.stats-row { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; }

.body { display: grid; grid-template-columns: 220px 1fr; gap: 12px; align-items: start; }

/* 左栏 */
.side { background: var(--color-surface); border: 1px solid var(--color-border); border-radius: 8px; padding: 10px; }
.side-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
.side-head.mt { margin-top: 14px; }
.side-title { font-size: 12px; font-weight: 600; color: var(--color-text-secondary); }
.side-list { display: flex; flex-direction: column; gap: 4px; }
.side-item {
  padding: 7px 9px; border-radius: 6px; cursor: pointer; border: 1px solid transparent;
}
.side-item:hover { background: var(--color-bg); }
.side-item.active { background: var(--color-primary-light, #eef3fb); border-color: var(--color-primary); }
.side-item__name { font-size: 13px; font-weight: 500; display: flex; align-items: center; }
.side-item__meta { font-size: 11px; color: var(--color-text-secondary); margin-top: 2px; }
.side-empty { font-size: 12px; color: var(--color-text-secondary); padding: 8px; }
.ml4 { margin-left: 4px; }

/* 主区 */
.main { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.sec-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  background: var(--color-surface); border: 1px solid var(--color-border);
  border-radius: 8px; padding: 10px 12px; flex-wrap: wrap;
}
.sec-fields { display: flex; gap: 8px; align-items: center; }
.f-name { width: 220px; }
.f-date { width: 150px; }
.sec-actions { display: flex; gap: 6px; flex-wrap: wrap; }

.bulk-bar {
  display: flex; align-items: center; gap: 10px; padding: 8px 12px;
  background: var(--color-primary-light, #eef3fb); border-radius: 6px; font-size: 13px;
}
.bulk-select { width: 220px; }

/* 行编辑表格：列宽由 colgroup 统一决定，表头/数据行/合计行必须共用同一套 */
.grid-wrap {
  background: var(--color-surface); border: 1px solid var(--color-border);
  border-radius: 8px; overflow: auto; max-height: 62vh;
}
.grid {
  width: 100%; border-collapse: collapse; font-size: 13px;
  table-layout: fixed; min-width: 904px;
}
.grid th {
  position: sticky; top: 0; z-index: 2; background: var(--color-bg);
  font-weight: 600; color: var(--color-text-secondary); font-size: 12px;
  padding: 8px; border-bottom: 1px solid var(--color-border); white-space: nowrap;
  text-align: left;
}
.grid td { padding: 3px 6px; border-bottom: 1px solid var(--color-border-light, #eef0f4); }
.grid tr:hover td { background: var(--color-bg); }
.grid tr.void td { opacity: .55; }
.grid tr.void input.cell-in { text-decoration: line-through; }
.grid tr.rowsel td { background: var(--color-primary-light, #eef3fb); }

/* 列宽：与 colgroup 一一对应 */
.col-sel { width: 36px; }
.col-no { width: 40px; }
.col-roll { width: 108px; }
.col-num { width: 112px; }
.col-cum { width: 84px; }
.col-grp { width: 158px; }
.col-void { width: 52px; }
.col-del { width: 34px; }

.c-sel { text-align: center; }
.c-no { color: var(--color-text-secondary); font-size: 11px; text-align: center; }
.c-in { text-align: left; }
.c-num { text-align: right; }
.c-cum { text-align: right; color: var(--color-text-secondary); font-size: 11.5px; font-variant-numeric: tabular-nums; }
.c-void { text-align: center; }
.c-del { text-align: center; }

/* 表头对齐跟随各自的列，保证与数据行同一条基线 */
.grid th.c-num,
.grid th.c-cum { text-align: right; }
.grid th.c-sel,
.grid th.c-no,
.grid th.c-void,
.grid th.c-del { text-align: center; }
.cell-in {
  width: 100%; border: 1px solid transparent; border-radius: 4px; padding: 4px 6px;
  font-size: 13px; background: transparent; color: var(--color-text); font-family: inherit;
  text-align: inherit;
}
.cell-in:hover { border-color: var(--color-border); }
.cell-in:focus { border-color: var(--color-primary); background: var(--color-surface); outline: none; }
.cell-in.num { text-align: right; font-variant-numeric: tabular-nums; font-family: var(--font-mono); }
.cell-in.sel { cursor: pointer; }
td.cell-err .cell-in { background: var(--color-danger-bg, #fbe5e5); border-color: var(--color-danger); }
td.cell-warn .cell-in { background: var(--color-warning-light-9, #fff2cc); border-color: var(--color-warning); }
.void-chk { width: 15px; height: 15px; cursor: pointer; }
.del-btn { cursor: pointer; color: var(--color-text-secondary); padding: 0 6px; }
.del-btn:hover { color: var(--color-danger); }
.empty-row { text-align: center; color: var(--color-text-secondary); padding: 24px !important; }
.total-row td {
  background: var(--color-success-light-9, #e2efda); font-weight: 600;
  color: var(--color-primary); padding: 8px 6px !important;
  border-bottom: none;
}
.total-row .c-num { text-align: right; font-variant-numeric: tabular-nums; }

/* 问题面板 / 发货去向 */
.panels { display: grid; grid-template-columns: 1.4fr 1fr; gap: 12px; align-items: start; }
.issue {
  display: flex; gap: 8px; align-items: baseline; padding: 7px 8px; border-radius: 6px;
  cursor: pointer; flex-wrap: wrap; font-size: 12.5px;
}
.issue:hover { background: var(--color-bg); }
.issue.err .issue-msg { color: var(--color-danger); }
.issue.warn .issue-msg { color: var(--color-warning); }
.issue.info .issue-msg { color: var(--color-text-secondary); }
.issue-msg :deep(b) { font-weight: 600; }
.issue-fix { color: var(--color-text-secondary); font-size: 11.5px; }
.ok-tip { color: var(--color-success); font-size: 13px; padding: 8px; }
.dest-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.dest-table th {
  text-align: left; padding: 6px 8px; color: var(--color-text-secondary);
  border-bottom: 1px solid var(--color-border); font-size: 12px;
}
.dest-table td { padding: 6px 8px; border-bottom: 1px solid var(--color-border-light, #eef0f4); }
.dest-table .num { text-align: right; font-variant-numeric: tabular-nums; }
.muted { color: var(--color-text-secondary); }

/* 弹窗内容 */
.hint { font-size: 12.5px; color: var(--color-text-secondary); margin-bottom: 10px; line-height: 1.7; }
.mono { font-family: var(--font-mono); }
.paste-area {
  width: 100%; min-height: 160px; font-family: var(--font-mono); font-size: 12.5px;
  border: 1px solid var(--color-border); border-radius: 6px; padding: 8px; resize: vertical;
}
.paste-fields { display: flex; gap: 12px; margin-top: 10px; flex-wrap: wrap; }
.paste-fields :deep(.xxl-form-item) { flex: 1; min-width: 150px; }
.export-list { display: flex; flex-direction: column; gap: 6px; max-height: 320px; overflow: auto; }
.export-item {
  display: flex; align-items: center; gap: 10px; padding: 8px 10px;
  border: 1px solid var(--color-border); border-radius: 6px; cursor: pointer; font-size: 13px;
}
.export-item:hover { background: var(--color-bg); }
.export-item .muted { margin-left: auto; }
.group-table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
.group-table th {
  text-align: left; padding: 6px 8px; color: var(--color-text-secondary);
  border-bottom: 1px solid var(--color-border); font-size: 12px;
}
.group-table td { padding: 5px 6px; border-bottom: 1px solid var(--color-border-light, #eef0f4); }
.g-name { width: 130px; }
.group-table .num { text-align: right; font-variant-numeric: tabular-nums; }
.note-area {
  width: 100%; min-height: 110px; font-family: inherit; font-size: 12.5px;
  border: 1px solid var(--color-border); border-radius: 6px; padding: 8px; resize: vertical;
}

/* 工作流说明 */
.doc { max-height: 60vh; overflow: auto; }
.doc-p { font-size: 12.5px; color: var(--color-text-secondary); line-height: 1.8; margin-bottom: 10px; }
.doc-h { color: var(--color-primary); margin: 14px 0 6px; font-size: 13px; }
.doc-table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 8px; }
.doc-table th, .doc-table td { border: 1px solid var(--color-border); padding: 5px 8px; text-align: left; }
.doc-table th { background: var(--color-bg); color: var(--color-text-secondary); }
.doc-ol { font-size: 12.5px; padding-left: 20px; line-height: 1.9; color: var(--color-text-secondary); }
</style>
