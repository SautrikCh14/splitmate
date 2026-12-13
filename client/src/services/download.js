import api from './api';

export function filenameFromHeader(header, fallback) {
  const match = /filename="?([^";]+)"?/i.exec(header ?? '');
  return match ? match[1] : fallback;
}

export async function downloadFile(path, params, fallbackName) {
  let response;
  try {
    response = await api.get(path, { params, responseType: 'blob' });
  } catch (error) {
    const body = error.response?.data;
    if (body instanceof Blob) {
      try {
        error.response.data = JSON.parse(await body.text());
      } catch {
        error.response.data = {};
      }
    }
    throw error;
  }

  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = filenameFromHeader(response.headers['content-disposition'], fallbackName);
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}