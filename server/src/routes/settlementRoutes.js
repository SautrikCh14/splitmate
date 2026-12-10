import { Router } from 'express';
import * as settlements from '../controllers/settlementController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validate, validateQuery } from '../middleware/validateMiddleware.js';
import { createSettlementSchema, listSettlementsSchema } from '../validators/settlementValidators.js';

const router = Router();

router.use(requireAuth);

router.get('/', validateQuery(listSettlementsSchema), settlements.listSettlements);
router.post('/', validate(createSettlementSchema), settlements.createSettlement);
router.get('/:id', settlements.getSettlement);
router.post('/:id/void', settlements.voidSettlement);

export default router;