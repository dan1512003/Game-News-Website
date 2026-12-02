import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import { InjectRepository } from '@nestjs/typeorm';

import {
  IsNull,
  Repository,
} from 'typeorm';

import * as crypto from 'node:crypto';

import { BffSessionEntity } from '../entities/bff-session.entity.js';

@Injectable()
export class BffSessionService {
  private readonly encryptionKey: Buffer;

  constructor(
    @InjectRepository(BffSessionEntity)
    private readonly sessionRepo: Repository<BffSessionEntity>,

    private readonly configService: ConfigService,
  ) {
    const key = this.configService.getOrThrow<string>(
      'BFF_ENCRYPTION_KEY',
    );

    if (!/^[0-9a-fA-F]{64}$/.test(key)) {
      throw new Error(
        'BFF_ENCRYPTION_KEY phải là chuỗi hex gồm 64 ký tự',
      );
    }

    this.encryptionKey = Buffer.from(key, 'hex');
  }

  
  // =====================================================
  // CREATE SESSION
  // =====================================================

  async createSession(
    userId: string,
    accessToken: string,
    refreshToken: string,
    accessExpiresAt: Date,
    expiresAt: Date,
    userAgent: string | null,
    ipAddress: string | null,
  ): Promise<{
    sessionId: string;
    session: BffSessionEntity;
  }> {
    const sessionId = crypto
      .randomBytes(32)
      .toString('hex');

    const session = this.sessionRepo.create({
      sessionHash: this.hashSessionId(sessionId),
      userId,
      accessTokenEncrypted: this.encrypt(accessToken),
      refreshTokenEncrypted: this.encrypt(refreshToken),
      accessExpiresAt,
      expiresAt,
      revokedAt: null,
      userAgent,
      ipAddress,
    });

    await this.sessionRepo.save(session);

    return {
      sessionId,
      session,
    };
  }

  // =====================================================
  // FIND OPTIONAL SESSION
  // DÀNH CHO PUBLIC API
  // =====================================================

  async findOptionalSession(
    sessionId?: string | null,
  ): Promise<BffSessionEntity | null> {
    if (
      typeof sessionId !== 'string' ||
      !sessionId.trim()
    ) {
      return null;
    }

    const sessionHash = this.hashSessionId(sessionId);

    const session = await this.sessionRepo.findOne({
      where: {
        sessionHash,
        revokedAt: IsNull(),
      },
    });

    if (!session) {
      return null;
    }

    if (session.expiresAt.getTime() <= Date.now()) {
      await this.revokeSession(session);

      return null;
    }

    return session;
  }

  // =====================================================
  // FIND REQUIRED SESSION
  // DÀNH CHO PRIVATE API
  // =====================================================

  async findSession(
    sessionId: string,
  ): Promise<BffSessionEntity> {
    if (
      typeof sessionId !== 'string' ||
      !sessionId.trim()
    ) {
      throw new UnauthorizedException(
        'BFF session không tồn tại',
      );
    }

    const session = await this.findOptionalSession(
      sessionId,
    );

    if (!session) {
      throw new UnauthorizedException(
        'BFF session không hợp lệ hoặc đã hết hạn',
      );
    }

    return session;
  }

  // =====================================================
  // GET DECRYPTED TOKENS
  // =====================================================

  getTokens(session: BffSessionEntity): {
    accessToken: string;
    refreshToken: string;
  } {
    return {
      accessToken: this.decrypt(
        session.accessTokenEncrypted,
      ),

      refreshToken: this.decrypt(
        session.refreshTokenEncrypted,
      ),
    };
  }

  // =====================================================
  // UPDATE TOKENS AFTER REFRESH
  // =====================================================

  async updateTokens(
    session: BffSessionEntity,
    accessToken: string,
    refreshToken: string,
    accessExpiresAt: Date,
    expiresAt: Date,
  ): Promise<BffSessionEntity> {
    session.accessTokenEncrypted =
      this.encrypt(accessToken);

    session.refreshTokenEncrypted =
      this.encrypt(refreshToken);

    session.accessExpiresAt = accessExpiresAt;

    session.expiresAt = expiresAt;

    return this.sessionRepo.save(session);
  }

  // =====================================================
  // REVOKE SESSION
  // =====================================================

  async revokeSession(
    session: BffSessionEntity,
  ): Promise<void> {
    if (session.revokedAt) {
      return;
    }

    session.revokedAt = new Date();

    await this.sessionRepo.save(session);
  }
  // =====================================================
  // HASH SESSION ID
  // =====================================================

  hashSessionId(sessionId: string): string {
    return crypto
      .createHash('sha256')
      .update(sessionId)
      .digest('hex');
  }

  // =====================================================
  // ENCRYPT TOKEN
  // AES-256-GCM
  // =====================================================

  encrypt(value: string): string {
    const iv = crypto.randomBytes(12);

    const cipher = crypto.createCipheriv(
      'aes-256-gcm',
      this.encryptionKey,
      iv,
    );

    const encrypted = Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
    ]);

    const authTag = cipher.getAuthTag();

    return [
      iv.toString('hex'),
      authTag.toString('hex'),
      encrypted.toString('hex'),
    ].join(':');
  }

  // =====================================================
  // DECRYPT TOKEN
  // =====================================================

  decrypt(value: string): string {
    const parts = value.split(':');

    if (parts.length !== 3) {
      throw new UnauthorizedException(
        'Session token không hợp lệ',
      );
    }

    const [ivHex, authTagHex, encryptedHex] = parts;

    if (
      !/^[0-9a-fA-F]{24}$/.test(ivHex) ||
      !/^[0-9a-fA-F]{32}$/.test(authTagHex) ||
      !/^(?:[0-9a-fA-F]{2})+$/.test(encryptedHex)
    ) {
      throw new UnauthorizedException(
        'Session token không hợp lệ',
      );
    }

    try {
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        this.encryptionKey,
        Buffer.from(ivHex, 'hex'),
      );

      decipher.setAuthTag(
        Buffer.from(authTagHex, 'hex'),
      );

      const decrypted = Buffer.concat([
        decipher.update(
          Buffer.from(encryptedHex, 'hex'),
        ),
        decipher.final(),
      ]);

      return decrypted.toString('utf8');
    } catch {
      throw new UnauthorizedException(
        'Không thể giải mã session token',
      );
    }
  }

}