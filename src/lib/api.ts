// Memory-only auth token storage (no localStorage/sessionStorage for auth tokens)
let customerToken: string | null = null;
let adminToken: string | null = null;
const guestSessionToken = `sess_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;

export function setCustomerToken(token: string | null) {
  customerToken = token;
}

export function getCustomerToken(): string | null {
  return customerToken;
}

export function setAdminToken(token: string | null) {
  adminToken = token;
}

export function getAdminToken(): string | null {
  return adminToken;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { useAdminToken?: boolean } = {}
): Promise<T> {
  const { useAdminToken, headers: customHeaders, ...rest } = options;
  const headers: Record<string, string> = {
    'x-session-token': guestSessionToken,
    ...(customHeaders as Record<string, string> | undefined),
  };
  if (rest.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const activeToken = useAdminToken ? adminToken : customerToken;
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  const res = await fetch(path.startsWith('/api') ? path : `/api${path}`, {
    ...rest,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    const message =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: string }).error)
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  if (!isJson && !path.includes('sitemap.xml')) {
    throw new Error('API endpoint returned non-JSON response. Ensure /api backend is deployed.');
  }
  return data as T;
}

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}
