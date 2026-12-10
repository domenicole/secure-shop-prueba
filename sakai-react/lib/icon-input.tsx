'use client';

import { forwardRef } from 'react';
import { InputText as PrimeInputText, InputTextProps } from 'primereact/inputtext';

type IconInputProps = InputTextProps & { icon?: string };

function fieldIcon({ id, name, type, placeholder }: InputTextProps) {
    const field = [id, name, placeholder].filter(Boolean).join(' ').toLowerCase();
    if (type === 'password' || /password|contrase/.test(field)) return 'lock';
    if (type === 'date' || /fecha|birthdate/.test(field)) return 'calendar';
    if (type === 'email' || /email|correo/.test(field)) return 'envelope';
    if (type === 'tel' || /telefono|phone/.test(field)) return 'phone';
    if (type === 'search' || /search|buscar|keyword/.test(field)) return 'search';
    if (/cedula|identifier/.test(field)) return 'id-card';
    if (/username|nombre|apellido|firstname|lastname|login|name/.test(field)) return 'user';
    if (/url|enlace/.test(field)) return 'link';
    if (/rol/.test(field)) return 'shield';
    if (/label|etiqueta/.test(field)) return 'tag';
    if (/icon/.test(field)) return 'image';
    if (type === 'number' || /orden|age|zip/.test(field)) return 'hashtag';
    return 'pencil';
}

export const InputText = forwardRef<HTMLInputElement, IconInputProps>(function InputText({ icon, className, ...props }, ref) {
    const classes = className?.split(/\s+/) ?? [];
    const isLayout = (value: string) => /(^|:)(w-|m[trblxy]?-|block$)/.test(value);
    const layout = classes.filter(isLayout).join(' ');
    const input = classes.filter(value => !isLayout(value)).join(' ');

    return (
        <span className={`p-input-icon-left ${layout}`}>
            <i className={`pi pi-${icon ?? fieldIcon(props)}`} aria-hidden="true" />
            <PrimeInputText {...props} ref={ref} className={`w-full ${input}`} />
        </span>
    );
});
