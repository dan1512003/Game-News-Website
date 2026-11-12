
import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { PassportStrategy } from '@nestjs/passport';

import { ExtractJwt, Strategy } from 'passport-jwt';

import { ConfigService } from '@nestjs/config';

import type { Request } from 'express';

interface RefreshTokenPayload {
  sub: string;
  email?: string;
  jti: string;
  type: string;
  iat?: number;
  exp?: number;
}

@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(
  Strategy,
  'jwt-refresh',
) {
  constructor(
    private readonly configService: ConfigService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (request: Request): string | null => {
          return request?.body?.refreshToken ?? null;
        },
      ]),

      ignoreExpiration: false,

      secretOrKey: configService.getOrThrow<string>(
        'JWT_REFRESH_SECRET',
      ),

      passReqToCallback: true,
    });
  }

  async validate(
    request: Request,
    payload: RefreshTokenPayload,
  ) {
    if (
      !payload ||
      payload.type !== 'refresh' ||
      !payload.sub ||
      !payload.jti
    ) {
      throw new UnauthorizedException(
        'Refresh token không hợp lệ',
      );
    }

    const refreshToken = request.body?.refreshToken;

    if (!refreshToken) {
      throw new UnauthorizedException(
        'Refresh token không tồn tại',
      );
    }

    return {
      id: payload.sub,
      userId: payload.sub,
      email: payload.email,
      jti: payload.jti,
      refreshToken,
    };
  }
}
