<template>
  <div class="xxl-table">
    <el-table
      v-loading="loading"
      :data="data"
      :row-key="rowKey"
      :height="height"
      :max-height="maxHeight"
      :show-summary="showSummary"
      :summary-method="summaryMethod"
      :default-sort="defaultSort"
      :row-class-name="rowClassName"
      :span-method="spanMethod"
      border
      stripe
      size="default"
      class="xxl-table__inner"
      @selection-change="$emit('selection-change', $event)"
      @sort-change="$emit('sort-change', $event)"
      @row-click="$emit('row-click', $event)"
    >
      <el-table-column v-if="selectable" type="selection" width="42" reserve-selection />

      <el-table-column
        v-for="col in columns"
        :key="col.prop || col.label"
        :prop="col.prop"
        :label="col.label"
        :width="col.width"
        :min-width="col.minWidth"
        :fixed="col.fixed"
        :sortable="col.sortable"
        :align="col.align || (col.num ? 'right' : 'left')"
        :header-align="col.headerAlign || col.align || (col.num ? 'right' : 'left')"
        :show-overflow-tooltip="col.tooltip !== false"
      >
        <template #default="scope">
          <!-- 1) 损耗/分档单元格 -->
          <XxlNumCell
            v-if="col.num"
            :value="scope.row[col.prop]"
            :kind="col.kind || 'weight'"
            :level="col.levelProp ? scope.row[col.levelProp] : ''"
            :suffix="col.suffix || ''"
          />
          <!-- 2) 自定义插槽 -->
          <slot v-else-if="$slots[col.prop]" :name="col.prop" :row="scope.row" :index="scope.$index" />
          <!-- 3) 状态标签 -->
          <XxlTag
            v-else-if="col.tag"
            :content="scope.row[col.prop] ?? '—'"
            :type="tagType(scope.row, col)"
          />
          <!-- 4) 默认文本 -->
          <span v-else>{{ formatCell(scope.row, col) }}</span>
        </template>
      </el-table-column>

      <el-table-column
        v-if="$slots.actions"
        label="操作"
        :width="actionWidth"
        fixed="right"
        align="center"
      >
        <template #default="scope">
          <slot name="actions" :row="scope.row" :index="scope.$index" />
        </template>
      </el-table-column>

      <template #empty>
        <XxlEmpty :description="emptyText" :loading="loading" />
      </template>
    </el-table>

    <div v-if="pagination" class="xxl-table__pager">
      <el-pagination
        background
        layout="total, sizes, prev, pager, next, jumper"
        :total="total"
        :current-page="page"
        :page-size="pageSize"
        :page-sizes="[10, 20, 50, 100]"
        style="justify-content: flex-end;"
        @update:current-page="$emit('update:page', $event)"
        @update:page-size="$emit('update:pageSize', $event)"
        @current-change="$emit('page-change', $event)"
      />
    </div>
  </div>
</template>

<script setup>
import XxlNumCell from '../l1/XxlNumCell.vue';
import XxlTag from '../l1/XxlTag.vue';
import XxlEmpty from './XxlEmpty.vue';
import { statusTagType, fmtDate, fmtDateTime } from '@/utils/format.js';

/**
 * XxlDataTable · L2 数据表格
 * columns[]: { prop, label, width, minWidth, fixed, sortable, align,
 *              num(等宽数字), kind(weight|money|rate|int), levelProp(损耗分档字段),
 *              tag(状态标签), tagMap(可选：值→标签类型), format('date'|'datetime') }
 * 操作列通过 #actions 插槽提供；列自定义用与 prop 同名的插槽。
 */
defineProps({
  columns: { type: Array, required: true },
  data: { type: Array, default: () => [] },
  loading: Boolean,
  rowKey: { type: String, default: 'id' },
  height: { type: [String, Number], default: undefined },
  maxHeight: { type: [String, Number], default: undefined },
  selectable: Boolean,
  pagination: Boolean,
  total: { type: Number, default: 0 },
  page: { type: Number, default: 1 },
  pageSize: { type: Number, default: 20 },
  emptyText: { type: String, default: '暂无数据' },
  actionWidth: { type: [String, Number], default: 180 },
  showSummary: Boolean,
  summaryMethod: { type: Function, default: undefined },
  defaultSort: { type: Object, default: undefined },
  rowClassName: { type: Function, default: undefined },
  spanMethod: { type: Function, default: undefined },
});
defineEmits(['update:page', 'update:pageSize', 'page-change', 'selection-change', 'sort-change', 'row-click']);

function tagType(row, col) {
  if (col.tagMap && col.tagMap[row[col.prop]] !== undefined) return col.tagMap[row[col.prop]];
  return statusTagType(row[col.prop]);
}

function formatCell(row, col) {
  const v = row[col.prop];
  if (v === null || v === undefined || v === '') return '—';
  if (col.format === 'date') return fmtDate(v);
  if (col.format === 'datetime') return fmtDateTime(v);
  return v;
}
</script>

<style scoped>
.xxl-table { display: flex; flex-direction: column; gap: var(--space-3); }
.xxl-table__inner :deep(.el-table__header th) {
  background: var(--table-header-bg);
  color: var(--color-text-secondary);
  font-weight: var(--font-weight-medium);
}
.xxl-table__pager { display: flex; justify-content: flex-end; }
</style>
