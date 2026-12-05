import { Router } from 'express';
import { getUserSummary } from '../controllers/balanceController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);
router.get('/', getUserSummary);

export default router;