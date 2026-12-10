import { OmitType } from '@nestjs/mapped-types';
import { IsString, IsUUID, Matches } from 'class-validator';
import { CreateUserDto } from '../users/dto/create-user.dto.js';

export class EmailCodeDto {
  @IsUUID('4')
  challengeId!: string;

  @IsString()
  @Matches(/^[0-9]{6}$/)
  code!: string;
}

export class GoogleCompleteDto {
  @IsUUID('4')
  ticket!: string;

}

export class GoogleRegisterDto extends OmitType(CreateUserDto, ['roleId', 'estado', 'email'] as const) {
  @IsUUID('4')
  ticket!: string;
}
