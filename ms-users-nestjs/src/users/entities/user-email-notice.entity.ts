import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('user_email_notices')
export class UserEmailNotice {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 150 })
  email!: string;

  @Column({ type: 'varchar', length: 120 })
  event!: string;

  @Index()
  @Column({ type: 'timestamptz' })
  nextAttempt!: Date;

  @Column({ type: 'integer', default: 0 })
  attempts!: number;
}
