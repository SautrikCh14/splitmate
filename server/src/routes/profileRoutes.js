import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as profile from '../controllers/profileController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validate } from '../middleware/validateMiddleware.js';
import { changePasswordSchema, deleteAccountSchema, updateProfileSchema } from '../validators/profileValidators.js';

const sensitiveLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { message: 'Too many attempts. Please try again in a few minutes.' },
});

const router = Router();

router.use(requireAuth);
router.put('/', validate(updateProfileSchema), profile.updateProfile);
router.put('/password', sensitiveLimiter, validate(changePasswordSchema), profile.changePassword);
router.delete('/', sensitiveLimiter, validate(deleteAccountSchema), profile.deleteAccount);

export default router;