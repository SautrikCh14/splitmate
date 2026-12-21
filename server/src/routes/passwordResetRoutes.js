import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as reset from '../controllers/passwordResetController.js';
import { validate } from '../middleware/validateMiddleware.js';
import { isResetEnabled } from '../utils/resetToken.js';
import { forgotPasswordSchema, resetPasswordSchema } from '../validators/resetValidators.js';

const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { message: 'Too many attempts. Please try again in a few minutes.' },
});

const router = Router();

router.use(['/forgot-password', '/reset-password'], (req, res, next) => {
  if (isResetEnabled(process.env.NODE_ENV)) return next();
  return res.status(404).json({ message: 'Not found' });
});

router.post('/forgot-password', resetLimiter, validate(forgotPasswordSchema), reset.forgotPassword);
router.post('/reset-password', resetLimiter, validate(resetPasswordSchema), reset.resetPassword);

export default router;