import api from './api';

const groupPath = (id) => `/groups/${encodeURIComponent(id)}`;


export async function getUserSummary() {
  const { data } = await api.get('/balances');
  return data;
}

export async function getGroupBalances(id) {
  const { data } = await api.get(`${groupPath(id)}/balances`);
  return data.balances;
}

export async function getSimplifiedSettlements(id) {
  const { data } = await api.get(`${groupPath(id)}/simplified-settlements`);
  return data.settlements;
}