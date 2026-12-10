'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from 'primereact/button';
import { BusyDialog, Notices } from '@/lib/feedback';
import { api, getSession, MenuNode, RoleMenu } from '@/lib/users-api';

const RoleContext = createContext<RoleMenu | null>(null);

export function useRoleMenu() {
    return useContext(RoleContext);
}

export function rolePath(role: string) {
    return `/roles/${encodeURIComponent(role)}`;
}

export function menuSection(node: MenuNode): string | null {
    if (!node.url || !/^\/(?![\/\\])[^\\\s]*$/.test(node.url)) return null;
    const url = new URL(node.url, 'http://localhost');
    return url.searchParams.get('seccion');
}

export function allowsSection(node: MenuNode, section: string): boolean {
    return (!node.items?.length && menuSection(node) === section) ||
        (node.items ?? []).some(child => allowsSection(child, section));
}

export function useAvailableRoles(role?: string) {
    const router = useRouter();
    const [roles, setRoles] = useState<RoleMenu[] | null>(null);
    const [error, setError] = useState('');
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const session = getSession();
        if (!session) {
            router.replace('/auth/login');
            return;
        }
        let request: AbortController | undefined;
        const load = () => {
            request?.abort();
            const controller = new AbortController();
            request = controller;
            setError('');
            api<RoleMenu[]>('/menus/mis-roles', { signal: controller.signal }).then(result => {
                if (controller.signal.aborted) return;
                if (role && !result.some(entry => entry.rol === role)) {
                    setRoles(null);
                    router.replace('/roles');
                    return;
                }
                setRoles(result);
            }).catch((failure: Error) => {
                if (!controller.signal.aborted) setError(failure.message);
            });
        };
        load();
        window.addEventListener('secureshop:menus', load);
        return () => {
            request?.abort();
            window.removeEventListener('secureshop:menus', load);
        };
    }, [router, role, attempt]);

    return { roles, error, retry: () => setAttempt(value => value + 1) };
}

export function RoleFeedback({ error, retry }: { error: string; retry: () => void }) {
    return error ? (
        <div className="flex flex-column align-items-start gap-3">
            <Notices text={error} />
            <Button icon="pi pi-refresh" label="Reintentar" onClick={retry} />
        </div>
    ) : <BusyDialog visible label="Verificando acceso" />;
}

export function ProtectedRole({ role, children }: { role: string; children: React.ReactNode }) {
    const { roles, error, retry } = useAvailableRoles(role);
    const selected = roles?.find(item => item.rol === role);
    if (error || !selected) {
        return <main className="p-4"><RoleFeedback error={error} retry={retry} /></main>;
    }
    return <RoleContext.Provider value={selected}>{children}</RoleContext.Provider>;
}
