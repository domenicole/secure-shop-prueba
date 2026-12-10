'use client';

import { useEffect, useRef } from 'react';
import { Dialog } from 'primereact/dialog';
import { Messages } from 'primereact/messages';
import { ProgressSpinner } from 'primereact/progressspinner';

export function BusyDialog({ visible, label }: { visible: boolean; label: string }) {
    return (
        <Dialog visible={visible} header={label} modal closable={false} closeOnEscape={false} draggable={false}
            onHide={() => undefined} style={{ width: '22rem', maxWidth: '90vw' }}>
            <div className="flex justify-content-center align-items-center p-4">
                <ProgressSpinner aria-label={label} style={{ width: '3.5rem', height: '3.5rem' }} />
            </div>
        </Dialog>
    );
}

export function Notices({ text, severity = 'error' }: { text: string; severity?: 'info' | 'success' | 'warn' | 'error' }) {
    const messages = useRef<Messages>(null);

    useEffect(() => {
        messages.current?.clear();
        if (text) messages.current?.show({ severity, detail: text, sticky: true, closable: false });
    }, [text, severity]);

    return <Messages ref={messages} />;
}


export function validateForm(form: HTMLFormElement): string {
    const field = Array.from(form.elements).find((element): element is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
        (element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement)
        && element.willValidate && !element.validity.valid
    );
    if (!field) return '';

    const label = field.labels?.[0]?.textContent?.trim() || field.getAttribute('aria-label') || 'este campo';
    field.focus();
    if (field.validity.valueMissing) return `Completa el campo «${label}».`;
    if (field.type === 'email') return `Ingresa un correo válido en «${label}».`;
    if (field.name === 'code') return 'Ingresa los seis dígitos del código de verificación.';
    if (field.validity.tooShort) return `«${label}» requiere al menos ${field.getAttribute('minlength')} caracteres.`;
    return `Revisa el valor del campo «${label}».`;
}
