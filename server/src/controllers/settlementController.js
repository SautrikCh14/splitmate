import * as settlementService from '../services/settlementService.js';

export async function createSettlement(req, res) {
  const settlement = await settlementService.createSettlement(req.user, req.body);
  res.status(201).json({ settlement });
}

export async function listSettlements(req, res) {
  res.json(await settlementService.listSettlements(req.user, req.validatedQuery));
}

export async function getSettlement(req, res) {
  res.json({ settlement: await settlementService.getSettlement(req.user, req.params.id) });
}

export async function voidSettlement(req, res) {
  res.json({ settlement: await settlementService.voidSettlement(req.user, req.params.id) });
}