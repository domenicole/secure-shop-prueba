'use client';

import { useState } from 'react';
import { Password, PasswordProps } from 'primereact/password';

export function PasswordField({ className, inputClassName, inputStyle, feedback = false, ...props }: PasswordProps) {
    const [visible, setVisible] = useState(false);
    const toggleLabel = visible ? 'Ocultar' : 'Mostrar';

    return (
        <span className={`p-input-icon-left ${className ?? ''}`}>
            <i className="pi pi-lock z-1" aria-hidden="true" />
            <Password {...props} toggleMask feedback={feedback}
                promptLabel="Escribe una contraseña" weakLabel="Débil" mediumLabel="Media" strongLabel="Fuerte"
                strongRegex="^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^a-zA-Z0-9\s])(?=.{12,})"
                className="w-full relative"
                inputClassName={`w-full pl-5 ${inputClassName ?? ''}`}
                inputStyle={{ ...inputStyle, paddingRight: '6.75rem' }}
                icon={({ onClick }) => (
                    <button type="button" className="p-link absolute top-0 right-0 h-full px-2 flex align-items-center gap-2 text-primary text-sm"
                        aria-label={`${toggleLabel} contraseña`} aria-controls={props.inputId}
                        disabled={props.disabled}
                        onClick={() => {
                            onClick();
                            setVisible(previous => !previous);
                        }}>
                        <i className={visible ? 'pi pi-eye-slash' : 'pi pi-eye'} aria-hidden="true" />
                        {toggleLabel}
                    </button>
                )} />
        </span>
    );
}
