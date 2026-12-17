import * as recurringService from '../services/recurringService.js';

export async function listRecurring(req, res) {
  res.json({ recurring: await recurringService.listRecurring(req.user) });
}

export async function createRecurring(req, res) {
  res.status(201).json({ recurring: await recurringService.createRecurring(req.user, req.body) });
}

export async function updateRecurring(req, res) {
  res.json({ recurring: await recurringService.updateRecurring(req.user, req.params.id, req.body) });
}

export async function pauseRecurring(req, res) {
  res.json({ recurring: await recurringService.pauseRecurring(req.user, req.params.id) });
}

export async function resumeRecurring(req, res) {
  res.json({ recurring: await recurringService.resumeRecurring(req.user, req.params.id) });
}

export async function deleteRecurring(req, res) {
  await recurringService.deleteRecurring(req.user, req.params.id);
  res.json({ message: 'Recurring expense deleted' });
}