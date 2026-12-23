import rateLimit from 'express-rate-limit';

const isTest = () => process.env.NODE_ENV === 'test';

export function createLimiter({ windowMs, limit, message, skip = isTest }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip,
    message: { message },
  });
}

export function createApiLimiter({ windowMs = 15 * 60 * 1000, limit = 1000, enabled = () => !isTest() } = {}) {
  return createLimiter({
    windowMs,
    limit,
    message: 'Too many requests. Please slow down and try again in a few minutes.',
    skip: (req) => !enabled() || req.path === '/health',
  });
}

export function createPreviewLimiter({ windowMs = 60 * 1000, limit = 120, enabled = () => !isTest() } = {}) {
  return createLimiter({
    windowMs,
    limit,
    message: 'Too many previews. Please wait a moment.',
    skip: () => !enabled(),
  });
}

export const apiLimiter = createApiLimiter();
export const previewLimiter = createPreviewLimiter();