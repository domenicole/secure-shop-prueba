import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CreateRoleDto } from './dto/create-role.dto.js';
import { UpdateRoleDto } from './dto/update-role.dto.js';
import { RolesService } from './roles.service.js';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto/pagination-query.dto.js';
import { Roles } from '../auth/decorators/roles/roles.decorator.js';

function roleImage(imagen?: { buffer: Buffer }): string | undefined {
  if (!imagen) return undefined;

  const { buffer } = imagen;
  const header = buffer.subarray(0, 12).toString('hex');
  const format = header.startsWith('89504e470d0a1a0a') ? 'png'
    : header.startsWith('ffd8ff') ? 'jpeg'
    : header.startsWith('52494646') && header.endsWith('57454250') ? 'webp'
    : null;
  if (!format) throw new BadRequestException('Selecciona una imagen PNG, JPEG o WebP');

  return `data:image/${format};base64,${buffer.toString('base64')}`;
}

@Controller('roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Post()
  @UseInterceptors(FileInterceptor('imagen', { limits: { fileSize: 1_000_000, files: 1 } }))
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiBody({ schema: {
    type: 'object', required: ['rol'], properties: {
      rol: { type: 'string' },
      estado: { type: 'boolean' },
      imagen: { type: 'string', format: 'binary', description: 'PNG, JPEG o WebP, máximo 1 MB' },
    },
  } })
  @Roles('ADMIN')
  @Throttle({
    default: {
      limit: 20,
      ttl: 60_000,
    },
  })
  create(
    @Body()
    dto: CreateRoleDto,
    @UploadedFile() imagen?: { buffer: Buffer },
  ) {
    return this.rolesService.create(dto, roleImage(imagen));
  }

  @Get()
  @Roles('ADMIN', 'OPERADOR')
  findAll(
    @Query()
    pagination: PaginationQueryDto,
  ) {
    return this.rolesService.findAll(pagination);
  }

  @Get(':id')
  @Roles('ADMIN', 'OPERADOR')
  findOne(
    @Param(
      'id',
      new ParseUUIDPipe({
        version: '4',
      }),
    )
    id: string,
  ) {
    return this.rolesService.findOne(id);
  }

  @Patch(':id')
  @UseInterceptors(FileInterceptor('imagen', { limits: { fileSize: 1_000_000, files: 1 } }))
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiBody({ schema: {
    type: 'object', properties: {
      rol: { type: 'string' },
      estado: { type: 'boolean' },
      imagen: { type: 'string', format: 'binary', description: 'PNG, JPEG o WebP, máximo 1 MB' },
    },
  } })
  @Roles('ADMIN')
  update(
    @Param(
      'id',
      new ParseUUIDPipe({
        version: '4',
      }),
    )
    id: string,

    @Body()
    dto: UpdateRoleDto,
    @UploadedFile() imagen?: { buffer: Buffer },
  ) {
    return this.rolesService.update(id, dto, roleImage(imagen));
  }

  @Delete(':id')
  @Roles('ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param(
      'id',
      new ParseUUIDPipe({
        version: '4',
      }),
    )
    id: string,
  ): Promise<void> {
    await this.rolesService.remove(id);
  }
}
