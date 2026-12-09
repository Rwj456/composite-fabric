<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      :title="isNew ? '新建细码单' : '细码单录入'"
    >
      <template #right>
        <van-button
          v-if="auth.canWrite"
          size="small"
          type="primary"
          :loading="saving"
          @click="save"
        >保存</van-button>
      </template>
    </van-nav-bar>

    <div class="m-page-body">
      <!-- 单据头 -->
      <div class="m-card">
        <van-cell-group inset>
          <van-field v-model="state.title" label="标题" placeholder="细码单标题" required />
          <van-field v-model="state.sheet_date" label="单据日期" type="date" required />
          <van-field v-model="state.note" label="说明" type="textarea" placeholder="选填" rows="2" />
        </van-cell-group>
      </div>

      <!-- 发货组管理 -->
      <div class="m-card">
        <div class="card-head">
          <span class="card-title">发货组</span>
          <van-button v-if="auth.canWrite" size="mini" type="primary" plain @click="addGroup">+ 新增</van-button>
        </div>
        <div v-if="state.ship_groups.length === 0" class="hint">未建发货组（全部卷计入「未指定」）</div>
        <div v-for="g in state.ship_groups" :key="g.id" class="group-row">
          <van-field v-model="g.name" label="组名" placeholder="组名" />
          <van-field
            :model-value="groupCustomerLabel(g)"
            is-link
            readonly
            label="收货客户"
            placeholder="未指定"
            @click="openGroupCustomer(g)"
          />
          <van-icon name="delete-o" class="group-del" @click="removeGroup(g)" />
        </div>
      </div>

      <!-- 栏段列表 -->
      <div class="m-card">
        <div class="card-head">
          <span class="card-title">品类栏段</span>
          <van-button v-if="auth.canWrite" size="mini" type="primary" plain @click="addSection">+ 新增栏段</van-button>
        </div>

        <div v-if="state.sections.length === 0" class="hint">还没有栏段，点「+ 新增栏段」开始录入</div>

        <div v-for="(sec, si) in state.sections" :key="si" class="section-block">
          <div class="section-head">
            <van-field v-model="sec.name" placeholder="品类名称（如：黑白格）" class="sec-name" />
            <van-icon
              v-if="auth.canWrite && state.sections.length > 1"
              name="delete-o"
              class="section-del"
              @click="removeSection(si)"
            />
          </div>
          <van-field v-model="sec.section_date" label="批次日期" type="date" placeholder="选填" />

          <!-- 卷行列表 -->
          <div class="roll-list">
            <div v-for="(r, ri) in sec.rolls" :key="r._key" class="roll-row" :class="{ 'is-void': r.is_void }">
              <div class="roll-row__index">{{ ri + 1 }}</div>
              <van-field v-model="r.roll_no" placeholder="卷号" class="roll-in" input-align="center" />
              <van-field v-model="r.meters" placeholder="米数" type="number" class="roll-in" input-align="center" />
              <van-field v-model="r.kilograms" placeholder="公斤" type="number" class="roll-in" input-align="center" />
              <van-field
                :model-value="rollGroupLabel(r)"
                is-link
                readonly
                placeholder="发货组"
                class="roll-group"
                @click="openRollGroup(r)"
              />
              <van-checkbox v-model="r.is_void" class="roll-void" @change="onVoidChange" />
              <van-icon
                v-if="auth.canWrite"
                name="cross"
                class="roll-del"
                @click="removeRoll(si, ri)"
              />
            </div>
          </div>

          <!-- 栏段操作 -->
          <div class="section-actions">
            <van-button v-if="auth.canWrite" size="mini" @click="addRolls(si, 10)">加 10 行</van-button>
            <van-button v-if="auth.canWrite" size="mini" @click="addRolls(si, 1)">加 1 行</van-button>
            <van-button v-if="auth.canWrite" size="mini" @click="openAutoNumber(si)">自动编号</van-button>
            <span class="section-sum">{{ sectionSummary(sec) }}</span>
          </div>

          <!-- 查错问题 -->
          <div v-if="secIssues(si).length" class="issues">
            <div v-for="(it, idx) in secIssues(si)" :key="idx" class="issue" :class="it.level">
              <van-tag :type="it.level === 'err' ? 'danger' : it.level === 'warn' ? 'warning' : 'info'" size="mini">{{ it.tag }}</van-tag>
              <!-- eslint-disable-next-line vue/no-v-html -->
              <span class="issue-msg" v-html="it.msg"></span>
            </div>
          </div>
        </div>
      </div>

      <!-- 底部统计 -->
      <div class="m-card stats-card">
        <div class="stats-row">
          <div class="stat"><span class="stat__v">{{ stats.sectionCount }}</span><span class="stat__l">栏段</span></div>
          <div class="stat"><span class="stat__v">{{ stats.rollCount }}</span><span class="stat__l">总卷数</span></div>
          <div class="stat"><span class="stat__v">{{ stats.totalMeters.toFixed(1) }}</span><span class="stat__l">米数</span></div>
          <div class="stat"><span class="stat__v">{{ stats.totalKg.toFixed(1) }}</span><span class="stat__l">公斤</span></div>
        </div>
      </div>
    </div>

    <!-- 发货组客户选择器 -->
    <van-popup v-model:show="showGroupCustomerPicker" position="bottom" round>
      <van-picker
        :columns="groupCustomerColumns"
        @confirm="onGroupCustomerConfirm"
        @cancel="showGroupCustomerPicker = false"
        @click-cancel="showGroupCustomerPicker = false"
      />
    </van-popup>

    <!-- 卷行发货组选择器 -->
    <van-popup v-model:show="showRollGroupPicker" position="bottom" round>
      <van-picker
        :columns="rollGroupColumns"
        @confirm="onRollGroupConfirm"
        @cancel="showRollGroupPicker = false"
        @click-cancel="showRollGroupPicker = false"
      />
    </van-popup>

    <!-- 自动编号弹窗 -->
    <van-popup v-model:show="showAutoNumber" position="bottom" round>
      <div class="auto-number">
        <div class="auto-number__title">自动编号</div>
        <van-field v-model="autoStart" label="起始卷号" type="digit" placeholder="如 1" />
        <div class="auto-number__hint">按行序顺延：{{ autoStart }}、{{ Number(autoStart || 0) + 1 }}、{{ Number(autoStart || 0) + 2 }} …（含作废行）</div>
        <div class="auto-number__actions">
          <van-button block plain @click="showAutoNumber = false">取消</van-button>
          <van-button block type="primary" @click="doAutoNumber">确定</van-button>
        </div>
      </div>
    </van-popup>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { showToast, showConfirmDialog } from 'vant';
import { finishedSheetApi } from '@composite-fabric/api';
import { customerApi } from '@composite-fabric/api';
import { checkSection } from '@/utils/finishedSheetCheck.js';
import { useAuthStore } from '@/stores/auth.js';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const isNew = computed(() => route.name === 'finished-sheet-new');
const saving = ref(false);

let _seq = 0;
const uid = () => `k${++_seq}_${Math.random().toString(36).slice(2, 7)}`;
let tempGroupSeq = 0;

const num = (v) => (v === '' || v === null || v === undefined) ? null : (isFinite(Number(v)) ? Number(v) : null);
const r1 = (v) => Math.round((v + Number.EPSILON) * 10) / 10;

function emptyRow() {
  return { _key: uid(), roll_no: '', meters: '', kilograms: '', is_void: false, ship_group_id: null };
}

const state = reactive({
  id: null,
  title: '',
  sheet_date: '',
  note: '',
  density: 1.02,
  ship_groups: [],   // { id, name, customer_id, remark }
  sections: [],     // { name, section_date, rolls: [...] }
});

// 客户下拉
const customers = ref([]);
const customerOptions = computed(() => [
  { text: '未指定', value: null },
  ...customers.value.map((c) => ({ text: c.short_name || c.name, value: c.id })),
]);

function groupCustomerLabel(g) {
  if (!g.customer_id) return '';
  const c = customers.value.find((x) => x.id === g.customer_id);
  return c ? (c.short_name || c.name) : '';
}

// 发货组客户选择器
const showGroupCustomerPicker = ref(false);
const editingGroup = ref(null);
const groupCustomerColumns = computed(() => customerOptions.value);

function openGroupCustomer(g) {
  if (!auth.canWrite) return;
  editingGroup.value = g;
  showGroupCustomerPicker.value = true;
}
function onGroupCustomerConfirm({ selectedOptions }) {
  if (editingGroup.value) editingGroup.value.customer_id = selectedOptions[0]?.value ?? null;
  showGroupCustomerPicker.value = false;
}

// 卷行发货组选择器
const showRollGroupPicker = ref(false);
const editingRoll = ref(null);
const rollGroupColumns = computed(() => [
  { text: '未指定', value: null },
  ...state.ship_groups.map((g) => ({ text: `${g.name} · ${groupCustomerLabel(g) || '未指定'}`, value: g.id })),
]);

function rollGroupLabel(r) {
  if (r.ship_group_id == null) return '';
  const g = state.ship_groups.find((x) => String(x.id) === String(r.ship_group_id));
  return g ? g.name : '';
}

function openRollGroup(r) {
  if (!auth.canWrite) return;
  if (state.ship_groups.length === 0) { showToast('请先创建发货组'); return; }
  editingRoll.value = r;
  showRollGroupPicker.value = true;
}
function onRollGroupConfirm({ selectedOptions }) {
  if (editingRoll.value) editingRoll.value.ship_group_id = selectedOptions[0]?.value ?? null;
  showRollGroupPicker.value = false;
}

// 统计
const validRolls = (sec) => (sec?.rolls ?? []).filter((r) => !r.is_void && num(r.meters) !== null && num(r.kilograms) !== null);

const stats = computed(() => {
  let rollCount = 0, totalMeters = 0, totalKg = 0;
  for (const sec of state.sections) {
    for (const r of validRolls(sec)) {
      rollCount += 1;
      totalMeters += num(r.meters);
      totalKg = r1(totalKg + num(r.kilograms));
    }
  }
  return { sectionCount: state.sections.length, rollCount, totalMeters, totalKg };
});

function sectionSummary(sec) {
  const rolls = validRolls(sec);
  const m = rolls.reduce((a, r) => a + num(r.meters), 0);
  const k = r1(rolls.reduce((a, r) => a + num(r.kilograms), 0));
  return `${rolls.length} 卷 · ${m.toFixed(1)}m · ${k.toFixed(1)}kg`;
}

// 查错（每栏段独立）
function secIssues(si) {
  const sec = state.sections[si];
  if (!sec) return [];
  const rows = sec.rolls.map((r) => ({ rollNo: r.roll_no, meters: num(r.meters), kilograms: num(r.kilograms), isVoid: !!r.is_void }));
  return checkSection(rows).filter((it) => it.level === 'err' || it.level === 'warn').slice(0, 5);
}

// ---- 编辑操作 ----
function addGroup() {
  tempGroupSeq += 1;
  state.ship_groups.push({ id: `g${tempGroupSeq}`, name: `组${tempGroupSeq}`, customer_id: null, remark: '' });
}

async function removeGroup(g) {
  try {
    await showConfirmDialog({ title: '确认删除', message: `删除组「${g.name}」？组内卷将归入「未指定」。`, confirmButtonColor: '#ee0a24' });
  } catch { return; }
  for (const sec of state.sections) {
    for (const r of sec.rolls) if (String(r.ship_group_id ?? '') === String(g.id)) r.ship_group_id = null;
  }
  state.ship_groups = state.ship_groups.filter((x) => x.id !== g.id);
}

function addSection() {
  const today = new Date();
  const p = (n) => String(n).padStart(2, '0');
  state.sections.push({
    name: `栏段 ${state.sections.length + 1}`,
    section_date: `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`,
    rolls: Array.from({ length: 10 }, emptyRow),
  });
}

async function removeSection(si) {
  const sec = state.sections[si];
  try {
    await showConfirmDialog({ title: '确认删除', message: `删除栏段「${sec.name || '未命名'}」及其 ${sec.rolls.length} 行数据？`, confirmButtonColor: '#ee0a24' });
  } catch { return; }
  state.sections.splice(si, 1);
}

function addRolls(si, n) {
  const sec = state.sections[si];
  if (!sec) return;
  for (let i = 0; i < n; i++) sec.rolls.push(emptyRow());
}

function removeRoll(si, ri) {
  state.sections[si]?.rolls.splice(ri, 1);
}

function onVoidChange() { /* 作废切换即触发响应式更新 */ }

// 自动编号
const showAutoNumber = ref(false);
const autoStart = ref('1');
const autoSectionIdx = ref(0);

function openAutoNumber(si) {
  const first = num(state.sections[si]?.rolls?.[0]?.roll_no);
  autoStart.value = first !== null ? String(first) : '1';
  autoSectionIdx.value = si;
  showAutoNumber.value = true;
}

function doAutoNumber() {
  const v = num(autoStart.value);
  if (v === null) { showToast('请输入数字'); return; }
  const sec = state.sections[autoSectionIdx.value];
  if (!sec) return;
  sec.rolls.forEach((r, i) => { r.roll_no = String(v + i); });
  showAutoNumber.value = false;
  showToast({ type: 'success', message: `已编号 ${v} – ${v + sec.rolls.length - 1}` });
}

// ---- 保存（后端契约为 camelCase：shipGroups/sheetDate/sectionDate/rollNo/shipGroupId） ----
function buildPayload() {
  return {
    title: state.title.trim(),
    sheetDate: state.sheet_date,
    note: state.note || null,
    density: state.density,
    shipGroups: state.ship_groups.map((g) => ({
      id: g.id,
      name: g.name,
      customerId: g.customer_id ?? null,
      remark: g.remark ?? '',
    })),
    sections: state.sections.map((s) => ({
      name: s.name,
      sectionDate: s.section_date || null,
      rolls: s.rolls
        .filter((r) => r.roll_no !== '' || num(r.meters) !== null || num(r.kilograms) !== null || r.is_void)
        .map((r) => ({
          rollNo: String(r.roll_no ?? '').trim(),
          meters: num(r.meters),
          kilograms: num(r.kilograms),
          isVoid: !!r.is_void,
          shipGroupId: r.ship_group_id ?? null,
        })),
    })),
  };
}

async function save() {
  if (!state.title.trim()) { showToast('请填写单据标题'); return; }
  if (!state.sections.length) { showToast('至少需要一个栏段'); return; }
  saving.value = true;
  try {
    const payload = buildPayload();
    let saved;
    if (state.id) {
      saved = await finishedSheetApi.update(state.id, payload);
    } else {
      saved = await finishedSheetApi.create(payload);
      if (saved?.id) {
        state.id = saved.id;
        router.replace({ name: 'finished-sheet-edit', params: { id: saved.id } });
      }
    }
    // 同步服务端生成的发货组真实 id
    if (saved?.shipGroups) {
      const map = new Map();
      state.ship_groups.forEach((g, i) => {
        const real = saved.shipGroups[i]?.id;
        if (real !== undefined) map.set(String(g.id), real);
      });
      for (const sec of state.sections) {
        for (const r of sec.rolls) {
          if (r.ship_group_id != null && map.has(String(r.ship_group_id))) r.ship_group_id = map.get(String(r.ship_group_id));
        }
      }
      state.ship_groups.forEach((g, i) => {
        const real = saved.shipGroups[i]?.id;
        if (real !== undefined) g.id = real;
      });
    }
    showToast({ type: 'success', message: '已保存' });
  } catch { /* 全局 Toast */ }
  finally { saving.value = false; }
}

// ---- 加载 ----
async function load() {
  if (isNew.value) {
    const today = new Date();
    const p = (n) => String(n).padStart(2, '0');
    state.title = '';
    state.sheet_date = `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`;
    state.sections.push({ name: '栏段 1', section_date: state.sheet_date, rolls: Array.from({ length: 10 }, emptyRow) });
    return;
  }
  const id = Number(route.params.id);
  if (!id) { router.replace({ name: 'finished-sheets' }); return; }
  const data = await finishedSheetApi.detail(id);
  state.id = data.id;
  state.title = data.title || '';
  state.sheet_date = data.sheetDate || '';
  state.note = data.note ?? '';
  state.density = data.density ?? 1.02;
  state.ship_groups = (data.shipGroups ?? []).map((g) => ({
    id: g.id,
    name: g.name || '',
    customer_id: g.customerId ?? null,
    remark: g.remark ?? '',
  }));
  state.sections = (data.sections ?? []).map((s) => ({
    name: s.name || '',
    section_date: s.sectionDate ?? '',
    rolls: (s.rolls ?? []).map((r) => ({
      _key: uid(),
      roll_no: r.rollNo ?? '',
      meters: r.meters ?? '',
      kilograms: r.kilograms ?? '',
      is_void: !!r.isVoid,
      ship_group_id: r.shipGroupId ?? null,
    })),
  }));
  if (!state.sections.length) state.sections.push({ name: '栏段 1', section_date: state.sheet_date, rolls: Array.from({ length: 10 }, emptyRow) });
}

onMounted(async () => {
  try { customers.value = await customerApi.options() || []; }
  catch { /* 客户选项失败不阻塞 */ }
  try { await load(); } catch { showToast('加载失败'); }
});
</script>

<style scoped>
.m-page { padding: 0; min-height: 100vh; background: var(--m-bg); }
.m-page-body { padding: var(--sp-3); }

.m-card { margin-bottom: var(--sp-3); }
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-3) var(--sp-4);
  border-bottom: 1px solid var(--m-border);
}
.card-title { font-size: var(--fs-lg); font-weight: 600; }
.hint { padding: var(--sp-3) var(--sp-4); font-size: var(--fs-sm); color: var(--m-text-tertiary); }

/* 发货组 */
.group-row {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-2) var(--sp-4);
  border-bottom: 1px solid var(--m-border);
}
.group-row:last-child { border-bottom: none; }
.group-row :deep(.van-cell) { padding: 6px 0; }
.group-del { font-size: 18px; color: var(--m-text-tertiary); padding: 8px; flex-shrink: 0; }

/* 栏段 */
.section-block { padding: var(--sp-3) var(--sp-4); border-bottom: 1px solid var(--m-border); }
.section-block:last-child { border-bottom: none; }
.section-head { display: flex; align-items: center; gap: var(--sp-2); margin-bottom: var(--sp-2); }
.sec-name { flex: 1; }
.sec-name :deep(.van-cell) { padding: 8px 0; }
.section-del { font-size: 18px; color: var(--m-text-tertiary); padding: 8px; flex-shrink: 0; }

/* 卷行 */
.roll-list { margin-top: var(--sp-2); }
.roll-row {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 0;
}
.roll-row.is-void { opacity: 0.5; }
.roll-row__index {
  width: 22px;
  text-align: center;
  font-size: var(--fs-xs);
  color: var(--m-text-tertiary);
  flex-shrink: 0;
}
.roll-in { flex: 1; min-width: 0; }
.roll-in :deep(.van-cell) { padding: 6px 4px; }
.roll-in :deep(.van-field__control) { text-align: center; font-size: var(--fs-sm); }
.roll-group { width: 90px; flex-shrink: 0; }
.roll-group :deep(.van-cell) { padding: 6px 4px; font-size: var(--fs-xs); }
.roll-void { flex-shrink: 0; }
.roll-del { font-size: 16px; color: var(--m-text-tertiary); padding: 6px 2px; flex-shrink: 0; }

.section-actions {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  margin-top: var(--sp-2);
  flex-wrap: wrap;
}
.section-sum { margin-left: auto; font-size: var(--fs-xs); color: var(--m-text-secondary); font-family: var(--font-mono); }

/* 查错 */
.issues { margin-top: var(--sp-2); }
.issue {
  display: flex;
  align-items: baseline;
  gap: var(--sp-2);
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  font-size: var(--fs-xs);
}
.issue.err .issue-msg { color: var(--loss-bad); }
.issue.warn .issue-msg { color: var(--loss-warn); }
.issue-msg { flex: 1; }

/* 统计 */
.stats-card { padding: var(--sp-3); }
.stats-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--sp-2); text-align: center; }
.stat__v { display: block; font-family: var(--font-mono); font-size: var(--fs-lg); font-weight: 600; }
.stat__l { display: block; font-size: var(--fs-xs); color: var(--m-text-tertiary); margin-top: 2px; }

/* 自动编号 */
.auto-number { padding: var(--sp-4); }
.auto-number__title { font-size: var(--fs-lg); font-weight: 600; margin-bottom: var(--sp-3); text-align: center; }
.auto-number__hint { margin-top: var(--sp-2); font-size: var(--fs-xs); color: var(--m-text-tertiary); }
.auto-number__actions { display: flex; gap: var(--sp-3); margin-top: var(--sp-4); }
</style>