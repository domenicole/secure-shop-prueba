export const usersApiUrl = (process.env.NEXT_PUBLIC_USERS_API_URL || 'http://localhost:3001/api/v1').replace(/\/$/, '');
const sessionKey = 'secureshop.session';

export type Session = { accessToken: string; user: { username: string; roles: string[] } };
export type MenuNode = { id: string; moduloId?: string; estado?: boolean; label: string; nivel: number; icon?: string; url?: string; items?: MenuNode[] };
export type RoleMenu = { rol: string; imagenUrl: string | null; menu: MenuNode };

export function getSession(): Session | null {
    const stored = sessionStorage.getItem(sessionKey);
    return stored ? JSON.parse(stored) : null;
}

export function setSession(session: Session | null) {
    if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session));
    else sessionStorage.removeItem(sessionKey);
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
    const session = getSession();
    const headers = new Headers(options.headers);
    if (session) headers.set('Authorization', `Bearer ${session.accessToken}`);
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const response = await fetch(usersApiUrl + path, { ...options, headers, cache: 'no-store' });
    if (!response.ok) {
        if (response.status === 401 && !['/auth/login', '/auth/google/complete', '/auth/google/register', '/auth/email-code/verify'].includes(path)) {
            setSession(null);
            window.location.replace('/auth/login');
        }
        const error = await response.json().catch(() => null);
        throw new Error(Array.isArray(error?.message) ? error.message.join('. ') : error?.message || `Error HTTP ${response.status}`);
    }
    return response.status === 204 ? (undefined as T) : response.json();
}

export async function collection<T>(path: string, signal: AbortSignal): Promise<T[]> {
    const rows: T[] = [];
    for (let page = 1; ; page++) {
        const result = await api<{ data: T[]; meta: { totalPages: number } }>(`${path}?page=${page}&limit=100`, { signal });
        rows.push(...result.data);
        if (page >= result.meta.totalPages) return rows;
    }
}
