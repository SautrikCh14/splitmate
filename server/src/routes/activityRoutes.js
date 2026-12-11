import { Router } from 'express';
import { listActivity } from '../controllers/activityController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validateQuery } from '../middleware/validateMiddleware.js';
import { activityQuerySchema } from '../validators/activityValidators.js';

const router = Router();

router.use(requireAuth);
router.get('/', validateQuery(activityQuerySchema), listActivity);

export default router;