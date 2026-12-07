/**
 * 结构化 JSON 日志：每行一条 JSON，携带 requestId / 时间 / 级别 / 消息。
 * 敏感字段（password/token/authorization 等）自动脱敏，绝不落盘。
 */

const SENSITIVE = new Set([
  'password',
  'newpassword',
  'oldpassword',
  'token',
  'accesstoken',
  'refreshtoken',
  'authorization',
  'secret',
  'cookie',
]);

const LEVEL_WEIGHT = { debug: 10, info: 20, warn: 30, error: 40 };
const MIN_LEVEL = process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug');

function redact(value, depth = 0) {
  if (depth > 4 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = SENSITIVE.has(k.toLowerCase()) ? '[REDACTED]' : redact(v, depth + 1);
  }
  return out;
}

function emit(level, message, meta = {}) {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[MIN_LEVEL]) return;
  const record = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...redact(meta),
  };
  const line = JSON.stringify(record);
  if (level === 'error') process.stderr.write(line + '\n');
  else process.stdout.write(line + '\n');
}

export const logger = {
  debug: (msg, meta) => emit('debug', msg, meta),
  info: (msg, meta) => emit('info', msg, meta),
  warn: (msg, meta) => emit('warn', msg, meta),
  error: (msg, meta) => emit('error', msg, meta),
  /** 派生一个带固定上下文的 logger（如 requestId） */
  child(base) {
    return {
      debug: (msg, meta) => emit('debug', msg, { ...base, ...meta }),
      info: (msg, meta) => emit('info', msg, { ...base, ...meta }),
      warn: (msg, meta) => emit('warn', msg, { ...base, ...meta }),
      error: (msg, meta) => emit('error', msg, { ...base, ...meta }),
    };
  },
};

export default logger;
