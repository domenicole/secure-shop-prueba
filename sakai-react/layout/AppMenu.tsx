'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MenuNode } from '@/lib/users-api';
import { menuSection, rolePath, useRoleMenu } from '@/lib/role-navigation';

function EntityMenu({ node, base, active }: { node: MenuNode; base: string; active: string | null }) {
    const section = menuSection(node);
    if (section === 'restablecer-contrasena') return null;
    const icon = node.icon && <i className={node.icon} aria-hidden="true" />;
    if (node.items?.length) {
        return (
            <li>
                <details open>
                    <summary className="cursor-pointer py-2 font-semibold"> {icon} {node.label}</summary>
                    <ul className="list-none pl-3 m-0">
                        {node.items.map(child => <EntityMenu key={child.id} node={child} base={base} active={active} />)}
                    </ul>
                </details>
            </li>
        );
    }

    return (
        <li>
            {section ? (
                <Link href={`${base}?seccion=${encodeURIComponent(section)}`} aria-current={active === section ? 'page' : undefined}
                    className={`flex align-items-center gap-2 px-2 py-2 border-round ${active === section ? 'bg-primary-50 text-primary font-semibold' : 'text-color hover:surface-hover'}`}>
                    {icon}{node.label}
                </Link>
            ) : <span className="flex align-items-center gap-2 px-2 py-2 text-color-secondary">{icon}{node.label}</span>}
        </li>
    );
}

export default function AppMenu() {
    const role = useRoleMenu();
    const requested = useSearchParams().get('seccion');
    const active = requested === 'restablecer-contrasena' ? 'usuarios' : requested;
    if (!role) return null;
    const base = rolePath(role.rol);
    return (
        <nav aria-label={`Menú de ${role.rol}`}>
            <Link href={base} className="block text-color font-bold text-lg mb-3">{role.rol}</Link>
            <ul className="list-none p-0 m-0">
                {role.menu.items?.map(node => <EntityMenu key={node.id} node={node} base={base} active={active} />)}
            </ul>
        </nav>
    );
}
