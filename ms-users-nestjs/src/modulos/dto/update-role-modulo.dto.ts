import { PartialType } from '@nestjs/mapped-types';
import { IsBoolean, ValidateIf } from 'class-validator';
import { AssignModuloDto } from './assign-modulo.dto.js';

export class UpdateRoleModuloDto extends PartialType(AssignModuloDto, { skipNullProperties: false }) {
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  estado?: boolean;
}
