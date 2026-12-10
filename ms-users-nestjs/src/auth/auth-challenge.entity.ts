import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('auth_challenges')
export class AuthChallenge {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 20 })
  kind!: 'google-state' | 'google-login' | 'email-code';

  @Column({ type: 'jsonb' })
  payload!: Record<string, string | number>;

  @Index()
  @Column({ type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ type: 'integer', default: 5 })
  attempts!: number;
}
