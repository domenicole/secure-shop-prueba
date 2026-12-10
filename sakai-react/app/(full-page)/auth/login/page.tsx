'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from 'primereact/button';
import { InputText } from '@/lib/icon-input';
import { NewUserFields } from '@/lib/new-user-fields';
import { Messages } from 'primereact/messages';
import { BusyDialog, Notices, validateForm } from '@/lib/feedback';
import { PasswordField } from '@/lib/password-field';
import { api, getSession, Session, setSession, usersApiUrl } from '@/lib/users-api';

type LoginResult = Session | { requiresEmailCode: true; challengeId: string; method?: 'email' | 'demo' } | { requiresGoogleRegistration: true; email: string };

export default function LoginPage() {
    const messages = useRef<Messages>(null);
    const router = useRouter();
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [demoCodeRequired, setDemoCodeRequired] = useState(false);
    const [challengeId, setChallengeId] = useState<string | null>(null);
    const [googleTicket, setGoogleTicket] = useState<string | null>(null);
    const [googleEmail, setGoogleEmail] = useState('');

    const accept = useCallback((result: LoginResult) => {
        if ('requiresEmailCode' in result) {
            setChallengeId(result.challengeId);
            setDemoCodeRequired(result.method === 'demo');
            setGoogleTicket(null);
            setGoogleEmail('');
        } else if ('requiresGoogleRegistration' in result) {
            setGoogleEmail(result.email);
        } else {
            setSession(result);
            router.replace('/roles');
        }
    }, [router]);

    useEffect(() => {
        if (getSession()) {
            router.replace('/roles');
            return;
        }
        const fragment = new URLSearchParams(window.location.hash.slice(1));
        const ticket = fragment.get('googleTicket');
        if (ticket || fragment.has('googleError')) {
            window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
        }
        if (fragment.has('googleError')) setError('No se pudo iniciar sesión con Google.');
        if (ticket) {
            setGoogleTicket(ticket);
            setBusy(true);
            api<LoginResult>('/auth/google/complete', { method: 'POST', body: JSON.stringify({ ticket }) })
                .then(accept).catch((failure: Error) => {
                    setGoogleTicket(null);
                    setError(failure.message);
                }).finally(() => setBusy(false));
        }
        if (sessionStorage.getItem('secureshop.password-changed')) {
            sessionStorage.removeItem('secureshop.password-changed');
            messages.current?.show({ severity: 'success', summary: 'Contraseña actualizada', detail: 'Inicia sesión con tu nueva contraseña.' });
        }
    }, [accept, router]);

    async function login(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const validation = validateForm(event.currentTarget);
        if (validation) {
            setError(validation);
            return;
        }
        const form = new FormData(event.currentTarget);
        setBusy(true);
        setError('');
        try {
            const path = challengeId ? '/auth/email-code/verify' : googleEmail ? '/auth/google/register' : '/auth/login';
            const input = challengeId ? { challengeId, code: form.get('code') }
                : googleEmail ? { ...Object.fromEntries(form), ticket: googleTicket }
                : { identifier: form.get('identifier'), password: form.get('password') };
            accept(await api<LoginResult>(path, { method: 'POST', body: JSON.stringify(input) }));
        } catch (failure) {
            setError((failure as Error).message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <main className="surface-ground min-h-screen flex align-items-center justify-content-center p-4">
            <BusyDialog visible={busy} label="Iniciando sesión" />
            <form className="surface-card border-round-xl shadow-2 p-5 w-full flex flex-column gap-3" style={{ maxWidth: googleEmail ? '45rem' : '26rem' }} noValidate onSubmit={login}>
                <h1 className="mt-0 mb-2">SecureShop</h1>
                <Messages ref={messages} />
                <Notices text={error} />
                {challengeId ? (
                    <>
                        <Notices severity="info" text={demoCodeRequired
                            ? 'Ingresa el código de acceso de seis dígitos de las cuentas de demostración.'
                            : 'Ingresa el código de seis dígitos que enviamos a tu correo registrado. Expira en cinco minutos.'} />
                        <label htmlFor="email-code">Código de verificación</label>
                        <InputText id="email-code" name="code" inputMode="numeric" autoComplete="one-time-code"
                            pattern="[0-9]{6}" maxLength={6} icon="key" required />
                    </>
                ) : googleEmail ? (
                    <>
                        <Notices severity="info" text="Completa tus datos para crear tu cuenta de cliente con Google." />
                        <NewUserFields registration googleEmail={googleEmail} />
                    </>
                ) : (
                    <>
                        <label htmlFor="identifier">Usuario o correo</label>
                        <InputText id="identifier" name="identifier" autoComplete="username" required />
                        <label htmlFor="password">Contraseña</label>
                        <PasswordField inputId="password" name="password" autoComplete="current-password" required />
                    </>
                )}
                <Button icon={challengeId ? 'pi pi-check' : googleEmail ? 'pi pi-user-plus' : 'pi pi-sign-in'}
                    label={challengeId ? 'Verificar código' : googleEmail ? 'Crear cuenta con Google' : 'Iniciar sesión'} type="submit" loading={busy} />
                {challengeId || googleTicket ? (
                    <Button icon="pi pi-arrow-left" label="Volver al inicio" type="button" text disabled={busy} onClick={() => {
                        setChallengeId(null);
                        setGoogleTicket(null);
                        setGoogleEmail('');
                        setError('');
                    }} />
                ) : (
                    <Button icon="pi pi-google" label="Continuar con Google" type="button" outlined disabled={busy}
                        onClick={() => window.location.assign(usersApiUrl + '/auth/google')} />
                )}
                {!challengeId && !googleTicket && (
                    <Button icon="pi pi-user-plus" label="Crear cuenta" type="button" text disabled={busy}
                        onClick={() => router.push('/auth/register')} />
                )}
            </form>
        </main>
    );
}
