import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

import { randomBytes, randomInt } from 'node:crypto';
import { AuthChallenge } from '../auth/auth-challenge.entity.js';
import { IsNull, Like, MoreThan, QueryFailedError, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { RegisterUserDto } from './dto/register-user.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { GmailSender } from '../auth/gmail-sender.service.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UserNotices } from './user-notices.service.js';
import { User } from './entities/user.entity.js';
import { Role } from '../roles/entities/role.entity.js';
import { UserRole } from '../user-roles/entities/user-role.entity.js';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto/pagination-query.dto.js';

function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }

  const driverError = error.driverError as {
    code?: string;
  };

  return driverError?.code === '23505';
}

function usernameBase(nombres: string, apellidos: string): string {
  const words = (value: string) => value.trim().split(/\s+/)
    .map(word => word.normalize('NFKD').toLowerCase().replace(/[^a-z]/g, ''))
    .filter(Boolean);
  const [firstName] = words(nombres);
  const [firstSurname, secondSurname] = words(apellidos);
  if (!firstName || !firstSurname) {
    throw new BadRequestException('Ingresa nombres y apellidos válidos para generar el usuario');
  }
  return `${firstName}.${firstSurname}${secondSurname?.[0] ?? ''}`.slice(0, 50);
}

async function availableUsername(users: Repository<User>, base: string): Promise<string> {
  const taken = await users.find({
    where: { username: Like(`${base.slice(0, 40)}%`) },
    select: { username: true },
    withDeleted: true,
  });
  const used = new Set(taken.map(user => user.username));
  let username = base;
  for (let number = 1; used.has(username); number++) {
    const suffix = String(number);
    username = base.slice(0, 50 - suffix.length) + suffix;
  }
  return username;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly gmail: GmailSender,
    private readonly notices: UserNotices,
  ) {}

  async register({ password, confirmPassword, ...data }: RegisterUserDto) {
    if (password !== confirmPassword) throw new BadRequestException('Las contraseñas no coinciden');
    if (password === data.cedula) throw new BadRequestException('La contraseña debe ser distinta de la cédula');
    const user = await this.persistNewUser(data, password, { rol: 'CLIENTE' });
    return { username: user.username };
  }

  async create({ roleId, ...data }: CreateUserDto): Promise<User> {
    return this.persistNewUser(data, data.cedula, roleId ? { id: roleId } : undefined);
  }

  registerWithGoogle(data: Omit<CreateUserDto, 'roleId' | 'estado'>, sub: string, ticket: string) {
    return this.persistNewUser(data, randomBytes(48).toString('base64url'), { rol: 'CLIENTE' }, { sub, ticket });
  }

  private async persistNewUser(
    data: Omit<CreateUserDto, 'roleId'>,
    password: string,
    roleFilter?: { id: string } | { rol: string },
    google?: { sub: string; ticket: string },
  ): Promise<User> {
    const base = usernameBase(data.nombres, data.apellidos);
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

    for (;;) {
      try {
        return await this.usersRepository.manager.transaction(async manager => {
          const role = roleFilter ? await manager.findOne(Role, {
            where: { ...roleFilter, estado: true },
            lock: { mode: 'pessimistic_read' },
          }) : null;
          if (roleFilter && !role) {
            if ('rol' in roleFilter) throw new ServiceUnavailableException('El registro no está disponible en este momento');
            throw new NotFoundException('Rol activo no encontrado');
          }
          if (google) {
            const consumed = await manager.delete(AuthChallenge, {
              id: google.ticket, kind: 'google-login', expiresAt: MoreThan(new Date()), attempts: MoreThan(0),
            });
            if (!consumed.affected) throw new UnauthorizedException('La verificación con Google ha expirado');
          }
          const users = manager.getRepository(User);
          const username = await availableUsername(users, base);
          const { id } = await users.save(users.create({ ...data, username, passwordHash, googleSub: google?.sub }));
          if (role) await manager.insert(UserRole, { userId: id, roleId: role.id });
          await this.notices.enqueue(manager, data.email, google ? 'Cuenta creada con Google' : 'Cuenta creada');
          return users.findOneOrFail({ where: { id }, relations: { userRoles: { role: true } } });
        });
      } catch (error) {
        if (error instanceof QueryFailedError &&
          (error.driverError as { constraint?: string }).constraint === 'UQ_users_username') continue;
        if (isUniqueViolation(error)) {
          if (google) {
            throw new ConflictException(
              'No se pudo crear la cuenta con Google. Revisa la cédula y el teléfono. Si ya tienes una cuenta, solicita al administrador que revise tu registro.',
            );
          }
          throw new ConflictException('Los datos del usuario entran en conflicto con un registro existente');
        }
        throw error;
      }
    }
  }

  async previewUsername(nombres: string, apellidos: string) {
    return { username: await availableUsername(this.usersRepository, usernameBase(nombres, apellidos)) };
  }

  async getProfile(id: string) {
    const user = await this.usersRepository.createQueryBuilder('usuario')
      .select(['usuario.username', 'usuario.nombres', 'usuario.apellidos', 'usuario.email',
        'usuario.telefono', 'usuario.fechaNacimiento', 'usuario.avatar'])
      .where('usuario.id = :id AND usuario.estado = TRUE', { id })
      .getOne();
    if (!user) throw new NotFoundException('Usuario no encontrado');
    const { username, nombres, apellidos, email, telefono, fechaNacimiento, avatar } = user;
    return { username, nombres, apellidos, email, telefono, fechaNacimiento, avatar };
  }

  async getAvatar(id: string) {
    const user = await this.usersRepository.createQueryBuilder('usuario')
      .select(['usuario.id', 'usuario.avatar'])
      .where('usuario.id = :id', { id })
      .getOne();
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return { avatar: user.avatar };
  }

  async updateProfile(id: string, dto: UpdateProfileDto) {
    try {
      await this.usersRepository.manager.transaction(async manager => {
        const users = manager.getRepository(User);
        const user = await users.createQueryBuilder('user').addSelect('user.avatar')
          .where('user.id = :id AND user.estado = TRUE', { id }).setLock('pessimistic_write').getOne();
        if (!user) throw new NotFoundException('Usuario no encontrado');
        const changes = Object.entries(dto).filter(([key, value]) => value !== undefined && user[key as keyof User] !== value);
        if (!changes.length) return;
        await users.update(id, Object.fromEntries(changes) as UpdateProfileDto);
        const event = dto.email && dto.email !== user.email ? 'Correo de la cuenta actualizado' : 'Perfil actualizado';
        await this.notices.enqueue(manager, user.email, event);
        if (dto.email && dto.email !== user.email) await this.notices.enqueue(manager, dto.email, event);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('El correo o teléfono ya está en uso');
      throw error;
    }
    return this.getProfile(id);
  }

  async findAll(pagination: PaginationQueryDto) {
    const { page, limit } = pagination;

    const [data, total] = await this.usersRepository.findAndCount({
      relations: {
        userRoles: {
          role: true,
        },
      },

      skip: (page - 1) * limit,

      take: limit,

      order: {
        fechaCreacion: 'DESC',
      },
    });

    return {
      data,

      meta: {
        page,
        limit,
        total,

        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string): Promise<User> {
    const user = await this.usersRepository.findOne({
      where: {
        id,
      },

      relations: {
        userRoles: {
          role: true,
        },
      },
    });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }
    return user;
  }

  async findByCedula(cedula: string): Promise<User> {
    const user = await this.usersRepository.findOne({
      where: {
        cedula,
      },

      relations: {
        userRoles: {
          role: true,
        },
      },
    });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    return user;
  }

  async exists(id: string): Promise<boolean> {
    return this.usersRepository.exists({
      where: {
        id,
      },
    });
  }

  async update(id: string, dto: UpdateUserDto): Promise<User> {
    try {
      await this.usersRepository.manager.transaction(async manager => {
        const users = manager.getRepository(User);
        const user = await users.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!user) throw new NotFoundException('Usuario no encontrado');
        const changes = Object.entries(dto).filter(([key, value]) => value !== undefined && user[key as keyof User] !== value);
        if (!changes.length) return;
        await users.update(id, Object.fromEntries(changes) as UpdateUserDto);
        const event = dto.estado !== undefined && dto.estado !== user.estado
          ? (dto.estado ? 'Cuenta activada' : 'Cuenta desactivada')
          : dto.email && dto.email !== user.email ? 'Correo de la cuenta actualizado' : 'Datos de la cuenta actualizados';
        await this.notices.enqueue(manager, user.email, event);
        if (dto.email && dto.email !== user.email) await this.notices.enqueue(manager, dto.email, 'Correo de la cuenta actualizado');
      });
      return this.findOne(id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Los datos del usuario entran en conflicto con un registro existente',
        );
      }
      throw error;
    }
  }

  async changePassword(id: string, { currentPassword, password, confirmPassword }: ChangePasswordDto): Promise<void> {
    if (password !== confirmPassword) throw new BadRequestException('Las contraseñas no coinciden');
    if (password === currentPassword) throw new BadRequestException('La nueva contraseña debe ser diferente');

    const user = await this.usersRepository.createQueryBuilder('usuario')
      .addSelect('usuario.passwordHash')
      .where('usuario.id = :id AND usuario.estado = TRUE', { id })
      .getOne();
    if (!user || !(await argon2.verify(user.passwordHash, currentPassword))) {
      throw new BadRequestException('La contraseña actual es incorrecta');
    }

    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await this.usersRepository.manager.transaction(async manager => {
      const result = await manager.update(User,
        { id, estado: true, fechaEliminacion: IsNull(), passwordHash: user.passwordHash, email: user.email },
        { passwordHash, tokenVersion: () => '"token_version" + 1' },
      );
      if (!result.affected) throw new ConflictException('La cuenta cambió durante la operación. Intenta nuevamente.');
      await this.notices.enqueue(manager, user.email, 'Contraseña modificada');
    });
  }

  async resetPassword(id: string): Promise<void> {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#%+=?_*-';
    let password: string;
    do {
      password = Array.from({ length: 16 }, () => alphabet[randomInt(alphabet.length)]).join('');
    } while (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[!@#%+=?_*-]/.test(password));

    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await this.usersRepository.manager.transaction(async manager => {
      const users = manager.getRepository(User);
      const user = await users.findOne({
        where: { id, fechaEliminacion: IsNull() },
        select: { id: true, email: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new NotFoundException('Usuario no encontrado');
      await users.update(id, { passwordHash, tokenVersion: () => '"token_version" + 1' });
      await this.gmail.sendResetPassword(user.email, password);
    });
  }

  async remove(id: string): Promise<void> {
    await this.usersRepository.manager.transaction(async manager => {
      const users = manager.getRepository(User);
      const user = await users.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!user) throw new NotFoundException('Usuario no encontrado');
      await users.softDelete(id);
      await this.notices.enqueue(manager, user.email, 'Cuenta eliminada');
    });
  }

  async findForAuthentication(identifier: string): Promise<User | null> {
    const normalized = identifier.trim().toLowerCase();

    return (
      this.usersRepository
        .createQueryBuilder('user')

        /*
         * passwordHash tiene:
         *
         * select: false
         *
         * por eso se solicita explícitamente.
         */
        .addSelect('user.passwordHash')

        .where(
          `
        (
          LOWER(user.username) = :identifier
          OR
          LOWER(user.email) = :identifier
        )
      `,
          {
            identifier: normalized,
          },
        )

        .andWhere('user.estado = :estado', {
          estado: true,
        })

        .andWhere('user.fechaEliminacion IS NULL')

        .getOne()
    );
  }

  async findActiveWithRoles(id: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')

      .leftJoinAndSelect(
        'user.userRoles',
        'userRole',
        `
        userRole.estado = :userRoleActive
      `,
        {
          userRoleActive: true,
        },
      )

      .leftJoinAndSelect(
        'userRole.role',
        'role',
        `
        role.estado = :roleActive
        AND role.fechaEliminacion IS NULL
      `,
        {
          roleActive: true,
        },
      )

      .where('user.id = :id', {
        id,
      })

      .andWhere('user.estado = :userActive', {
        userActive: true,
      })

      .andWhere('user.fechaEliminacion IS NULL')

      .getOne();
  }

  async incrementTokenVersion(userId: string): Promise<void> {
    const result = await this.usersRepository.increment(
      {
        id: userId,

        estado: true,

        fechaEliminacion: IsNull(),
      },
      'tokenVersion',
      1,
    );

    if (!result.affected) {
      throw new NotFoundException('Usuario no encontrado');
    }
  }
}
