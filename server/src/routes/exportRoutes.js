import { Router } from 'express';
import { exportExpenses, exportSettlements } from '../controllers/exportController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validateQuery } from '../middleware/validateMiddleware.js';
import { exportQuerySchema } from '../validators/exportValidators.js';

const router = Router();

router.use(requireAuth);
router.get('/expenses', validateQuery(exportQuerySchema), exportExpenses);
router.get('/settlements', validateQuery(exportQuerySchema), exportSettlements);

export default router;