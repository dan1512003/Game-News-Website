import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

import { BffSessionService } from '../services/bff-session.service.js';
import type { BffRequest } from '../interfaces/bff-request.interface.js';

@Injectable()
export class BffSessionGuard implements CanActivate {
  private readonly logger = new Logger(BffSessionGuard.name);

  constructor(
    private readonly sessionService: BffSessionService,
    private readonly configService: ConfigService,
  ) {}

  private normalizeApiPath(request: Request): string {
    const pathname = (request.originalUrl || request.url)
      .split('?')[0]
      .replace(/\/+$/, '') || '/';

    const prefix = '/bff/api';

    if (pathname === prefix) return '/';
    if (pathname.startsWith(`${prefix}/`)) {
      return pathname.slice(prefix.length);
    }

    return pathname;
  }

  /** Chỉ các GET endpoint được đánh dấu @Public() ở Backend mới là public. */
  private isPublicApi(method: string, apiPath: string): boolean {
    if (method.toUpperCase() !== 'GET') return false;

    const segments = apiPath.split('/').filter(Boolean);

    if (
      segments.length === 2 &&
      segments[0] === 'news' &&
      ['public', 'search', 'trending'].includes(segments[1])
    ) return true;

    if (
      segments.length === 3 &&
      segments[0] === 'news' &&
      segments[1] === 'public' &&
      /^\d+$/.test(segments[2])
    ) return true;

    if (
      segments.length === 4 &&
      segments[0] === 'news' &&
      segments[1] === 'public' &&
      /^\d+$/.test(segments[2]) &&
      segments[3] === 'related'
    ) return true;

    if (
      segments.length === 3 &&
      segments[0] === 'comments' &&
      segments[1] === 'news' &&
      /^\d+$/.test(segments[2])
    ) return true;

    return false;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const bffRequest = request as BffRequest;
    const apiPath = this.normalizeApiPath(request);
    const isPublic = this.isPublicApi(request.method, apiPath);

    bffRequest.bffIsPublic = isPublic;

    this.logger.debug(
      `SESSION GUARD: ${JSON.stringify({
        method: request.method,
        originalUrl: request.originalUrl,
        requestPath: request.path,
        apiPath,
        isPublic,
      })}`,
    );

    const cookieName = this.configService.get<string>(
      'BFF_COOKIE_NAME',
      'gz_bff_session',
    );
    const sessionId = request.cookies?.[cookieName];

    if (isPublic) {
      bffRequest.bffSession = null;
      bffRequest.bffSessionId = null;

      if (typeof sessionId !== 'string' || !sessionId.trim()) {
        return true;
      }

      const session = await this.sessionService.findOptionalSession(sessionId);
      bffRequest.bffSession = session;
      bffRequest.bffSessionId = session ? sessionId : null;
      return true;
    }

    if (typeof sessionId !== 'string' || !sessionId.trim()) {
      throw new UnauthorizedException('Bạn chưa đăng nhập');
    }

    const session = await this.sessionService.findSession(sessionId);
    bffRequest.bffSession = session;
    bffRequest.bffSessionId = sessionId;
    return true;
  }
}
