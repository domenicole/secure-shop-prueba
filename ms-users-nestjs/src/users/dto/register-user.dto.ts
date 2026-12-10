import { OmitType } from '@nestjs/mapped-types';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { CreateUserDto } from './create-user.dto.js';

export class RegisterUserDto extends OmitType(CreateUserDto, ['roleId', 'estado'] as const) {
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  confirmPassword!: string;
}
