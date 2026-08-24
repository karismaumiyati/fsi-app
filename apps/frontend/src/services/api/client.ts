import axios from 'axios';

const defaultApiUrl = import.meta.env.PROD ? '/api/v1' : 'http://localhost:3000/api/v1';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || defaultApiUrl,
  withCredentials: true,
  timeout: 15000,
});

let access = '';

export const setToken = (v: string) => access = v;

api.interceptors.request.use((c) => {
  if (access) c.headers.Authorization = `Bearer ${access}`;
  if ((c.url === '/employees' || c.url?.startsWith('/employees/')) && c.data?.role && !c.data.roleCode) c.data = { ...c.data, roleCode: c.data.role };
  return c;
});

api.interceptors.response.use(r => r, async (e) => {
  const c = e.config;
  if (e.response?.status === 401 && !c.__retry && !c.url.includes('/auth/refresh')) {
    c.__retry = true;
    try {
      const r = await api.post('/auth/refresh');
      setToken(r.data.data.accessToken);
      return api(c);
    } catch {
      setToken('');
    }
  }
  const fields = e.response?.data?.errors;
  if (fields && e.response?.data) {
    const detail = Object.entries(fields)
      .flatMap(([field, messages]) => Array.isArray(messages) ? messages.map(message => `${field}: ${message}`) : [])
      .join(' ');
    if (detail) e.response.data.message = `${e.response.data.message}: ${detail}`;
  }
  return Promise.reject(e);
});
