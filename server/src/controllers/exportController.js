import * as exportService from '../services/exportService.js';

function sendCsv(res, { csv, filename }) {
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
  });
  res.send(csv);
}

export async function exportExpenses(req, res) {
  sendCsv(res, await exportService.exportExpenses(req.user, req.validatedQuery));
}

export async function exportSettlements(req, res) {
  sendCsv(res, await exportService.exportSettlements(req.user, req.validatedQuery));
}