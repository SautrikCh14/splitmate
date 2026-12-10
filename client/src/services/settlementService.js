import api from './api';

export async function listSettlements(params) {
  const { data } = await api.get('/settlements', { params });
  return data;
}

export async function createSettlement(values) {
  const { data } = await api.post('/settlements', values);
  return data.settlement;
}

export async function voidSettlement(id) {
  const { data } = await api.post(`/settlements/${encodeURIComponent(id)}/void`);
  return data.settlement;
}