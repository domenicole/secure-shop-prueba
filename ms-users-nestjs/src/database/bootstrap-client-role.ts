import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from '../app.module.js';
import { Role } from '../roles/entities/role.entity.js';

const app = await NestFactory.createApplicationContext(AppModule);
try {
  await app.get(DataSource).getRepository(Role).createQueryBuilder()
    .insert()
    .values({ rol: 'CLIENTE' })
    .orIgnore()
    .execute();
} finally {
  await app.close();
}
