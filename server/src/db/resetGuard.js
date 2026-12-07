/**
 * reset 安全闸：`migrate.js --reset` 清库前的确认逻辑。
 *
 * 放行条件（任一满足）：
 * 1. 命令行带 `--yes`（显式确认，供 CI/脚本用）
 * 2. 交互 TTY 下输入确认短语 `reset`
 *
 * 其余情形一律拒绝——非 TTY 且无 --yes 直接拒绝，防止脚本/管道误触发清库。
 */
import readline from 'node:readline/promises';

const PHRASE = 'reset';

/**
 * @param {{argv: string[], isTTY: boolean, ask?: () => Promise<string>}} opts
 *   ask 可注入（测试用）；缺省走 readline 交互。
 * @returns {Promise<{ok: boolean, reason?: string}>}
 */
export async function confirmReset({ argv = process.argv, isTTY = process.stdin.isTTY === true, ask } = {}) {
  if (argv.includes('--yes')) return { ok: true };

  if (!isTTY) {
    return { ok: false, reason: '非交互环境执行 --reset 必须显式带 --yes 确认（该操作会删除全部数据表）' };
  }

  let answer;
  if (ask) {
    answer = await ask();
  } else {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      answer = await rl.question(`⚠️  --reset 将删除全部数据表（含你的业务数据）！\n   输入确认短语 ${PHRASE} 继续，其他任意输入取消：`);
    } finally {
      rl.close();
    }
  }

  if (String(answer).trim() === PHRASE) return { ok: true };
  return { ok: false, reason: `确认短语不匹配，已取消 reset` };
}

export { PHRASE as RESET_PHRASE };
