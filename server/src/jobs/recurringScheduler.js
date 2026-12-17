import { processDueRecurring } from '../services/recurringService.js';

const ONE_HOUR = 60 * 60 * 1000;

export function startRecurringScheduler({ intervalMs = ONE_HOUR } = {}) {
  const run = () =>
    processDueRecurring()
      .then((totals) => {
        if (totals.created > 0 || totals.paused > 0 || totals.failed > 0) {
          console.log(`Recurring expenses: ${totals.created} created, ${totals.paused} paused, ${totals.failed} failed`);
        }
      })
      .catch((error) => console.error('Recurring expenses could not be processed:', error.message));

  run();
  const timer = setInterval(run, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}