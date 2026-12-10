import { PickType } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import { CreateUserRoleDto } from './create-user-role.dto.js';

export class UpdateUserRoleDto extends PickType(CreateUserRoleDto, ['roleId'] as const) {
  @IsBoolean()
  estado!: boolean;
}
