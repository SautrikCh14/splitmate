import { Router } from 'express';
import { register, google, verify, resend, login, logout, logoutEverywhere, me } from '../controllers/authController.js';
import { validate } from '../middleware/validateMiddleware.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { registerSchema, loginSchema, verifyEmailSchema, resendSchema, googleSchema } from '../validators/authValidators.js';

const router = Router();

router.post('/register', authLimiter, validate(registerSchema), register);
router.post('/login', authLimiter, validate(loginSchema), login);
router.post('/google', authLimiter, validate(googleSchema), google);
router.post('/verify-email', authLimiter, validate(verifyEmailSchema), verify);
router.post('/resend-verification', authLimiter, validate(resendSchema), resend);
router.post('/logout', logout);
router.post('/logout-all', requireAuth, logoutEverywhere);
router.get('/me', requireAuth, me);

export default router;