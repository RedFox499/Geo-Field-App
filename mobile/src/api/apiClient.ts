import { API_BASE_URL, API_TIMEOUT_MS } from '../config/api';
import { authStorage, AuthTokens } from './authStorage';

export class AuthRequiredError extends Error {
  constructor(message = 'Требуется вход в аккаунт') {
    super(message);
    this.name = 'AuthRequiredError';
  }
}

const fetchWithTimeout = async (url: string, options: RequestInit = {}): Promise<Response> => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Таймаут соединения с сервером (${API_BASE_URL})`);
    }
    throw new Error(`Нет связи с сервером (${API_BASE_URL})`);
  } finally {
    clearTimeout(timeoutId);
  }
};

export const login = async (username: string, password: string): Promise<AuthTokens> => {
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/v1/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: username.trim(), password }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(res.status === 401 ? 'Неверный логин или пароль' : `Ошибка входа (${res.status}): ${text}`);
  }

  const data = (await res.json()) as { access: string; refresh: string };
  const tokens: AuthTokens = { access: data.access, refresh: data.refresh };
  authStorage.saveTokens(tokens, username.trim());
  return tokens;
};

const refreshAccessToken = async (): Promise<string | null> => {
  const current = authStorage.getTokens();
  if (!current?.refresh) return null;

  const res = await fetchWithTimeout(`${API_BASE_URL}/api/v1/token/refresh/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh: current.refresh }),
  });

  if (!res.ok) {
    authStorage.clear();
    return null;
  }

  const data = (await res.json()) as { access: string; refresh?: string };
  authStorage.saveTokens({
    access: data.access,
    refresh: data.refresh ?? current.refresh,
  });
  return data.access;
};

export const apiFetch = async (path: string, options: RequestInit = {}): Promise<Response> => {
  const tokens = authStorage.getTokens();
  if (!tokens?.access) {
    throw new AuthRequiredError();
  }

  const makeRequest = (accessToken: string) => {
    const headers = new Headers(options.headers);
    if (!headers.has('Content-Type') && options.body) {
      headers.set('Content-Type', 'application/json');
    }
    headers.set('Authorization', `Bearer ${accessToken}`);
    return fetchWithTimeout(`${API_BASE_URL}${path}`, { ...options, headers });
  };

  let res = await makeRequest(tokens.access);

  if (res.status === 401) {
    const newAccess = await refreshAccessToken();
    if (!newAccess) {
      throw new AuthRequiredError('Сессия истекла, войдите заново');
    }
    res = await makeRequest(newAccess);
  }

  return res;
};
