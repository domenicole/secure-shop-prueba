import type { DataSource } from 'typeorm';
import { Menu } from '../menus/entities/menu.entity.js';
import { Modulo } from '../modulos/entities/modulo.entity.js';
import { RoleModulo } from '../modulos/entities/role-modulo.entity.js';

const menuGroups = [
  { id: 10, label: 'Usuarios', icon: 'pi pi-fw pi-users', children: [
    { id: 11, label: 'Listado de usuarios', icon: 'pi pi-fw pi-list', section: 'usuarios' },
  ] },
  { id: 20, label: 'Roles', icon: 'pi pi-fw pi-shield', children: [
    { id: 21, label: 'Listado de roles', icon: 'pi pi-fw pi-list', section: 'roles' },
  ] },
  { id: 30, label: 'Módulos', icon: 'pi pi-fw pi-th-large', children: [
    { id: 31, label: 'Listado de módulos', icon: 'pi pi-fw pi-list', section: 'modulos' },
  ] },
  { id: 40, label: 'Menús', icon: 'pi pi-fw pi-sitemap', children: [
    { id: 32, label: 'Menús por módulo', icon: 'pi pi-fw pi-list', section: 'menus' },
  ] },
  { id: 50, label: 'Roles de usuario', icon: 'pi pi-fw pi-user-edit', children: [
    { id: 12, label: 'Roles por usuario', icon: 'pi pi-fw pi-list', section: 'roles-usuario' },
  ] },
  { id: 60, label: 'Módulos de rol', icon: 'pi pi-fw pi-link', children: [
    { id: 22, label: 'Módulos por rol', icon: 'pi pi-fw pi-list', section: 'modulos-rol' },
  ] },
];

function menuId(number: number) {
  return `3d802702-d519-4af4-a246-${String(number).padStart(12, '0')}`;
}

export async function seedAdministracion(dataSource: DataSource, roleId: string) {
  await dataSource.transaction(async manager => {
    const modulos = manager.getRepository(Modulo);
    await modulos.upsert({
      codigo: 'ADMIN',
      nombre: 'Administración',
      descripcion: 'Gestión de usuarios, roles, módulos y menús',
      imagenUrl: '/imagenes/administracion.svg',
      estado: true,
      fechaEliminacion: null,
    }, ['codigo']);

    const { id: moduloId } = await modulos.findOneByOrFail({ codigo: 'ADMIN' });
    await manager.createQueryBuilder().insert().into(RoleModulo).values({ roleId, moduloId }).orIgnore().execute();

    const menus = manager.getRepository(Menu);
    await menus.update({ id: menuId(13), moduloId }, { estado: false });
    for (const [index, group] of menuGroups.entries()) {
      const padreId = menuId(group.id);
      await menus.upsert({
        id: padreId, moduloId, padreId: null, label: group.label,
        icon: group.icon, url: null, orden: index, estado: true,
      }, ['id']);

      await menus.upsert(group.children.map((child, childIndex) => ({
        id: menuId(child.id),
        moduloId, padreId, label: child.label, icon: child.icon,
        url: `/?seccion=${child.section}`,
        orden: childIndex, estado: true,
      })), ['id']);
    }
  });
}
