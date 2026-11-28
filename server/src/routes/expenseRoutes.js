import { Router } from 'express';
import * as expenses from '../controllers/expenseController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validate, validateQuery } from '../middleware/validateMiddleware.js';
import { createExpenseSchema, listExpensesSchema, updateExpenseSchema } from '../validators/expenseValidators.js';

const router = Router();

router.use(requireAuth);

router.get('/', validateQuery(listExpensesSchema), expenses.listExpenses);
router.post('/preview', validate(createExpenseSchema), expenses.previewExpense);
router.post('/', validate(createExpenseSchema), expenses.createExpense);
router.get('/:id', expenses.getExpense);
router.put('/:id', validate(updateExpenseSchema), expenses.updateExpense);
router.delete('/:id', expenses.deleteExpense);

export default router;