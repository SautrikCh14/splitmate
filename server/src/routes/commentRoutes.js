import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as comments from '../controllers/commentController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validate } from '../middleware/validateMiddleware.js';
import { commentSchema } from '../validators/commentValidators.js';

const commentLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { message: 'You are commenting too fast. Please wait a moment.' },
});

const router = Router();

router.get('/expenses/:expenseId/comments', requireAuth, comments.listComments);
router.post('/expenses/:expenseId/comments', requireAuth, commentLimiter, validate(commentSchema), comments.addComment);
router.put('/comments/:id', requireAuth, commentLimiter, validate(commentSchema), comments.editComment);
router.delete('/comments/:id', requireAuth, comments.deleteComment);

export default router;