<template>
  <div class="m-page">
    <div class="m-page-header">
      <h2 class="m-page-title">统计报表</h2>
    </div>

    <van-cell-group inset>
      <van-cell title="损耗报表" label="按生产单元/客户/色号统计损耗" is-link @click="$router.push({ name: 'loss-report' })">
        <template #icon><div class="entry-icon" style="background: #ff4d4f;"><van-icon name="chart-trending-o" /></div></template>
      </van-cell>
      <van-cell title="产量报表" label="产量汇总与加工费统计" is-link @click="$router.push({ name: 'production-report' })">
        <template #icon><div class="entry-icon" style="background: #1677ff;"><van-icon name="pie-o" /></div></template>
      </van-cell>
      <van-cell title="成品库存" label="复合产出与装车库存" is-link @click="$router.push({ name: 'product-stock' })">
        <template #icon><div class="entry-icon" style="background: #52c41a;"><van-icon name="shop-o" /></div></template>
      </van-cell>
    </van-cell-group>
  </div>
</template>

<style scoped>
.m-page {
  padding: var(--sp-4);
  padding-bottom: calc(50px + var(--sp-4));
}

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