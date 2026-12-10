import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { GmailSender } from '../auth/gmail-sender.service.js';
import { UserEmailNotice } from './entities/user-email-notice.entity.js';

@Injectable()
export class UserNotices implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(UserNotices.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    @InjectRepository(UserEmailNotice) private readonly notices: Repository<UserEmailNotice>,
    private readonly gmail: GmailSender,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.flush(), 5000);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async enqueue(manager: EntityManager, email: string, event: string) {
    await manager.insert(UserEmailNotice, { email, event, nextAttempt: new Date() });
  }

  private async flush() {
    if (this.running || !this.gmail.isConfigured()) return;
    this.running = true;
    try {
      for (let index = 0; index < 10; index++) {
        const handled = await this.notices.manager.transaction(async manager => {
          const repository = manager.getRepository(UserEmailNotice);
          const notice = await repository.createQueryBuilder('notice')
            .where('notice.nextAttempt <= CURRENT_TIMESTAMP')
            .orderBy('notice.nextAttempt', 'ASC')
            .setLock('pessimistic_write').setOnLocked('skip_locked').getOne();
          if (!notice) return false;
          try {
            await this.gmail.sendAccountNotice(notice.email, notice.event);
          } catch {
            const attempts = notice.attempts + 1;
            const delay = Math.min(2 ** Math.min(attempts, 8) * 30, 3600);
            await repository.update(notice.id, { attempts, nextAttempt: new Date(Date.now() + delay * 1000) });
            this.logger.warn('El envío de una notificación se reintentará');
            return true;
          }
          await repository.delete(notice.id);
          return true;
        });
        if (!handled) break;
      }
    } catch {
      this.logger.warn('No se pudo procesar la cola de notificaciones');
    } finally {
      this.running = false;
    }
  }
}
