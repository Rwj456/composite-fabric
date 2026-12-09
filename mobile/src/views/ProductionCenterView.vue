<template>
  <div class="m-page">
    <div class="m-page-header">
      <h2 class="m-page-title">生产中心</h2>
    </div>

    <!-- 白胚管理 -->
    <div class="section-title">白胚管理</div>
    <van-cell-group inset style="margin-bottom: 12px;">
      <van-cell title="白胚采购" label="批次入库与库存查询" is-link @click="$router.push({ name: 'grey-batches' })">
        <template #icon><div class="entry-icon" style="background: #1677ff;"><van-icon name="records" /></div></template>
      </van-cell>
      <van-cell title="白胚分配" label="面部/底部分配与池管理" is-link @click="$router.push({ name: 'allocations' })">
        <template #icon><div class="entry-icon" style="background: #52c41a;"><van-icon name="share-o" /></div></template>
      </van-cell>
    </van-cell-group>

    <!-- 生产工单 -->
    <div class="section-title">生产工单</div>
    <van-cell-group inset style="margin-bottom: 12px;">
      <van-cell title="印染工单" label="印染进度与产出记录" is-link @click="$router.push({ name: 'dyeing-orders' })">
        <template #icon><div class="entry-icon" style="background: #faad14;"><van-icon name="filter-o" /></div></template>
      </van-cell>
      <van-cell title="扎染工单" label="底部扎染与损耗核算" is-link @click="$router.push({ name: 'tiedye-orders' })">
        <template #icon><div class="entry-icon" style="background: #722ed1;"><van-icon name="flag-o" /></div></template>
      </van-cell>
      <van-cell title="摇绒工单" label="摇绒加工与损耗统计" is-link @click="$router.push({ name: 'brushing-orders' })">
        <template #icon><div class="entry-icon" style="background: #ff4d4f;"><van-icon name="edit" /></div></template>
      </van-cell>
      <van-cell title="复合工单" label="复合加工与成品产出" is-link @click="$router.push({ name: 'composite-orders' })">
        <template #icon><div class="entry-icon" style="background: #13c2c2;"><van-icon name="send-o" /></div></template>
      </van-cell>
    </van-cell-group>

    <!-- 成品管理 -->
    <div class="section-title">成品管理</div>
    <van-cell-group inset>
      <van-cell title="成品细码单" label="细码单录入与查询" is-link @click="$router.push({ name: 'finished-sheets' })">
        <template #icon><div class="entry-icon" style="background: #eb2f96;"><van-icon name="description" /></div></template>
      </van-cell>
    </van-cell-group>
  </div>
</template>

<style scoped>
.m-page {
  padding: var(--sp-4);
  padding-bottom: calc(50px + var(--sp-4));
}

.section-title {
  font-size: var(--fs-sm);
  font-weight: 600;
  color: var(--m-text-secondary);
  margin: var(--sp-4) 0 var(--sp-2);
  padding-left: var(--sp-1);
}
.section-title:first-of-type { margin-top: 0; }

.entry-icon {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 20px;
  flex-shrink: 0;
  margin-right: 12px;
}
</style>