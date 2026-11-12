import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('bff_sessions')
@Index('IDX_BFF_SESSION_HASH', ['sessionHash'], {
  unique: true,
})
@Index('IDX_BFF_SESSION_USER', ['userId'])
export class BffSessionEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    name: 'session_hash',
    type: 'varchar',
    length: 64,
    unique: true,
  })
  sessionHash: string;

  @Column({
    name: 'user_id',
    type: 'bigint',
  })
  userId: string;

  @Column({
    name: 'access_token_encrypted',
    type: 'text',
  })
  accessTokenEncrypted: string;

  @Column({
    name: 'refresh_token_encrypted',
    type: 'text',
  })
  refreshTokenEncrypted: string;

  @Column({
    name: 'access_expires_at',
    type: 'timestamptz',
  })
  accessExpiresAt: Date;

  @Column({
    name: 'expires_at',
    type: 'timestamptz',
  })
  expiresAt: Date;

  @Column({
    name: 'revoked_at',
    type: 'timestamptz',
    nullable: true,
  })
  revokedAt: Date | null;

  @Column({
    name: 'user_agent',
    type: 'text',
    nullable: true,
  })
  userAgent: string | null;

  @Column({
    name: 'ip_address',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  ipAddress: string | null;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamptz',
  })
  createdAt: Date;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamptz',
  })
  updatedAt: Date;
}