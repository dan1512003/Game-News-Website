import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('bff_password_reset_sessions')
export class BffPasswordResetEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    name: 'reset_session_hash',
    type: 'varchar',
    length: 64,
    unique: true,
  })
  resetSessionHash: string;

  @Column({
    type: 'varchar',
    length: 255,
  })
  email: string;

  @Column({
    name: 'auth_session_id',
    type: 'varchar',
    length: 255,
  })
  authSessionId: string;

  @Column({
    name: 'reset_token_encrypted',
    type: 'text',
  })
  resetTokenEncrypted: string;

  @Column({
    name: 'expires_at',
    type: 'timestamptz',
  })
  expiresAt: Date;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamptz',
  })
  createdAt: Date;
}