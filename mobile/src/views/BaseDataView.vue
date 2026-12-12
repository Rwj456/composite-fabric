<template>
  <div class="m-page">
    <div class="m-page-header">
      <h2 class="m-page-title">基础数据</h2>
    </div>

    <van-cell-group inset style="margin-bottom: 12px;">
      <van-cell
        v-for="item in entries"
        :key="item.name"
        :title="item.title"
        :label="item.desc"
        is-link
        @click="$router.push({ name: item.name })"
      >
        <template #icon>
          <div class="entry-icon">
            <van-icon :name="item.icon" />
          </div>
        </template>
      </van-cell>
    </van-cell-group>
  </div>
</template>

<script setup>
const entries = [
  { name: 'customers', title: '客户管理', desc: '客户档案与联系方式', icon: 'contact' },
  { name: 'suppliers', title: '供应商管理', desc: '供应商档案与分类', icon: 'records' },
  { name: 'machines', title: '机台管理', desc: '机台设备与统计', icon: 'setting-o' },
  { name: 'color-codes', title: '色号管理', desc: '色号编码与分类', icon: 'label-o' },
  { name: 'customer-colors', title: '生产单元', desc: '客户+色号组合矩阵', icon: 'apps-o' },
];
</script>

<style scoped>
.m-page {
  padding: var(--sp-4);
  padding-bottom: calc(50px + var(--sp-4));
}
</style>
