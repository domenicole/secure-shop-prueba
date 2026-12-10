import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';

import { EntityManager, QueryFailedError, Repository } from 'typeorm';

import { RolesService } from '../roles/roles.service.js';

import { UsersService } from '../users/users.service.js';

import { UpdateUserRoleDto } from './dto/update-user-role.dto.js';
import { CreateUserRoleDto } from './dto/create-user-role.dto.js';

import { User } from '../users/entities/user.entity.js';
import { UserNotices } from '../users/user-notices.service.js';
import { UserRole } from './entities/user-role.entity.js';

@Injectable()
export class UserRolesService {
  constructor(
    @InjectRepository(UserRole)
    private readonly userRolesRepository: Repository<UserRole>,

    private readonly usersService: UsersService,

    private readonly rolesService: RolesService,
    private readonly notices: UserNotices,
  ) {}

  async create(dto: CreateUserRoleDto) {
    const [userExists, roleExists] = await Promise.all([
      this.usersService.exists(dto.userId),

      this.rolesService.exists(dto.roleId),
    ]);

    if (!userExists) {
      throw new NotFoundException('Usuario no encontrado');
    }

    if (!roleExists) {
      throw new NotFoundException('Rol no encontrado');
    }

    const relation = this.userRolesRepository.create(dto);

    try {
      return await this.userRolesRepository.manager.transaction(async manager => {
        const email = await this.userEmail(manager, dto.userId);
        await manager.insert(UserRole, relation);
        await this.notices.enqueue(manager, email, 'Rol asignado a tu cuenta');
        return manager.findOneByOrFail(UserRole, { userId: dto.userId, roleId: dto.roleId });
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (
          error.driverError as {
            code?: string;
          }
        )?.code === '23505'
      ) {
        throw new ConflictException('El usuario ya posee este rol');
      }

      throw error;
    }
  }

  async findByUser(userId: string) {
    const exists = await this.usersService.exists(userId);

    if (!exists) {
      throw new NotFoundException('Usuario no encontrado');
    }

    return this.userRolesRepository.find({
      where: {
        userId,
      },

      relations: {
        role: true,
      },

      order: {
        fechaAsignacion: 'DESC',
      },
    });
  }

  async update(userId: string, roleId: string, dto: UpdateUserRoleDto): Promise<void> {
    if (!(await this.rolesService.exists(dto.roleId))) {
      throw new NotFoundException('Rol no encontrado');
    }
    try {
      await this.userRolesRepository.manager.transaction(async manager => {
        const email = await this.userEmail(manager, userId);
        const previous = await manager.findOneBy(UserRole, { userId, roleId });
        if (!previous) throw new NotFoundException('La asignación usuario-rol no existe');
        if (previous.roleId === dto.roleId && previous.estado === dto.estado) return;
        await manager.update(UserRole, { userId, roleId }, dto);
        await this.notices.enqueue(manager, email, 'Asignación de rol actualizada');
      });
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
        throw new ConflictException('El usuario ya posee este rol');
      }
      throw error;
    }
  }

  async remove(userId: string, roleId: string): Promise<void> {
    await this.userRolesRepository.manager.transaction(async manager => {
      const email = await this.userEmail(manager, userId);
      const result = await manager.delete(UserRole, { userId, roleId });
      if (!result.affected) throw new NotFoundException('La asignación usuario-rol no existe');
      await this.notices.enqueue(manager, email, 'Rol retirado de tu cuenta');
    });
  }

  private async userEmail(manager: EntityManager, userId: string) {
    const user = await manager.findOne(User, { where: { id: userId }, lock: { mode: 'pessimistic_write' } });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return user.email;
  }
}
