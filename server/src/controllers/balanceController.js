import * as balanceService from '../services/balanceService.js';

export async function getGroupBalances(req, res) {
  res.json({ balances: await balanceService.getGroupBalances(req.user, req.params.id) });
}

export async function getSimplifiedSettlements(req, res) {
  res.json({ settlements: await balanceService.getSimplifiedSettlements(req.params.id) });
}

export async function getUserSummary(req, res) {
  res.json(await balanceService.getUserSummary(req.user));
}