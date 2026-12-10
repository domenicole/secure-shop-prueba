'use client';

import Layout from '@/layout/layout';
import { ProtectedRole } from '@/lib/role-navigation';

export default function RoleLayout({ children, params }: { children: React.ReactNode; params: { role: string } }) {
    return <ProtectedRole key={params.role} role={params.role}><Layout>{children}</Layout></ProtectedRole>;
}
