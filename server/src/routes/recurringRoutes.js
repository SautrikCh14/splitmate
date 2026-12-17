import { Router } from 'express';
import * as recurring from '../controllers/recurringController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validate } from '../middleware/validateMiddleware.js';
import { createRecurringSchema, updateRecurringSchema } from '../validators/recurringValidators.js';

const router = Router();

router.use(requireAuth);
router.get('/', recurring.listRecurring);
router.post('/', validate(createRecurringSchema), recurring.createRecurring);
router.put('/:id', validate(updateRecurringSchema), recurring.updateRecurring);
router.post('/:id/pause', recurring.pauseRecurring);
router.post('/:id/resume', recurring.resumeRecurring);
router.delete('/:id', recurring.deleteRecurring);

export default router;