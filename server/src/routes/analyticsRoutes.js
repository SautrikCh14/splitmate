import { Router } from 'express';
import { getAnalytics } from '../controllers/analyticsController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validateQuery } from '../middleware/validateMiddleware.js';
import { analyticsQuerySchema } from '../validators/analyticsValidators.js';

const router = Router();

router.use(requireAuth);
router.get('/', validateQuery(analyticsQuerySchema), getAnalytics);

export default router;