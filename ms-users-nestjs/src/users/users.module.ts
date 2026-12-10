import { Module } from '@nestjs/common';
import { GmailSender } from '../auth/gmail-sender.service.js';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserNotices } from './user-notices.service.js';
import { UserEmailNotice } from './entities/user-email-notice.entity.js';
import { User } from './entities/user.entity.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([User, UserEmailNotice])],
  controllers: [UsersController],
  providers: [UsersService, GmailSender, UserNotices],
  exports: [UsersService, GmailSender, UserNotices],
})
export class UsersModule {}
