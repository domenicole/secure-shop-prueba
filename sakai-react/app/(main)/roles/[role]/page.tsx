'use client';

/* eslint-disable @next/next/no-img-element */
import { FormEvent, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { allowsSection, useRoleMenu } from '@/lib/role-navigation';
import { Button } from 'primereact/button';
import { Column } from 'primereact/column';
import { DataTable } from 'primereact/datatable';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from '@/lib/icon-input';
import { FileUpload } from 'primereact/fileupload';
import { Messages } from 'primereact/messages';
import { BusyDialog, Notices, validateForm } from '@/lib/feedback';
import { NewUserFields, UserRecord } from '@/lib/new-user-fields';
import { columnFilter, useAdvancedFilters } from '@/lib/advanced-filters';
import { StatusTabs } from '@/lib/status-tabs';
import { Tag } from 'primereact/tag';
import { api, collection, getSession, MenuNode, RoleMenu } from '@/lib/users-api';

type Row = UserRecord & {
    rol?: string; imagenUrl?: string;
    codigo?: string; nombre?: string; descripcion?: string;
    label?: string; padreId?: string; icon?: string; url?: string; orden?: number;
    fechaAsignacion?: string; roleId?: string; moduloId?: string; role?: Row; modulo?: Row;
};

function menuRows(node: MenuNode, parent = ''): (MenuNode & { parent: string })[] {
    return [{ ...node, parent }, ...(node.items ?? []).flatMap(child => menuRows(child, node.label))];
}

const sections = {
    roles: { title: 'Roles', path: '/roles' },
    usuarios: { title: 'Usuarios', path: '/users' },
    modulos: { title: 'Módulos', path: '/modulos' },
    menus: { title: 'Menús por módulo', path: '/modulos' },
    'modulos-rol': { title: 'Módulos por rol', path: '/roles' },
    'roles-usuario': { title: 'Roles por usuario', path: '/users' }
};

type Section = keyof typeof sections;
type Editor = { row?: Row; action: 'save' | 'delete' | 'deactivate' | 'activate' | 'password'; menu?: { path: string; rows: Row[] } };
type Choice = { label: string; value: string };

export default function AdministrationPage() {
    const params = useSearchParams();
    const sectionParam = params.get('seccion');
    const requested = sectionParam === 'restablecer-contrasena' ? 'usuarios' : sectionParam;
    const activeRole = useRoleMenu();
    if (!activeRole) return null;
    if (!requested) {
        return <section className="card"><h1>{activeRole.rol}</h1><p>{activeRole.menu.items?.length ?
            'Selecciona una opción del menú lateral.' : 'Este rol no tiene opciones de menú asignadas.'}</p></section>;
    }
    if (!Object.hasOwn(sections, requested) || !allowsSection(activeRole.menu, requested)) {
        return <section className="card"><Notices severity="warn" text="La opción no está disponible para este rol." /></section>;
    }
    return <Administration key={requested} section={requested as Section} />;
}

function Administration({ section }: { section: Section }) {
    const [rows, setRows] = useState<Row[]>([]);
    const [choices, setChoices] = useState<Choice[]>([]);
    const [available, setAvailable] = useState<Choice[]>([]);
    const [selected, setSelected] = useState('');
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const admin = useRoleMenu()?.rol === 'ADMIN';
    const [error, setError] = useState('');
    const [dialogError, setDialogError] = useState('');
    const [editor, setEditor] = useState<Editor | null>(null);
    const [revision, setRevision] = useState(0);
    const [relatedId, setRelatedId] = useState<string | null>(null);
    const [detail, setDetail] = useState<Row | null>(null);
    const [menuInfo, setMenuInfo] = useState<ReturnType<typeof menuRows>[number] | null>(null);
    const [preview, setPreview] = useState<RoleMenu | null>(null);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [image, setImage] = useState<File | null>(null);
    const messages = useRef<Messages>(null);
    const config = sections[section];
    const nested = section === 'menus' || section === 'modulos-rol' || section === 'roles-usuario';
    const assignment = section === 'modulos-rol' || section === 'roles-usuario';
    const userRows = section === 'usuarios';
    const path = section === 'menus' ? `/modulos/${selected}/menus`
        : section === 'modulos-rol' ? `/roles/${selected}/modulos`
        : section === 'roles-usuario' ? `/user-roles/user/${selected}` : config.path;

    useEffect(() => {
        const session = getSession();
        if (!session) return;
        if (!nested) return;
        const controller = new AbortController();
        collection<Row>(config.path, controller.signal).then(data => {
            const options = data.map(row => ({ label: (row.rol || row.nombre || row.username)!, value: row.id! }));
            setChoices(options);
            setSelected(current => current || options[0]?.value || '');
        }).catch(failure => {
            if (!controller.signal.aborted) setError(failure.message);
        });
        if (assignment && admin) {
            const resource = section === 'modulos-rol' ? '/modulos' : '/roles';
            collection<Row>(resource, controller.signal).then(data => {
                setAvailable(data.map(row => ({ label: (row.nombre || row.rol)!, value: row.id! })));
            }).catch(failure => {
                if (!controller.signal.aborted) setError(failure.message);
            });
        }
        return () => controller.abort();
    }, [config.path, nested, assignment, section, admin]);

    useEffect(() => {
        if (!getSession()) return;
        if (nested && !selected) {
            setLoading(false);
            return;
        }
        const controller = new AbortController();
        setError('');
        setLoading(true);
        const request = nested ? api<Row[]>(path, { signal: controller.signal }) : collection<Row>(path, controller.signal);
        request.then(setRows).catch(failure => {
            if (!controller.signal.aborted) setError(failure.message);
        }).finally(() => {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [path, revision, nested, selected]);

    async function viewMenu(role: Row) {
        setPreviewLoading(true);
        setError('');
        try {
            setPreview(await api<RoleMenu>(`/roles/${role.id}/menu`));
        } catch (failure) {
            setError((failure as Error).message);
        } finally {
            setPreviewLoading(false);
        }
    }

    async function viewUser(row: Row) {
        setPreviewLoading(true);
        setError('');
        try {
            const [user, picture] = await Promise.all([
                api<UserRecord>(`/users/${row.id}`),
                api<{ avatar: string | null }>(`/users/${row.id}/avatar`)
            ]);
            setDetail({ ...user, avatar: picture.avatar });
        } catch (failure) {
            setError((failure as Error).message);
        } finally {
            setPreviewLoading(false);
        }
    }

    function open(action: Editor['action'], row?: Row, menu?: Editor['menu']) {
        setRelatedId((assignment ? (section === 'modulos-rol' ? row?.moduloId : row?.roleId) : row?.padreId) ?? null);
        setImage(null);
        setDialogError('');
        setEditor({ action, row, menu });
    }

    async function openPreviewItem(action: 'save' | 'delete' | 'activate', node: MenuNode) {
        const moduloId = node.moduloId;
        if (!moduloId) {
            const role = rows.find(row => row.id === node.id);
            if (role) {
                setPreview(null);
                open(action, role);
            }
            return;
        }
        setPreviewLoading(true);
        try {
            const menuPath = `/modulos/${moduloId}/menus`;
            const menuRows = await api<Row[]>(menuPath);
            const item = menuRows.find(row => row.id === node.id);
            if (!item) throw new Error('El menú ya no está disponible.');
            setPreview(null);
            open(action, item, { path: menuPath, rows: menuRows });
        } catch (failure) {
            messages.current?.show({ severity: 'error', summary: (failure as Error).message });
        } finally {
            setPreviewLoading(false);
        }
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const validation = validateForm(event.currentTarget);
        if (validation) {
            setDialogError(validation);
            return;
        }
        if (!editor) return;
        const form = new FormData(event.currentTarget);
        const row = editor.row;
        const deleting = editor.action === 'delete';
        setBusy(true);
        setDialogError('');
        try {
            let summary = deleting ? 'Registro eliminado' : 'Cambios guardados';
            if (editor.action === 'activate' && row) {
                const activationPath = section === 'roles-usuario'
                    ? `/user-roles/${selected}/${row.roleId}`
                    : `${editor.menu?.path ?? path}/${section === 'modulos-rol' ? row.moduloId : row.id}`;
                await api(activationPath, {
                    method: 'PATCH',
                    body: JSON.stringify(section === 'roles-usuario' ? { roleId: row.roleId, estado: true } : { estado: true })
                });
                summary = 'Registro activado';
            } else if (userRows && deleting) {
                await api(`/users/${row?.id}`, { method: 'DELETE' });
            } else if (userRows && editor.action !== 'password') {
                const deactivating = editor.action === 'deactivate';
                const values = deactivating ? { estado: false } : Object.fromEntries(form);
                const user = await api<UserRecord>(row ? `/users/${row.id}` : '/users', {
                    method: row ? 'PATCH' : 'POST',
                    body: JSON.stringify(values)
                });
                summary = deactivating ? `Usuario desactivado: ${user.username}`
                    : row ? `Usuario actualizado: ${user.username}` : `Usuario creado: ${user.username}`;
            } else if (section === 'roles' && !editor.menu) {
                const rol = form.get('rol');
                const estado = form.get('estado') === 'on';
                if (deleting) await api(`/roles/${row?.id}`, { method: 'DELETE' });
                else {
                    const payload = new FormData();
                    payload.set('rol', String(rol));
                    payload.set('estado', String(estado));
                    if (image) payload.set('imagen', image);
                    await api(row ? `/roles/${row.id}` : '/roles', { method: row ? 'PATCH' : 'POST', body: payload });
                }
            } else if (section === 'modulos') {
                const payload = {
                    codigo: form.get('codigo'), nombre: form.get('nombre'),
                    descripcion: String(form.get('descripcion')).trim() || null,
                    imagenUrl: String(form.get('imagenUrl')).trim() || null,
                    estado: form.get('estado') === 'on'
                };
                await api(row ? `/modulos/${row.id}` : '/modulos', {
                    method: deleting ? 'DELETE' : row ? 'PATCH' : 'POST',
                    body: deleting ? undefined : JSON.stringify(payload)
                });
            } else if (section === 'menus' || editor.menu) {
                const payload = {
                    label: form.get('label'), padreId: relatedId,
                    icon: String(form.get('icon')).trim() || null, url: String(form.get('url')).trim() || null,
                    orden: Number(form.get('orden')), estado: form.get('estado') === 'on'
                };
                const menuPath = editor.menu?.path ?? path;
                await api(row ? `${menuPath}/${row.id}` : menuPath, {
                    method: deleting ? 'DELETE' : row ? 'PATCH' : 'POST',
                    body: deleting ? undefined : JSON.stringify(payload)
                });
            } else if (editor.action === 'password') {
                await api(`/users/${row?.id}/password`, { method: 'PATCH' });
                summary = 'Contraseña restablecida y enviada por correo';
            } else if (section === 'modulos-rol') {
                if (!deleting && !relatedId) throw new Error('Selecciona un módulo.');
                await api(row ? `${path}/${row.moduloId}` : path, {
                    method: deleting ? 'DELETE' : row ? 'PATCH' : 'POST',
                    body: deleting ? undefined : JSON.stringify(row ? { moduloId: relatedId, estado: form.get('estado') === 'on' } : { moduloId: relatedId })
                });
            } else if (section === 'roles-usuario') {
                if (!deleting && !relatedId) throw new Error('Selecciona un rol.');
                await api(row ? `/user-roles/${selected}/${row.roleId}` : '/user-roles', {
                    method: deleting ? 'DELETE' : row ? 'PATCH' : 'POST',
                    body: deleting ? undefined : JSON.stringify(row
                        ? { roleId: relatedId, estado: form.get('estado') === 'on' }
                        : { userId: selected, roleId: relatedId })
                });
            }
            setEditor(null);
            messages.current?.show({ severity: 'success', summary });
            setRevision(value => value + 1);
            window.dispatchEvent(new Event('secureshop:menus'));
        } catch (failure) {
            setDialogError((failure as Error).message);
        } finally {
            setBusy(false);
        }
    }

    const fields = section === 'roles' ? ['rol']
        : section === 'usuarios' ? ['username', 'nombres', 'apellidos', 'email']
        : section === 'modulos' ? ['codigo', 'nombre', 'descripcion']
        : section === 'menus' ? ['label', 'url', 'orden']
        : [section === 'modulos-rol' ? 'modulo.nombre' : 'role.rol'];
    const fieldLabels: Record<string, string> = {
        rol: 'Rol', username: 'Usuario', nombres: 'Nombres', apellidos: 'Apellidos', email: 'Correo',
        codigo: 'Código', nombre: 'Nombre', descripcion: 'Descripción', label: 'Etiqueta', url: 'Ruta',
        orden: 'Orden', 'modulo.nombre': 'Módulo', 'role.rol': 'Rol'
    };
    const advancedFilters = useAdvancedFilters(
        section === 'menus' ? [...fields, 'nivel', 'parentLabel'] : fields,
        section === 'menus' ? ['orden', 'nivel'] : [],
    );
    const previewFilters = useAdvancedFilters(['nivel', 'label', 'parent', 'url'], ['nivel']);
    const menuLabels = new Map(rows.map(row => [row.id, row.label]));
    const displayedRows = section === 'menus' ? rows.map(row => ({
        ...row, nivel: row.padreId ? 2 : 1, parentLabel: menuLabels.get(row.padreId ?? undefined) ?? '—',
    })) : rows;
    const parentOptions = (editor?.menu?.rows ?? rows).filter(item => !item.padreId && item.id !== editor?.row?.id)
        .map(item => ({ label: item.label!, value: item.id! }));
    const targetOptions = available.filter(option =>
        option.value === (section === 'modulos-rol' ? editor?.row?.moduloId : editor?.row?.roleId) ||
        !rows.some(row => option.value === (section === 'modulos-rol' ? row.moduloId : row.roleId)));
    const detailFields: Record<string, [string, unknown][]> = {
        roles: [['Rol', detail?.rol], ['Identificador', detail?.id], ['Estado', detail?.estado ? 'Activo' : 'Inactivo']],
        modulos: [['Código', detail?.codigo], ['Nombre', detail?.nombre], ['Descripción', detail?.descripcion],
            ['URL de imagen', detail?.imagenUrl], ['Estado', detail?.estado ? 'Activo' : 'Inactivo']],
        menus: [['Etiqueta', detail?.label], ['Ruta', detail?.url], ['Orden', detail?.orden], ['Icono', detail?.icon],
            ['Menú padre', rows.find(row => row.id === detail?.padreId)?.label], ['Estado', detail?.estado ? 'Activo' : 'Inactivo']],
        'modulos-rol': [['Rol', choices.find(option => option.value === selected)?.label], ['Módulo', detail?.modulo?.nombre],
            ['Código del módulo', detail?.modulo?.codigo], ['Estado', detail?.estado ? 'Activo' : 'Inactivo'], ['Fecha de asignación', detail?.fechaAsignacion]],
        'roles-usuario': [['Usuario', choices.find(option => option.value === selected)?.label], ['Rol', detail?.role?.rol],
            ['Estado', detail?.estado ? 'Activo' : 'Inactivo'], ['Fecha de asignación', detail?.fechaAsignacion]]
    };

    return (
        <section className="card">
            <Messages ref={messages} />
            <BusyDialog visible={loading || busy || previewLoading}
                label={busy ? 'Guardando cambios' : previewLoading ? 'Cargando información' : 'Cargando registros'} />
            <div className="flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
                <h1 className="text-3xl m-0">{config.title}</h1>
                {admin && (
                    <Button label={userRows ? 'Agregar' : assignment ? 'Asignar' : section === 'roles' ? 'Crear rol' : section === 'modulos' ? 'Crear módulo' : 'Crear menú'} icon="pi pi-plus"
                        disabled={nested && (!selected || loading)} onClick={() => open('save')} />
                )}
            </div>
            {nested && (
                <div className="flex flex-column gap-2 mb-4">
                    <label htmlFor="scope">{section === 'menus' ? 'Módulo' : section === 'modulos-rol' ? 'Rol' : 'Usuario'}</label>
                    <Dropdown inputId="scope" value={selected || null} options={choices} filter placeholder="Seleccionar"
                        onChange={event => { setRows([]); setSelected(event.value); }} className="w-full sm:w-20rem" />
                </div>
            )}
            <Notices text={error} />
            <StatusTabs rows={displayedRows}>{visibleRows => (
            <DataTable {...advancedFilters} value={visibleRows} loading={loading} paginator rows={10} rowsPerPageOptions={[10, 20, 50]}
                emptyMessage="No hay registros para mostrar." stripedRows scrollable>
                {section === 'roles' && (
                    <Column header="Imagen" body={(row: Row) => row.imagenUrl ? (
                        <img src={row.imagenUrl} alt={`Imagen de ${row.rol}`} width={40} height={40} className="border-round" style={{ objectFit: 'cover' }} />
                    ) : '—'} />
                )}
                {fields.map(field => <Column key={field} {...columnFilter(field, fieldLabels[field], field === 'orden')} />)}
                {section === 'menus' && <Column {...columnFilter('nivel', 'Nivel', true)} body={(row: Row) => row.padreId ? '2 · Opción' : '1 · Entidad'} />}
                {section === 'menus' && <Column {...columnFilter('parentLabel', 'Menú padre')} />}
                <Column header="Estado" body={(row: Row) => (
                    <div className="flex align-items-center gap-2">
                        <Tag severity={row.estado ? 'success' : 'warning'} value={row.estado ? 'Activo' : 'Inactivo'} />
                        {admin && row.estado === false && <Button type="button" size="small" text icon="pi pi-check"
                            label="Activar" onClick={() => open('activate', row)} />}
                    </div>
                )} />
                <Column header="Acciones" body={(row: Row) => (
                    <div className="flex gap-2">
                        {admin && <Button type="button" size="small" text icon="pi pi-pencil"
                            aria-label={userRows ? `Editar a ${row.username}` : 'Editar'} title="Editar" onClick={() => open('save', row)} />}
                        {admin && userRows && <Button type="button" size="small" text icon="pi pi-key"
                            aria-label={`Restablecer contraseña de ${row.username}`} title="Restablecer contraseña"
                            onClick={() => open('password', row)} />}
                        <Button type="button" size="small" text icon="pi pi-info-circle"
                            aria-label={userRows ? `Mostrar información de ${row.username}` : 'Visualizar'}
                            title="Visualizar" disabled={previewLoading}
                            onClick={() => userRows ? void viewUser(row) : setDetail(row)} />
                        {admin && <Button type="button" size="small" text severity="danger" icon="pi pi-trash"
                            aria-label={userRows ? `Eliminar a ${row.username}` : 'Eliminar'} title="Eliminar"
                            onClick={() => open('delete', row)} />}
                        {userRows && admin && <Button type="button" size="small" text severity="danger" icon="pi pi-user-minus"
                            aria-label={`Desactivar a ${row.username}`} title="Desactivar" disabled={!row.estado}
                            onClick={() => open('deactivate', row)} />}
                    </div>
                )} />
            </DataTable>
            )}</StatusTabs>
            {detail && (
                <Dialog visible modal header={userRows ? `Información de ${detail.username}` : 'Información del registro'}
                    onHide={() => setDetail(null)} style={{ width: '48rem', maxWidth: '95vw' }}>
                    {(userRows ? detail.avatar : detail.imagenUrl) && (
                        <img src={(userRows ? detail.avatar : detail.imagenUrl)!} alt={userRows ? 'Foto del usuario' : 'Imagen asociada'}
                            width={72} height={72} className="border-round mb-3" style={{ objectFit: 'cover' }} />
                    )}
                    {userRows ? <NewUserFields user={detail} disabled /> : (
                        <div className="grid">
                            {detailFields[section]?.map(([label, value], index) => (
                                <div className="col-12 md:col-6 flex flex-column gap-2" key={label}>
                                    <label htmlFor={`record-${index}`}>{label}</label>
                                    <InputText id={`record-${index}`} value={String(value ?? '—')} disabled />
                                </div>
                            ))}
                        </div>
                    )}
                    {section === 'roles' && <Button type="button" text icon="pi pi-sitemap" label="Ver menú del rol"
                        onClick={() => { setDetail(null); void viewMenu(detail); }} />}
                </Dialog>
            )}
            {preview && (
                <Dialog visible modal header={`Menú de ${preview.rol}`} onHide={() => setPreview(null)}
                    style={{ width: '44rem', maxWidth: '95vw' }}>
                    <StatusTabs rows={menuRows(preview.menu)}>{visibleRows => (
                    <DataTable {...previewFilters} value={visibleRows} stripedRows paginator rows={10} emptyMessage="Sin menús">
                        <Column {...columnFilter('nivel', 'Nivel', true)} />
                        <Column {...columnFilter('label', 'Etiqueta')} />
                        <Column {...columnFilter('parent', 'Menú padre')} />
                        <Column {...columnFilter('url', 'Ruta')} />
                        <Column header="Estado" body={(node: MenuNode) => (
                            <div className="flex align-items-center gap-2">
                                <Tag severity={node.estado === false ? 'warning' : 'success'} value={node.estado === false ? 'Inactivo' : 'Activo'} />
                                {admin && node.estado === false && <Button type="button" size="small" text icon="pi pi-check" label="Activar"
                                    disabled={previewLoading} onClick={() => void openPreviewItem('activate', node)} />}
                            </div>
                        )} />
                        <Column header="Acciones" body={(node: ReturnType<typeof menuRows>[number]) => (
                            <div className="flex gap-2">
                                {admin && <Button type="button" size="small" text icon="pi pi-pencil" aria-label={`Editar ${node.label}`}
                                    title="Editar" disabled={previewLoading} onClick={() => void openPreviewItem('save', node)} />}
                                <Button type="button" size="small" text icon="pi pi-info-circle" aria-label={`Visualizar ${node.label}`}
                                    title="Visualizar" onClick={() => setMenuInfo(node)} />
                                {admin && <Button type="button" size="small" text severity="danger" icon="pi pi-trash"
                                    aria-label={`Eliminar ${node.label}`} title="Eliminar" disabled={previewLoading}
                                    onClick={() => void openPreviewItem('delete', node)} />}
                            </div>
                        )} />
                    </DataTable>
                    )}</StatusTabs>
                </Dialog>
            )}
            {menuInfo && (
                <Dialog visible modal header="Información del menú" onHide={() => setMenuInfo(null)}
                    style={{ width: '34rem', maxWidth: '95vw' }}>
                    <div className="grid">
                        {Object.entries({ Etiqueta: menuInfo.label, Nivel: menuInfo.nivel, Padre: menuInfo.parent, Ruta: menuInfo.url }).map(([label, value]) => (
                            <div key={label} className="col-12 flex flex-column gap-2">
                                <label htmlFor={`menu-info-${label}`}>{label}</label>
                                <InputText id={`menu-info-${label}`} disabled value={String(value || value === 0 ? value : '—')} />
                            </div>
                        ))}
                    </div>
                </Dialog>
            )}
            {editor && (
                <Dialog visible modal header={editor.action === 'activate' ? 'Confirmar activación' : editor.action === 'delete' ? 'Confirmar eliminación' : editor.action === 'password' ? 'Restablecer contraseña' : userRows ? (editor.action === 'deactivate' ? 'Confirmar desactivación' : editor.row ? 'Editar usuario' : 'Registrar usuario')
                    : assignment ? 'Asignar' : editor.row ? 'Editar' : 'Crear'} onHide={() => { if (!busy) setEditor(null); }}
                    closable={!busy} closeOnEscape={!busy} style={{ width: userRows ? '48rem' : '34rem', maxWidth: '95vw' }}>
                    <form className="flex flex-column gap-3" noValidate onSubmit={submit}>
                        <Notices text={dialogError} />
                        {editor.action === 'activate' ? <p>¿Confirmas que deseas activar este registro?</p> : editor.action === 'delete' ? <p>¿Confirmas que deseas eliminar {userRows ? `a ${editor.row?.username}` : 'este registro'}?</p> : userRows && editor.action !== 'password' ? (editor.action === 'deactivate'
                            ? <p>¿Deseas desactivar a <strong>{editor.row?.username}</strong>? Esta cuenta dejará de tener acceso.</p>
                            : <NewUserFields user={editor.row} />)
                            : section === 'roles' && !editor.menu ? (
                                <>
                                    <label htmlFor="rol">Nombre del rol</label>
                                    <InputText id="rol" name="rol" required minLength={2} maxLength={50}
                                        pattern="[A-Za-z0-9_]+" defaultValue={editor.row?.rol} />
                                    <>
                                            {editor.row?.imagenUrl && <img src={editor.row.imagenUrl} alt="Foto actual del rol"
                                                width={72} height={72} className="border-round" style={{ objectFit: 'cover' }} />}
                                            <span id="role-image-label">{editor.row ? 'Cambiar imagen' : 'Imagen del rol'}</span>
                                            <FileUpload name="imagen" mode="advanced" accept="image/png,image/jpeg,image/webp"
                                                maxFileSize={1000000} chooseLabel="Elegir imagen" cancelLabel="Quitar"
                                                aria-labelledby="role-image-label"
                                                headerTemplate={({ className, chooseButton, cancelButton }) => (
                                                    <div className={className}>{chooseButton}{cancelButton}</div>
                                                )}
                                                onSelect={event => setImage(event.files[0] ?? null)}
                                                onClear={() => setImage(null)} onRemove={() => setImage(null)}
                                                onValidationFail={() => setDialogError('La imagen supera el límite de 1 MB.')}
                                                invalidFileSizeMessageSummary="La imagen supera el límite."
                                                invalidFileSizeMessageDetail="El tamaño máximo es 1 MB."
                                                emptyTemplate={<p className="m-0">Arrastra una imagen PNG, JPEG o WebP. Máximo 1 MB.</p>} />
                                    </>
                                    <label><input name="estado" type="checkbox" defaultChecked={editor.row?.estado ?? true} /> Activo</label>
                                </>
                            ) : section === 'modulos' ? (
                                <>
                                    <label htmlFor="module-code">Código</label>
                                    <InputText id="module-code" name="codigo" required minLength={2} maxLength={50}
                                        pattern="[A-Za-z0-9_]+" defaultValue={editor.row?.codigo} />
                                    <label htmlFor="module-name">Nombre</label>
                                    <InputText id="module-name" name="nombre" required minLength={2} maxLength={100} defaultValue={editor.row?.nombre} />
                                    <label htmlFor="module-description">Descripción</label>
                                    <InputText id="module-description" name="descripcion" maxLength={255} defaultValue={editor.row?.descripcion ?? ''} />
                                    <label htmlFor="module-image">URL de imagen</label>
                                    <InputText id="module-image" name="imagenUrl" maxLength={1000} defaultValue={editor.row?.imagenUrl ?? ''} />
                                    <label><input name="estado" type="checkbox" defaultChecked={editor.row?.estado ?? true} /> Activo</label>
                                </>
                            ) : section === 'menus' || editor.menu ? (
                                <>
                                    <label htmlFor="label">Etiqueta</label>
                                    <InputText id="label" name="label" required maxLength={100} defaultValue={editor.row?.label} />
                                    <label htmlFor="parent">Menú padre</label>
                                    <Dropdown inputId="parent" options={parentOptions} value={relatedId} showClear
                                        placeholder="Nivel 1 · Entidad" onChange={event => setRelatedId(event.value ?? null)} />
                                    <label htmlFor="url">Ruta interna</label>
                                    <InputText id="url" name="url" maxLength={255} placeholder="/?seccion=roles" defaultValue={editor.row?.url ?? ''} />
                                    <label htmlFor="icon">Icono PrimeIcons</label>
                                    <InputText id="icon" name="icon" maxLength={100} placeholder="pi pi-list" defaultValue={editor.row?.icon ?? ''} />
                                    <label htmlFor="orden">Orden</label>
                                    <InputText id="orden" name="orden" type="number" min={0} max={2147483647} required defaultValue={editor.row?.orden ?? 0} />
                                    <label><input name="estado" type="checkbox" defaultChecked={editor.row?.estado ?? true} /> Activo</label>
                                </>
                            ) : editor.action === 'password' ? (
                                <>
                                    <Notices severity="info" text={`Se generará una contraseña nueva y se enviará al correo registrado ${editor.row?.email}. Las sesiones de esta cuenta se cerrarán.`} />
                                </>
                            ) : (
                                <>
                                    <label htmlFor="target">{section === 'modulos-rol' ? 'Módulo' : 'Rol'}</label>
                                    <Dropdown inputId="target" value={relatedId} options={targetOptions} filter
                                        onChange={event => setRelatedId(event.value)} placeholder="Seleccionar" />
                                    {editor.row && (
                                        <label><input name="estado" type="checkbox" defaultChecked={editor.row.estado} /> Activo</label>
                                    )}
                                </>
                            )}
                        <div className="flex justify-content-end gap-2">
                            <Button icon="pi pi-times" label="Cancelar" type="button" text disabled={busy} onClick={() => setEditor(null)} />
                            <Button icon={editor.action === 'activate' ? 'pi pi-check' : editor.action === 'deactivate' ? 'pi pi-user-minus'
                                : editor.action === 'delete' ? 'pi pi-trash' : editor.action === 'password' ? 'pi pi-key' : 'pi pi-save'}
                                label={editor.action === 'activate' ? 'Activar' : editor.action === 'deactivate' ? 'Desactivar' : editor.action === 'delete' ? 'Eliminar' : editor.action === 'password' ? 'Restablecer y enviar' : 'Guardar'} type="submit"
                                severity={editor.action === 'delete' || editor.action === 'deactivate' ? 'danger' : undefined} loading={busy} />
                        </div>
                    </form>
                </Dialog>
            )}
        </section>
    );
}
