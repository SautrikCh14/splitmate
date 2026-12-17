import { startRecurringScheduler } from './jobs/recurringScheduler.js';
import app from './app.js';
import { env } from './config/env.js';

app.listen(env.PORT, () => {
  console.log(`SplitMate API running on http://localhost:${env.PORT}`);
    startRecurringScheduler();
});