/**
 * @composite-fabric/api — 共享 API 客户端统一出口。
 * web / mobile 两端均从本包导入，杜绝复制粘贴漂移。
 *
 * 用法：
 *   import { request, tokenStore, ErrorCode } from '@composite-fabric/api';
 *   import { customerApi } from '@composite-fabric/api';
 */
export { http, request, tokenStore, ErrorCode, ApiError, setUnauthorizedHandler, setErrorNotifier } from './http.js';
export { authApi } from './auth.js';
export { customerApi } from './customer.js';
export { supplierApi, supplierTypeApi } from './supplier.js';
export { machineApi } from './machine.js';
export { colorCodeApi } from './colorCode.js';
export { customerColorApi } from './customerColor.js';
export { greyBatchApi } from './greyBatch.js';
export { allocationApi } from './allocation.js';
export { dyeingOrderApi } from './dyeingOrder.js';
export { tiedyeOrderApi } from './tiedyeOrder.js';
export { brushingOrderApi } from './brushingOrder.js';
export { compositeOrderApi } from './compositeOrder.js';
export { finishedSheetApi } from './finishedSheet.js';
export { dashboardApi, reportApi } from './dashboard.js';