'use client';

/* eslint-disable @next/next/no-img-element */
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from 'primereact/button';
import { api, setSession } from '@/lib/users-api';
import { RoleFeedback, rolePath, useAvailableRoles } from '@/lib/role-navigation';

function RolePhoto({ source }: { source: string | null }) {
    const [failed, setFailed] = useState(false);
    const valid = source && (/^data:image\/(png|jpeg|webp);base64,/i.test(source) ||
        /^\/(?![\/\\])[^\\\s]*$/.test(source) || /^https?:\/\//i.test(source));
    return valid && !failed ? (
        <img src={source} onError={() => setFailed(true)} alt="" width={56} height={56}
            className="border-round flex-shrink-0" style={{ objectFit: 'cover' }} />
    ) : (
        <span className="flex align-items-center justify-content-center surface-100 border-round flex-shrink-0" style={{ width: 56, height: 56 }}>
            <i className="pi pi-shield text-primary text-xl" aria-hidden="true" />
        </span>
    );
}

export default function RoleSelection() {
    const { roles, error, retry } = useAvailableRoles();
    const router = useRouter();

    async function logout() {
        await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
        setSession(null);
        router.replace('/auth/login');
    }

    return (
        <main className="surface-ground min-h-screen flex align-items-center justify-content-center p-4">
            <section className="surface-card border-round-xl shadow-2 p-5 w-full" style={{ maxWidth: '40rem' }}>
                <div className="flex align-items-center justify-content-between gap-3 mb-4">
                    <h1 className="m-0 text-3xl">Selecciona un rol</h1>
                    <Button text label="Cerrar sesión" icon="pi pi-sign-out" onClick={() => void logout()} />
                </div>
                {error || !roles ? <RoleFeedback error={error} retry={retry} /> : (
                    roles.length ? (
                        <div className="flex flex-column gap-2">
                            {roles.map(role => (
                                <Link key={role.rol} href={rolePath(role.rol)} className="flex align-items-center gap-3 p-3 border-1 surface-border border-round text-color hover:surface-hover">
                                    <RolePhoto key={role.imagenUrl ?? 'none'} source={role.imagenUrl} />
                                    <span className="font-semibold flex-1">{role.rol}</span>
                                    <i className="pi pi-chevron-right" aria-hidden="true" />
                                </Link>
                            ))}
                        </div>
                    ) : <p role="status">Tu cuenta no tiene roles activos asignados.</p>
                )}
            </section>
        </main>
    );
}
