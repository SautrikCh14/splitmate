export function redact(text) {
  return String(text)
    .replace(/(password|passwordhash|token|tokenhash|secret|authorization|cookie)(["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;})]+)/gi, '$1$2[hidden]')
    .replace(/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g, '[jwt hidden]')
    .replace(/\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/g, '[hash hidden]')
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgres://[hidden]');
}

export function summarizeError(err) {
  const name = typeof err?.name === 'string' ? err.name : 'Error';
  const hidden = name.startsWith('PrismaClient');
  return {
    name,
    ...(err?.code && { code: String(err.code) }),
    message: hidden ? 'Details hidden. See the error code.' : redact(err?.message ?? '').slice(0, 300),
  };
}

export function stackFrames(err) {
  return String(err?.stack ?? '')
    .split('\n')
    .filter((line) => /^\s+at /.test(line))
    .slice(0, 8)
    .map((line) => line.trim());
}

export function logServerError(err, req, log = console.error) {
  log(`[error] ${req.method} ${req.path} user=${req.user?.id ?? '-'}`, summarizeError(err), stackFrames(err));
}