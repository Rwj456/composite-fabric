/**
 * 看板与报表接口。
 * dashboard.summary() 返回 camelCase：
 *   units{total,pending,inProgress,done}
 *   inventory{totalRolls,totalWeight,allocatedRolls,allocatedWeight,remainRolls,remainWeight}
 *   pendingOrders{dyeing,brushing,total}
 *   loss{monthLossRate,monthLossRatePercent,monthLossLevel, allLossRate,...,distribution{good,warn,bad}}
 *   recent{dyeingOrders[],brushingOrders[]}
 */
import { request } from '@composite-fabric/api/http';

export const dashboardApi = {
  summary: () => request.get('/dashboard/summary'),
};

export const reportApi = {
  /**
   * 损耗汇总。
   * @param {object} params { groupBy: 'unit'|'customer'|'color', customerId?, colorCodeId?,
   *                           keyword?, hasBrushing?: 'true'|'false' }
   * @returns { groupBy, summary{...}, list[], total }
   */
  loss: (params) => request.get('/dashboard/reports/loss', params),

  /** 产量汇总 → { list[], total, summary{ totalGreyWeight, totalBrushWeight, totalProcessingFee, unitCount } } */
  production: (params) => request.get('/dashboard/reports/production', params),
};

export default dashboardApi;
