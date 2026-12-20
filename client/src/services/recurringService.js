import api from './api';

const itemPath = (id) => `/recurring/${encodeURIComponent(id)}`;

export async function listRecurring() {
  const { data } = await api.get('/recurring');
  return data.recurring;
}

export async function createRecurring(values) {
  const { data } = await api.post('/recurring', values);
  return data.recurring;
}

export async function updateRecurring(id, values) {
  const { data } = await api.put(itemPath(id), values);
  return data.recurring;
}

export async function pauseRecurring(id) {
  const { data } = await api.post(`${itemPath(id)}/pause`);
  return data.recurring;
}

export async function resumeRecurring(id) {
  const { data } = await api.post(`${itemPath(id)}/resume`);
  return data.recurring;
}

export async function deleteRecurring(id) {
  await api.delete(itemPath(id));
}