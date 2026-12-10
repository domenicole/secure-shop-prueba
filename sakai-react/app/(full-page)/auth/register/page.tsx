'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from 'primereact/button';
import { BusyDialog, Notices, validateForm } from '@/lib/feedback';
import { NewUserFields } from '@/lib/new-user-fields';
import { api, usersApiUrl } from '@/lib/users-api';

export default function RegisterPage() {
    const router = useRouter();
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [username, setUsername] = useState('');

    async function register(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const validation = validateForm(event.currentTarget);
        if (validation) {
            setError(validation);
            return;
        }
        const values = Object.fromEntries(new FormData(event.currentTarget));
        if (values.password !== values.confirmPassword) {
            setError('Las contraseñas no coinciden.');
            return;
        }
        setError('');
        setBusy(true);
        try {
            const response = await api<{ username: string }>('/users/register', {
                method: 'POST', body: JSON.stringify(values)
            });
            setUsername(response.username);
        } catch (failure) {
            setError((failure as Error).message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <main className="surface-ground min-h-screen flex align-items-center justify-content-center p-4">
            <BusyDialog visible={busy} label="Creando cuenta" />
            <section className="surface-card border-round-xl shadow-2 p-5 w-full" style={{ maxWidth: '45rem' }}>
                <h1 className="mt-0 mb-2">Crear cuenta en SecureShop</h1>
                {username ? (
                    <Notices severity="success" text={`Tu cuenta de cliente está lista. Tu nombre de usuario es ${username}.`} />
                ) : (
                    <form noValidate onSubmit={register} className="flex flex-column gap-3">
                        <p className="m-0">Regístrate como cliente. Usa un correo al que tengas acceso y una contraseña de al menos 12 caracteres.</p>
                        <Notices text={error} />
                        <NewUserFields registration />
                        <Button icon="pi pi-user-plus" label="Crear cuenta" type="submit" loading={busy} />
                    </form>
                )}
                {!username && <Button icon="pi pi-google" label="Registrarme con Google" type="button" outlined className="mt-3"
                    disabled={busy} onClick={() => window.location.assign(usersApiUrl + '/auth/google')} />}
                <Button icon="pi pi-arrow-left" label="Ir al inicio de sesión" type="button" text className="mt-3"
                    disabled={busy} onClick={() => router.push('/auth/login')} />
            </section>
        </main>
    );
}
