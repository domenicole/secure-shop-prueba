import { IsString, MaxLength, MinLength } from 'class-validator';
import { ResetPasswordDto } from './reset-password.dto.js';

export class ChangePasswordDto extends ResetPasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;
}
