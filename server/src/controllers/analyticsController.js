import * as analyticsService from '../services/analyticsService.js';

export async function getAnalytics(req, res) {
  res.json(await analyticsService.getAnalytics(req.user, req.validatedQuery));
}