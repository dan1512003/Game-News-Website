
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

  /**
   * Chuẩn hóa URL BFF thành API path.
   *
   * /bff/api/news/public/15?page=1
   * => /news/public/15
   *
   * /news/public/15
   * => /news/public/15
   */
  private normalizeApiPath(request: Request): string {
    const pathname = (request.originalUrl || request.url)
      .split('?')[0]
      .replace(/\/+$/, '') || '/';

    const prefix = '/bff/api';

    if (pathname === prefix) {
      return '/';
    }

    if (pathname.startsWith(`${prefix}/`)) {
      return pathname.slice(prefix.length);
    }

    return pathname;
  }


/**
 * Kiểm tra API công khai.
 * Không sử dụng regex.
 */
private isPublicApi(
  method: string,
  apiPath: string,
): boolean {
  if (method.toUpperCase() !== 'GET') {
    return false;
  }

  const segments = apiPath
    .split('/')
    .filter(Boolean);

  // GET /news/public
  if (
    segments.length === 2 &&
    segments[0] === 'news' &&
    segments[1] === 'public'
  ) {
    return true;
  }

  // GET /news/search
  if (
    segments.length === 2 &&
    segments[0] === 'news' &&
    segments[1] === 'search'
  ) {
    return true;
  }

  // GET /news/trending
  if (
    segments.length === 2 &&
    segments[0] === 'news' &&
    segments[1] === 'trending'
  ) {
    return true;
  }

  // GET /news/public/:id
  if (
    segments.length === 3 &&
    segments[0] === 'news' &&
    segments[1] === 'public' &&
    /^\d+$/.test(segments[2])
  ) {
    return true;
  }

  // GET /news/public/:id/related
  if (
    segments.length === 4 &&
    segments[0] === 'news' &&
    segments[1] === 'public' &&
    /^\d+$/.test(segments[2]) &&
    segments[3] === 'related'
  ) {
    return true;
  }

  // GET /comments/news/:newsId
  if (
    segments.length === 3 &&
    segments[0] === 'comments' &&
    segments[1] === 'news' &&
    /^\d+$/.test(segments[2])
  ) {
    return true;
  }

  // GET /categories
  if (
    segments.length === 1 &&
    segments[0] === 'categories'
  ) {
    return true;
  }

  // GET /categories/options
  if (
    segments.length === 2 &&
    segments[0] === 'categories' &&
    segments[1] === 'options'
  ) {
    return true;
  }

  // GET /tags
  if (
    segments.length === 1 &&
    segments[0] === 'tags'
  ) {
    return true;
  }

  return false;
}


  async canActivate(
    context: ExecutionContext,
  ): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request>();

    const bffRequest = request as BffRequest;

    // 1. Chuẩn hóa đường dẫn
    const apiPath = this.normalizeApiPath(request);

    // 2. Kiểm tra public route
    const isPublic = this.isPublicApi(
      request.method,
      apiPath,
    );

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

    // 3. Lấy session cookie
    const cookieName = this.configService.get<string>(
      'BFF_COOKIE_NAME',
      'gz_bff_session',
    );

    const sessionId = request.cookies?.[cookieName];

    // 4. Public API không bắt buộc đăng nhập
    if (isPublic) {
      bffRequest.bffSession = null;
      bffRequest.bffSessionId = null;

      if (
        typeof sessionId !== 'string' ||
        !sessionId.trim()
      ) {
        return true;
      }

      // Nếu có cookie thì thử lấy session.
      // Session không hợp lệ không chặn public API.
      const session =
        await this.sessionService.findOptionalSession(
          sessionId,
        );

      bffRequest.bffSession = session;
      bffRequest.bffSessionId = session ? sessionId : null;

      return true;
    }

    // 5. Private API bắt buộc đăng nhập
    if (
      typeof sessionId !== 'string' ||
      !sessionId.trim()
    ) {
      throw new UnauthorizedException(
        'Bạn chưa đăng nhập',
      );
    }

    const session = await this.sessionService.findSession(
      sessionId,
    );

    bffRequest.bffSession = session;
    bffRequest.bffSessionId = sessionId;

    return true;
  }
}
