/** JSON calls to the admin API (same origin, session cookie) */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly issues: { path: string; message: string }[] = []
  ) {
    super(message);
  }
}

/** Called when the session is gone (401), so the app shows the login form */
let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch(path, {
    method: init.method ?? 'GET',
    credentials: 'same-origin',
    headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string; issues?: { path: string; message: string }[] };
  if (!response.ok) {
    if (response.status === 401 && path !== '/api/admin/login') onUnauthorized();
    throw new ApiError(data.error ?? `HTTP ${response.status}`, response.status, data.issues);
  }
  return data as T;
}

/** Uploads a file for a post or an avatar: the body is the file itself (see src/social/routes.ts) */
export async function uploadFile<T>(path: string, file: File, headers: Record<string, string> = {}): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name), ...headers },
    body: file,
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) {
    if (response.status === 401) onUnauthorized();
    throw new ApiError(data.error ?? `HTTP ${response.status}`, response.status);
  }
  return data as T;
}

export interface Me {
  user: string;
  siteUrl: string;
  publishing: boolean;
  metrikaApi: boolean;
}
