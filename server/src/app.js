import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { trustProxySetting } from './config/productionChecks.js';
import { apiLimiter, previewLimiter } from './middleware/limiters.js';
import { noStore } from './middleware/noStore.js';
import { requireJsonBody } from './middleware/requireJson.js';
import { notFound, errorHandler } from './middleware/errorMiddleware.js';
import authRoutes from './routes/authRoutes.js';
import groupRoutes from './routes/groupRoutes.js';
import expenseRoutes from './routes/expenseRoutes.js';
import balanceRoutes from './routes/balanceRoutes.js';
import settlementRoutes from './routes/settlementRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import activityRoutes from './routes/activityRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import exportRoutes from './routes/exportRoutes.js';
import commentRoutes from './routes/commentRoutes.js';
import recurringRoutes from './routes/recurringRoutes.js';
import passwordResetRoutes from './routes/passwordResetRoutes.js';

const app = express();

app.set('trust proxy', trustProxySetting(env));

app.use(helmet());
app.use(cors({ origin: env.CLIENT_URL, credentials: true }));

if (env.NODE_ENV !== 'test') {
  app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

app.use('/api', noStore);
app.use('/api', apiLimiter);
app.use('/api/expenses/preview', previewLimiter);
app.use(requireJsonBody);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'splitmate-api', time: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/balances', balanceRoutes);
app.use('/api/settlements', settlementRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/activity', activityRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/exports', exportRoutes);
app.use('/api', commentRoutes);
app.use('/api/recurring', recurringRoutes);
app.use('/api/auth', passwordResetRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;