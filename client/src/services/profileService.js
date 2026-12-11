import api from './api';

export async function updateProfile(values) {
  const { data } = await api.put('/profile', values);
  return data.user;
}

export async function changePassword(values) {
  await api.put('/profile/password', values);
}

export async function deleteAccount(password) {
  await api.delete('/profile', { data: { password } });
}