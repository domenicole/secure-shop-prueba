'use client';

import { useEffect, useState } from 'react';
import { PasswordField } from '@/lib/password-field';
import { InputText } from '@/lib/icon-input';
import { api } from '@/lib/users-api';
import { Notices } from '@/lib/feedback';

export type UserRecord = {
    id?: string;
    username?: string;
    nombres?: string;
    apellidos?: string;
    email?: string;
    cedula?: string;
    telefono?: string;
    fechaNacimiento?: string;
    estado?: boolean;
    fechaCreacion?: string;
    fechaActualizacion?: string;
    userRoles?: { estado?: boolean; role?: { rol?: string; estado?: boolean } }[];
    avatar?: string | null;
};

export function NewUserFields({ user, disabled = false, registration = false, googleEmail }: { user?: UserRecord; disabled?: boolean; registration?: boolean; googleEmail?: string }) {
    const [nombres, setNombres] = useState(user?.nombres ?? '');
    const [apellidos, setApellidos] = useState(user?.apellidos ?? '');
    const [cedula, setCedula] = useState(user?.cedula ?? '');
    const [preview, setPreview] = useState<{ key: string; username: string; error?: string } | null>(null);
    const names = { nombres: nombres.trim(), apellidos: apellidos.trim() };
    const key = JSON.stringify(names);
    const canPreview = !registration && !user && names.nombres.length >= 2 && names.apellidos.length >= 2;
    const current = preview?.key === key ? preview : null;

    useEffect(() => {
        if (!canPreview) return;
        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            try {
                const { username } = await api<{ username: string }>('/users/username-preview', {
                    method: 'POST',
                    body: key,
                    signal: controller.signal
                });
                if (!controller.signal.aborted) setPreview({ key, username });
            } catch (failure) {
                if (!controller.signal.aborted) setPreview({ key, username: '', error: (failure as Error).message });
            }
        }, 400);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [key, canPreview]);

    return (
        <div className="grid">
            <div className="col-12 md:col-6 flex flex-column gap-2">
                <label htmlFor="new-user-nombres">Nombres</label>
                <InputText id="new-user-nombres" name="nombres" value={nombres} onChange={event => setNombres(event.target.value)}
                    minLength={2} maxLength={100} autoComplete="given-name" disabled={disabled} required />
            </div>
            <div className="col-12 md:col-6 flex flex-column gap-2">
                <label htmlFor="new-user-apellidos">Apellidos</label>
                <InputText id="new-user-apellidos" name="apellidos" value={apellidos} onChange={event => setApellidos(event.target.value)}
                    minLength={2} maxLength={100} autoComplete="family-name" disabled={disabled} required />
            </div>
            <div className="col-12 md:col-6 flex flex-column gap-2">
                <label htmlFor="new-user-cedula">Cédula</label>
                <InputText id="new-user-cedula" name="cedula" inputMode="numeric" pattern="[0-9]{10}" maxLength={10}
                    value={cedula} onChange={event => setCedula(event.target.value)} disabled={!!user} required />
            </div>
            <div className="col-12 md:col-6 flex flex-column gap-2">
                <label htmlFor="new-user-birthdate">Fecha de nacimiento</label>
                <InputText id="new-user-birthdate" name="fechaNacimiento" type="date" autoComplete="bday" defaultValue={user?.fechaNacimiento} disabled={disabled} required />
            </div>
            <div className="col-12 md:col-6 flex flex-column gap-2">
                <label htmlFor="new-user-email">Correo</label>
                <InputText id="new-user-email" name={googleEmail ? undefined : "email"} type="email" maxLength={150} autoComplete="email" defaultValue={googleEmail ?? user?.email} readOnly={!!googleEmail} disabled={disabled} required />
            </div>
            <div className="col-12 md:col-6 flex flex-column gap-2">
                <label htmlFor="new-user-phone">Teléfono</label>
                <InputText id="new-user-phone" name="telefono" type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10}
                    autoComplete="tel" defaultValue={user?.telefono} disabled={disabled} required />
            </div>
            {!registration && <div className="col-12 md:col-6 flex flex-column gap-2">
                <label htmlFor="new-user-login">Nombre de usuario</label>
                <InputText id="new-user-login" readOnly disabled={disabled} value={user?.username ?? current?.username ?? ''}
                    placeholder={canPreview && !current ? 'Calculando…' : 'Se genera automáticamente'} />
            </div>}
            {!user && !registration && <div className="col-12 md:col-6 flex flex-column gap-2">
                <label htmlFor="new-user-password">Contraseña inicial</label>
                <PasswordField inputId="new-user-password" autoComplete="new-password" value={cedula} readOnly />
                <small>Se genera con el número de cédula.</small>
            </div>}
            {registration && !googleEmail && [
                ['password', 'Contraseña'],
                ['confirmPassword', 'Confirmar contraseña']
            ].map(([name, label]) => (
                <div className="col-12 md:col-6 flex flex-column gap-2" key={name}>
                    <label htmlFor={`registration-${name}`}>{label}</label>
                    <PasswordField inputId={`registration-${name}`} name={name} autoComplete="new-password" feedback={name === 'password'}
                        minLength={12} maxLength={128} required />
                </div>
            ))}
            {disabled && user && [
                { id: 'state', label: 'Estado', value: user.estado ? 'Activo' : 'Inactivo', icon: 'check-circle' },
                { id: 'roles', label: 'Roles', value: user.userRoles?.filter(assignment => assignment.estado && assignment.role?.estado)
                    .map(assignment => assignment.role?.rol).join(', ') || 'Sin roles activos', icon: 'shield' },
                { id: 'created', label: 'Fecha de creación', value: formatDate(user.fechaCreacion), icon: 'clock' },
                { id: 'updated', label: 'Última actualización', value: formatDate(user.fechaActualizacion), icon: 'clock' },
                { id: 'id', label: 'Identificador', value: user.id ?? '', icon: 'id-card' }
            ].map(field => (
                <div className="col-12 md:col-6 flex flex-column gap-2" key={field.id}>
                    <label htmlFor={`user-info-${field.id}`}>{field.label}</label>
                    <InputText id={`user-info-${field.id}`} value={field.value} icon={field.icon} disabled />
                </div>
            ))}
            {current?.error && <div className="col-12"><Notices text={current.error} /></div>}
        </div>
    );
}

function formatDate(value?: string) {
    return value ? new Date(value).toLocaleString('es-EC') : '';
}
