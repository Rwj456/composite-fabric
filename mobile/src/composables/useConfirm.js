/**
 * useConfirm — 危险操作确认弹窗 composable。
 *
 * 收敛 10+ 处重复的 showConfirmDialog 调用（删除/停用/撤销）。
 * 取消时返回 false 不抛错，调用方只需 if (!ok) return。
 */
import { showConfirmDialog } from 'vant';

/** 危险色统一取自全局令牌对应的 Vant danger 色，不再散落硬编码 */
const DANGER_COLOR = '#ee0a24';

/**
 * @param {{ title?: string, message: string }} opts message 必填
 * @returns {Promise<boolean>} 用户确认返回 true，取消返回 false
 */
export async function confirmAction({ title = '确认操作', message }) {
  try {
    await showConfirmDialog({ title, message, confirmButtonColor: DANGER_COLOR });
    return true;
  } catch {
    return false;
  }
}

export default confirmAction;