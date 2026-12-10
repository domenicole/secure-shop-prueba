'use client';

/* eslint-disable @next/next/no-img-element */
import { FormEvent, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { FileUpload } from 'primereact/fileupload';
import { Menu } from 'primereact/menu';
import { Messages } from 'primereact/messages';
import { BusyDialog, Notices, validateForm } from '@/lib/feedback';
import { PasswordField } from '@/lib/password-field';
import { InputText } from '@/lib/icon-input';
import { api, setSession } from '@/lib/users-api';

type Profile = {
    username: string;
    nombres: string;
    apellidos: string;
    email: string;
    telefono: string;
    fechaNacimiento: string;
    avatar: string | null;
};

async function prepareAvatar(file: File): Promise<string> {
    const image = await createImageBitmap(file).catch(() => {
        throw new Error('Selecciona una imagen PNG, JPEG o WebP válida.');
    });
    try {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        if (!context) throw new Error('El navegador no pudo preparar la imagen.');
        const side = Math.min(image.width, image.height);
        for (const size of [256, 192, 128]) {
            canvas.width = canvas.height = size;
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, size, size);
            context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size);
            const jpeg = canvas.toDataURL('image/jpeg', 0.85);
            if (jpeg.length <= 65536) return jpeg;
        }
        throw new Error('No se pudo reducir el tamaño de la imagen.');
    } finally {
        image.close();
    }
}

const profileFields = [
    { name: 'nombres', label: 'Nombres', type: 'text', minLength: 2, maxLength: 100 },
    { name: 'apellidos', label: 'Apellidos', type: 'text', minLength: 2, maxLength: 100 },
    { name: 'email', label: 'Correo', type: 'email', maxLength: 150 },
    { name: 'telefono', label: 'Teléfono', type: 'tel', maxLength: 10, pattern: '[0-9]{10}' },
    { name: 'fechaNacimiento', label: 'Fecha de nacimiento', type: 'date' }
] as const;

const passwordFields = [
    { name: 'currentPassword', label: 'Contraseña actual', minLength: 1, autoComplete: 'current-password' },
    { name: 'password', label: 'Nueva contraseña', minLength: 12, autoComplete: 'new-password' },
    { name: 'confirmPassword', label: 'Confirmar contraseña', minLength: 12, autoComplete: 'new-password' }
] as const;

export default function AccountMenu() {
    const [profile, setProfile] = useState<Profile | null>(null);
    const [avatarUnavailable, setAvatarUnavailable] = useState<string | null>(null);
    const [editor, setEditor] = useState<'profile' | 'password' | null>(null);
    const [image, setImage] = useState<File | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const menu = useRef<Menu>(null);
    const messages = useRef<Messages>(null);
    const router = useRouter();

    useEffect(() => {
        const controller = new AbortController();
        api<Profile>('/users/me', { signal: controller.signal }).then(setProfile).catch(() => undefined);
        return () => controller.abort();
    }, []);

    async function open(next: 'profile' | 'password') {
        setError('');
        setImage(null);
        setEditor(next);
        if (next === 'profile' && !profile) {
            setBusy(true);
            try {
                setProfile(await api<Profile>('/users/me'));
            } catch (failure) {
                setError((failure as Error).message);
            } finally {
                setBusy(false);
            }
        }
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const validation = validateForm(event.currentTarget);
        if (validation) {
            setError(validation);
            return;
        }
        const values = Object.fromEntries(new FormData(event.currentTarget));
        setBusy(true);
        setError('');
        try {
            if (editor === 'password') {
                await api('/users/me/password', { method: 'PATCH', body: JSON.stringify(values) });
                setSession(null);
                sessionStorage.setItem('secureshop.password-changed', 'true');
                setEditor(null);
                router.replace('/auth/login');
                return;
            }
            const avatar = image ? await prepareAvatar(image) : undefined;
            setProfile(await api<Profile>('/users/me', {
                method: 'PATCH', body: JSON.stringify({ ...values, avatar })
            }));
            setEditor(null);
            messages.current?.show({ severity: 'success', summary: 'Perfil actualizado' });
        } catch (failure) {
            setError((failure as Error).message);
        } finally {
            setBusy(false);
        }
    }

    const avatar = profile?.avatar;
    const showAvatar = avatar && avatar !== avatarUnavailable;
    const options = [
        { label: 'Ver perfil', icon: 'pi pi-user', command: () => void open('profile') },
        { label: 'Cambiar contraseña', icon: 'pi pi-key', command: () => void open('password') }
    ];

    return (
        <>
            <div className="fixed top-0 right-0 mt-6 mr-3" style={{ zIndex: 1000 }}><Messages ref={messages} /></div>
            <Menu id="account-options" popup model={options} ref={menu} />
            <button type="button" className="p-link layout-topbar-button" aria-label="Cuenta de usuario"
                aria-haspopup="menu" aria-controls="account-options" title={profile?.username ?? 'Cuenta de usuario'}
                onClick={event => menu.current?.toggle(event)}>
                {showAvatar ? <img src={avatar} alt="" width={34} height={34} className="border-circle flex-shrink-0"
                    style={{ objectFit: 'cover' }} onError={() => setAvatarUnavailable(avatar)} />
                    : <span className="border-circle surface-100 inline-flex align-items-center justify-content-center flex-shrink-0"
                        style={{ width: 34, height: 34 }}><i className="pi pi-user text-base" aria-hidden="true" /></span>}
                <i className="pi pi-angle-down text-xs" aria-hidden="true" />
            </button>
            <BusyDialog visible={busy} label={profile || editor === 'password' ? 'Guardando cambios' : 'Cargando perfil'} />
            {editor && (
                <Dialog visible modal header={editor === 'profile' ? 'Mi perfil' : 'Cambiar contraseña'} onHide={() => { if (!busy) setEditor(null); }}
                    closable={!busy} closeOnEscape={!busy} style={{ width: editor === 'profile' ? '46rem' : '30rem', maxWidth: '95vw' }}>
                    <form noValidate onSubmit={submit} className="flex flex-column gap-3">
                        <Notices text={error} />
                        {editor === 'profile' ? profile && (
                            <>
                                <div className="grid">
                                    <div className="col-12 md:col-6 flex flex-column gap-2">
                                        <label htmlFor="profile-username">Nombre de usuario</label>
                                        <InputText id="profile-username" value={profile.username} readOnly />
                                    </div>
                                    {profileFields.map(({ name, label, ...props }) => (
                                        <div key={name} className="col-12 md:col-6 flex flex-column gap-2">
                                            <label htmlFor={`profile-${name}`}>{label}</label>
                                            <InputText {...props} id={`profile-${name}`} name={name} defaultValue={profile[name]} required />
                                        </div>
                                    ))}
                                </div>
                                <div className="flex align-items-center gap-3">
                                    {showAvatar && <img src={avatar} alt="Foto actual" width={56} height={56}
                                        className="border-circle" style={{ objectFit: 'cover' }} />}
                                    <span id="profile-image-label">Foto de perfil</span>
                                </div>
                                <FileUpload mode="advanced" name="foto" accept="image/png,image/jpeg,image/webp" maxFileSize={1000000}
                                    aria-labelledby="profile-image-label" chooseLabel="Elegir foto" cancelLabel="Quitar"
                                    headerTemplate={({ className, chooseButton, cancelButton }) => <div className={className}>{chooseButton}{cancelButton}</div>}
                                    onSelect={event => setImage(event.files[0] ?? null)} onClear={() => setImage(null)} onRemove={() => setImage(null)}
                                    invalidFileSizeMessageSummary="La imagen supera el límite." invalidFileSizeMessageDetail="El tamaño máximo es 1 MB."
                                    onValidationFail={() => setError('La foto supera el límite de 1 MB.')}
                                    emptyTemplate={<p className="m-0">Arrastra una foto PNG, JPEG o WebP de hasta 1 MB.</p>} />
                            </>
                        ) : (
                            <>
                                {passwordFields.map(({ name, label, ...props }) => (
                                    <div className="flex flex-column gap-2" key={name}>
                                        <label htmlFor={`account-${name}`}>{label}</label>
                                        <PasswordField {...props} inputId={`account-${name}`} name={name} feedback={name === 'password'} required maxLength={128} />
                                    </div>
                                ))}
                                <small>Al cambiar tu contraseña se cerrarán tus sesiones.</small>
                            </>
                        )}
                        <div className="flex justify-content-end gap-2">
                            <Button icon="pi pi-times" label="Cancelar" type="button" text disabled={busy} onClick={() => setEditor(null)} />
                            <Button icon={editor === 'profile' ? 'pi pi-save' : 'pi pi-key'} label={editor === 'profile' ? 'Guardar perfil' : 'Actualizar contraseña'} type="submit"
                                disabled={editor === 'profile' && !profile} loading={busy} />
                        </div>
                    </form>
                </Dialog>
            )}
        </>
    );
}
