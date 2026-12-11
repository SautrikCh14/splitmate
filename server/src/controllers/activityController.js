import * as activityService from '../services/activityService.js';

export async function listActivity(req, res) {
  res.json(await activityService.listActivity(req.user, req.validatedQuery));
}