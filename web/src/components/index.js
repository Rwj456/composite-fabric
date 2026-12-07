/**
 * 组件统一出口。
 * 分层：l1（基础）→ l2（复合）→ l3（业务），上层可组合下层，禁止反向依赖。
 */
export { default as XxlButton } from './l1/XxlButton.vue';
export { default as XxlInput } from './l1/XxlInput.vue';
export { default as XxlNumber } from './l1/XxlNumber.vue';
export { default as XxlSelect } from './l1/XxlSelect.vue';
export { default as XxlDatePicker } from './l1/XxlDatePicker.vue';
export { default as XxlTag } from './l1/XxlTag.vue';
export { default as XxlDivider } from './l1/XxlDivider.vue';
export { default as XxlIcon } from './l1/XxlIcon.vue';
export { default as XxlTooltip } from './l1/XxlTooltip.vue';
export { default as XxlBadge } from './l1/XxlBadge.vue';
export { default as XxlNumCell } from './l1/XxlNumCell.vue';

export { default as XxlSearchBar } from './l2/XxlSearchBar.vue';
export { default as XxlDataTable } from './l2/XxlDataTable.vue';
export { default as XxlFormItem } from './l2/XxlFormItem.vue';
export { default as XxlModal } from './l2/XxlModal.vue';
export { default as XxlStatCard } from './l2/XxlStatCard.vue';
export { default as XxlSteps } from './l2/XxlSteps.vue';
export { default as XxlDescriptions } from './l2/XxlDescriptions.vue';
export { default as XxlEmpty } from './l2/XxlEmpty.vue';
export { default as XxlUpload } from './l2/XxlUpload.vue';
export { default as XxlPanel } from './l2/XxlPanel.vue';

export { default as ProductionUnitPicker } from './l3/ProductionUnitPicker.vue';
export { default as GreyBatchForm } from './l3/GreyBatchForm.vue';
export { default as GreyAllocationPanel } from './l3/GreyAllocationPanel.vue';
export { default as DyeingOrderCard } from './l3/DyeingOrderCard.vue';
export { default as BrushingLossPanel } from './l3/BrushingLossPanel.vue';
export { default as CompositePanel } from './l3/CompositePanel.vue';
export { default as TiedyePanel } from './l3/TiedyePanel.vue';
export { default as LossSummaryTable } from './l3/LossSummaryTable.vue';
export { default as CustomerColorMatrix } from './l3/CustomerColorMatrix.vue';
