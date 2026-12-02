import {
  Body,
  Delete,
  Get,
  Headers,
  Controller,
  HttpCode,
  HttpException,
  InternalServerErrorException,
  Patch,
  Param,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';

import type { Request, Response } from 'express';

import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'node:crypto';

import { BffSessionGuard } from '../guards/bff-session.guard.js';
import { BffOriginGuard } from '../guards/bff-origin.guard.js';

import { BffSessionService } from '../services/bff-session.service.js';
import { BffProxyService } from '../services/bff-proxy.service.js';

import type { BffRequest } from '../interfaces/bff-request.interface.js';

import { BffPasswordResetEntity } from '../entities/bff-password-reset.entity.js';

// =====================================================
// API RESPONSE
// =====================================================

interface ApiEnvelope<T> {
  statusCode: number;
  message: string;
  data: T;
  timestamp: string;
  path: string;
}

// =====================================================
// AUTH TOKEN RESPONSE
// =====================================================

interface AuthTokenData {
  user: any;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: string;
  message?: string;
}

interface RefreshTokenResponse {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: string;
}

interface AuthMeData {
  user: any;
}

interface PasswordResetVerifyData {
  message: string;
  resetToken: string | null;
  expireResetTokenAt: string | Date | null;
}

interface ChangePasswordResponse {
  user: any;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: string;
  message?: string;
}

@Controller('bff')
export class BffController {
  private readonly cookieName: string;
  private readonly resetCookieName: string;
  private readonly isProduction: boolean;

  constructor(
    @InjectRepository(BffPasswordResetEntity)
    private readonly resetSessionRepo: Repository<BffPasswordResetEntity>,

    private readonly sessionService: BffSessionService,
    private readonly proxyService: BffProxyService,
    private readonly configService: ConfigService,
  ) {
    this.cookieName = this.configService.get<string>(
      'BFF_COOKIE_NAME',
      'gz_bff_session',
    );

    this.resetCookieName = this.configService.get<string>(
      'BFF_RESET_COOKIE_NAME',
      'gz_bff_reset',
    );

    this.isProduction =
      this.configService.get<string>('NODE_ENV') === 'production';
  }

 
  // =====================================================
  // AUTH: VERIFY EMAIL
  // GET /bff/auth/verify-email?userId=...&token=...
  // =====================================================

  @Get('auth/verify-email')
  @UseGuards(BffOriginGuard)
  async verifyEmail(@Req() req: Request) {
    const search = new URL(
      req.originalUrl,
      'http://localhost',
    ).search;

    return this.proxyService.request(
      `/auth/verify-email${search}`,
      'GET',
    );
  }

  // =====================================================
  // AUTH: REGISTER
  // POST /bff/auth/register
  // =====================================================

  @Post('auth/register')
  @UseGuards(BffOriginGuard)
  @HttpCode(200)
  async register(@Body() dto: any) {
    return this.proxyService.request<ApiEnvelope<unknown>>(
      '/auth/register',
      'POST',
      dto,
    );
  }

  // =====================================================
  // AUTH: LOGIN
  // POST /bff/auth/login
  // =====================================================

  @Post('auth/login')
  @UseGuards(BffOriginGuard)
  @HttpCode(200)
  async login(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: any,
  ) {
    const response =
      await this.proxyService.request<ApiEnvelope<AuthTokenData>>(
        '/auth/login',
        'POST',
        dto,
      );

    const result = response.data;

    if (
      !result?.user?.userId ||
      !result.accessToken ||
      !result.refreshToken ||
      !result.refreshExpiresAt
    ) {
      throw new UnauthorizedException(
        'Auth API không trả về thông tin đăng nhập hợp lệ',
      );
    }

    const refreshExpiresAt = new Date(result.refreshExpiresAt);

    if (
      Number.isNaN(refreshExpiresAt.getTime()) ||
      refreshExpiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException(
        'Refresh token đã hết hạn hoặc không hợp lệ',
      );
    }

    const userAgent = req.headers['user-agent'];

    const { sessionId } = await this.sessionService.createSession(
      String(result.user.userId),
      result.accessToken,
      result.refreshToken,
      new Date(Date.now() + 15 * 60 * 1000),
      refreshExpiresAt,
      Array.isArray(userAgent)
        ? userAgent.join(', ')
        : userAgent ?? null,
      req.ip ?? null,
    );

    res.cookie(
      this.cookieName,
      sessionId,
      this.getCookieOptions(refreshExpiresAt),
    );

    // Không trả access token và refresh token về Angular.
    return {
      message: response.message,
      user: result.user,
    };
  }

  // =====================================================
  // AUTH: REFRESH
  // POST /bff/auth/refresh
  // =====================================================

  @Post('auth/refresh')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  @HttpCode(200)
  async refresh(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { session, sessionId } = this.requireSession(req);
    const tokens = this.sessionService.getTokens(session);

    const response =
      await this.proxyService.request<ApiEnvelope<AuthTokenData>>(
        '/auth/refresh',
        'POST',
        { refreshToken: tokens.refreshToken },
      );

    const result = response.data;

    if (
      !result?.user?.userId ||
      !result.accessToken ||
      !result.refreshToken ||
      !result.refreshExpiresAt
    ) {
      throw new UnauthorizedException(
        'Auth API không trả về token refresh hợp lệ',
      );
    }

    const refreshExpiresAt = new Date(result.refreshExpiresAt);

    if (
      Number.isNaN(refreshExpiresAt.getTime()) ||
      refreshExpiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException(
        'Refresh token mới không hợp lệ',
      );
    }

    await this.sessionService.updateTokens(
      session,
      result.accessToken,
      result.refreshToken,
      new Date(Date.now() + 15 * 60 * 1000),
      refreshExpiresAt,
    );

    res.cookie(
      this.cookieName,
      sessionId,
      this.getCookieOptions(refreshExpiresAt),
    );

    return {
      message: result.message ?? response.message,
      user: result.user,
    };
  }

  // =====================================================
  // AUTH: LOGOUT
  // POST /bff/auth/logout
  // =====================================================

  @Post('auth/logout')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  @HttpCode(200)
  async logout(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { session } = this.requireSession(req);
    const tokens = this.sessionService.getTokens(session);

    try {
      await this.proxyService.request(
        '/auth/logout',
        'POST',
        { refreshToken: tokens.refreshToken },
        tokens.accessToken,
      );
    } finally {
      // Dù Auth API logout lỗi, BFF vẫn thu hồi session hiện tại.
      await this.sessionService.revokeSession(session);

      res.clearCookie(
        this.cookieName,
        this.getClearCookieOptions(),
      );
    }

    return { message: 'Logged out successfully' };
  }

  // =====================================================
  // AUTH: GET CURRENT SESSION
  // GET /bff/auth/session
  // =====================================================

  @Get('auth/session')
  @UseGuards(BffSessionGuard)
  @HttpCode(200)
  async getSession(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { session, sessionId } = this.requireSession(req);

    let currentSession = session;
    let tokens = this.sessionService.getTokens(currentSession);

    // Làm mới access token nếu đã hết hạn hoặc sắp hết hạn.
    if (
      currentSession.accessExpiresAt.getTime() <= Date.now() + 30_000
    ) {
      const refreshResponse =
        await this.proxyService.request<ApiEnvelope<AuthTokenData>>(
          '/auth/refresh',
          'POST',
          { refreshToken: tokens.refreshToken },
        );

      const refreshed = refreshResponse.data;

      if (
        !refreshed?.accessToken ||
        !refreshed.refreshToken ||
        !refreshed.refreshExpiresAt
      ) {
        throw new UnauthorizedException(
          'Không thể làm mới phiên đăng nhập',
        );
      }

      const refreshExpiresAt = new Date(refreshed.refreshExpiresAt);

      if (
        Number.isNaN(refreshExpiresAt.getTime()) ||
        refreshExpiresAt.getTime() <= Date.now()
      ) {
        throw new UnauthorizedException(
          'Refresh token mới không hợp lệ',
        );
      }

      currentSession = await this.sessionService.updateTokens(
        currentSession,
        refreshed.accessToken,
        refreshed.refreshToken,
        new Date(Date.now() + 15 * 60 * 1000),
        refreshExpiresAt,
      );

      tokens = this.sessionService.getTokens(currentSession);

      res.cookie(
        this.cookieName,
        sessionId,
        this.getCookieOptions(refreshExpiresAt),
      );
    }

    const meResponse =
      await this.proxyService.request<ApiEnvelope<AuthMeData>>(
        '/auth/me',
        'GET',
        undefined,
        tokens.accessToken,
      );

    const user = meResponse.data?.user;

    if (!user) {
      throw new UnauthorizedException(
        'Không thể khôi phục thông tin người dùng',
      );
    }

    return {
      isAuthenticated: true,
      user,
    };
  }

  // =====================================================
  // AUTH: REQUEST PASSWORD RESET
  // POST /bff/auth/password-reset/request
  // =====================================================

  @Post('auth/password-reset/request')
  @UseGuards(BffOriginGuard)
  @HttpCode(200)
  async requestPasswordReset(@Body() dto: any) {
    return this.proxyService.request<ApiEnvelope<unknown>>(
      '/auth/password-reset/request',
      'POST',
      dto,
    );
  }

  // =====================================================
  // AUTH: VERIFY PASSWORD RESET OTP
  // POST /bff/auth/password-reset/verify
  // =====================================================

  @Post('auth/password-reset/verify')
  @UseGuards(BffOriginGuard)
  @HttpCode(200)
  async verifyPasswordResetOtp(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: any,
  ) {
    const resetSessionId = req.cookies?.[this.resetCookieName];

    let currentResetSession: BffPasswordResetEntity | null = null;

    if (
      typeof resetSessionId === 'string' &&
      resetSessionId.trim()
    ) {
      currentResetSession = await this.resetSessionRepo.findOne({
        where: {
          resetSessionHash:
            this.sessionService.hashSessionId(resetSessionId),
        },
      });

      if (
        currentResetSession &&
        currentResetSession.expiresAt.getTime() <= Date.now()
      ) {
        await this.resetSessionRepo.delete({
          id: currentResetSession.id,
        });

        currentResetSession = null;
      }
    }

    const currentResetToken = currentResetSession
      ? this.sessionService.decrypt(
          currentResetSession.resetTokenEncrypted,
        )
      : undefined;

    const response =
      await this.proxyService.request<
        ApiEnvelope<PasswordResetVerifyData>
      >(
        '/auth/password-reset/verify',
        'POST',
        dto,
        undefined,
        currentResetToken
          ? { 'x-reset-token': currentResetToken }
          : undefined,
      );

    const result = response.data;
    const resetToken = result.resetToken ?? currentResetToken;
    const expiresAtValue =
      result.expireResetTokenAt ?? currentResetSession?.expiresAt;

    if (!resetToken || !expiresAtValue) {
      throw new UnauthorizedException(
        'Không nhận được reset token hợp lệ',
      );
    }

    const expiresAt = new Date(expiresAtValue);

    if (
      Number.isNaN(expiresAt.getTime()) ||
      expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException(
        'Reset token đã hết hạn hoặc không hợp lệ',
      );
    }

    const resetSessionIdToSave =
      typeof resetSessionId === 'string' && resetSessionId.trim()
        ? resetSessionId
        : randomBytes(32).toString('hex');

    const resetSessionHash = this.sessionService.hashSessionId(
      resetSessionIdToSave,
    );

    await this.resetSessionRepo.save(
      this.resetSessionRepo.create({
        ...(currentResetSession
          ? { id: currentResetSession.id }
          : {}),
        resetSessionHash,
        email: dto.email,
        authSessionId: dto.sessionId,
        resetTokenEncrypted: this.sessionService.encrypt(resetToken),
        expiresAt,
      }),
    );

    res.cookie(
      this.resetCookieName,
      resetSessionIdToSave,
      this.getCookieOptions(expiresAt),
    );

    // Không trả reset token về Angular.
    return {
      message: result.message ?? response.message,
    };
  }

  // =====================================================
  // AUTH: RESET PASSWORD
  // POST /bff/auth/password-reset/reset
  // =====================================================

  @Post('auth/password-reset/reset')
  @UseGuards(BffOriginGuard)
  @HttpCode(200)
  async resetPassword(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: any,
  ) {
    const resetSessionId = req.cookies?.[this.resetCookieName];

    if (
      typeof resetSessionId !== 'string' ||
      !resetSessionId.trim()
    ) {
      throw new UnauthorizedException(
        'Reset session không tồn tại hoặc đã hết hạn',
      );
    }

    const resetSession = await this.resetSessionRepo.findOne({
      where: {
        resetSessionHash:
          this.sessionService.hashSessionId(resetSessionId),
      },
    });

    if (
      !resetSession ||
      resetSession.expiresAt.getTime() <= Date.now()
    ) {
      if (resetSession) {
        await this.resetSessionRepo.delete({ id: resetSession.id });
      }

      res.clearCookie(
        this.resetCookieName,
        this.getClearCookieOptions(),
      );

      throw new UnauthorizedException(
        'Reset session không hợp lệ hoặc đã hết hạn',
      );
    }

    const resetToken = this.sessionService.decrypt(
      resetSession.resetTokenEncrypted,
    );

    const response =
      await this.proxyService.request<ApiEnvelope<unknown>>(
        '/auth/password-reset/reset',
        'POST',
        dto,
        undefined,
        { 'x-reset-token': resetToken },
      );

    await this.resetSessionRepo.delete({ id: resetSession.id });

    res.clearCookie(
      this.resetCookieName,
      this.getClearCookieOptions(),
    );

    return response;
  }

  // =====================================================
  // ACCOUNT: UPDATE USERNAME
  // PATCH /bff/account/username
  // =====================================================

  @Patch('account/username')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  @HttpCode(200)
  async updateUsername(
    @Req() req: BffRequest,
    @Body() dto: any,
  ) {
    const { session } = this.requireAccountSession(req);
    const tokens = this.sessionService.getTokens(session);

    return this.proxyService.request<ApiEnvelope<any>>(
      '/auth/username',
      'PATCH',
      dto,
      tokens.accessToken,
    );
  }

  // =====================================================
  // ACCOUNT: CHANGE PASSWORD
  // PATCH /bff/account/password
  // =====================================================

  @Patch('account/password')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  @HttpCode(200)
  async changePassword(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: any,
  ) {
    const { session, sessionId } = this.requireAccountSession(req);
    const tokens = this.sessionService.getTokens(session);

    const response =
      await this.proxyService.request<
        ApiEnvelope<ChangePasswordResponse>
      >(
        '/auth/password',
        'PATCH',
        dto,
        tokens.accessToken,
        { 'x-refresh-token': tokens.refreshToken },
      );

    const result = response.data;

    if (
      !result?.accessToken ||
      !result.refreshToken ||
      !result.refreshExpiresAt
    ) {
      throw new InternalServerErrorException(
        'Auth API không trả về token hợp lệ sau khi đổi mật khẩu',
      );
    }

    const refreshExpiresAt = new Date(result.refreshExpiresAt);

    if (
      Number.isNaN(refreshExpiresAt.getTime()) ||
      refreshExpiresAt.getTime() <= Date.now()
    ) {
      throw new InternalServerErrorException(
        'Refresh token expiration không hợp lệ',
      );
    }

    await this.sessionService.updateTokens(
      session,
      result.accessToken,
      result.refreshToken,
      new Date(Date.now() + 15 * 60 * 1000),
      refreshExpiresAt,
    );

    res.cookie(
      this.cookieName,
      sessionId,
      this.getCookieOptions(refreshExpiresAt),
    );

    return {
      statusCode: response.statusCode,
      message: result.message ?? response.message,
      data: { user: result.user },
      timestamp: response.timestamp,
      path: response.path,
    };
  }

  // =====================================================
  // COMMON API FORWARDING
  // Mỗi endpoint BFF khai báo rõ HTTP method và API path.
  // Không sử dụng wildcard route.
  // =====================================================

  private appendQuery(
    path: string,
    req: BffRequest,
  ): string {
    const search = new URL(
      req.originalUrl,
      'http://localhost',
    ).search;

    return `${path}${search}`;
  }

  private async readRawBody(
    req: BffRequest,
  ): Promise<Buffer> {
    const chunks: Buffer[] = [];

    for await (const chunk of req) {
      chunks.push(
        Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk),
      );
    }

    return Buffer.concat(chunks);
  }

  private async forwardApi<T = any>(
    req: BffRequest,
    res: Response,
    path: string,
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    body?: unknown,
    multipartContentType?: string,
  ): Promise<T> {
    const isPublic = req.bffIsPublic === true;
    const session = req.bffSession ?? null;
    const sessionId = req.bffSessionId ?? null;

    if (!isPublic && (!session || !sessionId)) {
      throw new UnauthorizedException(
        'Bạn chưa đăng nhập hoặc phiên đăng nhập đã hết hạn',
      );
    }

    const targetPath = this.appendQuery(path, req);
    const tokens = session
      ? this.sessionService.getTokens(session)
      : null;
    const headers = multipartContentType
      ? { 'Content-Type': multipartContentType }
      : undefined;

    try {
      return await this.proxyService.request<T>(
        targetPath,
        method,
        body,
        tokens ? tokens.accessToken : undefined,
        headers,
      );
    } catch (error: unknown) {
      if (
        !(error instanceof HttpException) ||
        error.getStatus() !== 401
      ) {
        throw error;
      }

      // Public API hoặc request không có session không được refresh.
      if (isPublic || !session || !sessionId || !tokens) {
        throw error;
      }

      const refreshResponse =
        await this.proxyService.request<
          ApiEnvelope<RefreshTokenResponse>
        >(
          '/auth/refresh',
          'POST',
          { refreshToken: tokens.refreshToken },
        );

      const refreshed = refreshResponse.data;

      if (
        !refreshed?.accessToken ||
        !refreshed.refreshToken ||
        !refreshed.refreshExpiresAt
      ) {
        throw new UnauthorizedException(
          'Không thể làm mới phiên đăng nhập',
        );
      }

      const refreshExpiresAt = new Date(
        refreshed.refreshExpiresAt,
      );

      if (
        Number.isNaN(refreshExpiresAt.getTime()) ||
        refreshExpiresAt.getTime() <= Date.now()
      ) {
        throw new UnauthorizedException(
          'Refresh token mới không hợp lệ',
        );
      }

      await this.sessionService.updateTokens(
        session,
        refreshed.accessToken,
        refreshed.refreshToken,
        new Date(Date.now() + 15 * 60 * 1000),
        refreshExpiresAt,
      );

      res.cookie(
        this.cookieName,
        sessionId,
        this.getCookieOptions(refreshExpiresAt),
      );

      // Thử lại đúng một lần bằng access token mới.
      return this.proxyService.request<T>(
        targetPath,
        method,
        body,
        refreshed.accessToken,
        headers,
      );
    }
  }

  // =====================================================
  // NEWS API
  // =====================================================

  @Get('api/news/public')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getPublicNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.forwardApi(req, res, '/news/public', 'GET');
  }

  @Get('api/news/search')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  searchPublicNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.forwardApi(req, res, '/news/search', 'GET');
  }

  @Get('api/news/trending')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getTrendingNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.forwardApi(req, res, '/news/trending', 'GET');
  }

  @Get('api/news/dashboard-stats')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getNewsDashboardStats(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.forwardApi(req, res, '/news/dashboard-stats', 'GET');
  }

  @Get('api/news')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.forwardApi(req, res, '/news', 'GET');
  }

  @Get('api/news/public/:id/related')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getRelatedNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
  ) {
    return this.forwardApi(
      req, res, `/news/public/${encodeURIComponent(id)}/related`, 'GET',
    );
  }

  @Get('api/news/public/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getPublicNewsDetail(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
  ) {
    return this.forwardApi(
      req, res, `/news/public/${encodeURIComponent(id)}`, 'GET',
    );
  }

  @Get('api/news/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getNewsDetail(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
  ) {
    return this.forwardApi(
      req, res, `/news/${encodeURIComponent(id)}`, 'GET',
    );
  }

  @Post('api/news')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  async createNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Headers('content-type') contentType?: string,
  ) {
    const rawBody = await this.readRawBody(req);
    return this.forwardApi(
      req, res, '/news', 'POST', rawBody, contentType,
    );
  }

  @Patch('api/news/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  async updateNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Headers('content-type') contentType?: string,
  ) {
    const rawBody = await this.readRawBody(req);
    return this.forwardApi(
      req, res, `/news/${encodeURIComponent(id)}`, 'PATCH', rawBody, contentType,
    );
  }

  @Delete('api/news/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  deleteNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
  ) {
    return this.forwardApi(
      req, res, `/news/${encodeURIComponent(id)}`, 'DELETE',
    );
  }

  @Post('api/news/:id/apply')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  applyNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
  ) {
    return this.forwardApi(req, res, `/news/${encodeURIComponent(id)}/apply`, 'POST');
  }

  @Post('api/news/:id/publish')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  publishNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
  ) {
    return this.forwardApi(req, res, `/news/${encodeURIComponent(id)}/publish`, 'POST');
  }

  @Post('api/news/:id/submit')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  submitNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
  ) {
    return this.forwardApi(req, res, `/news/${encodeURIComponent(id)}/submit`, 'POST');
  }

  @Post('api/news/:id/unsubmit')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  unsubmitNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
  ) {
    return this.forwardApi(req, res, `/news/${encodeURIComponent(id)}/unsubmit`, 'POST');
  }

  @Post('api/news/:id/return')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  returnNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    return this.forwardApi(req, res, `/news/${encodeURIComponent(id)}/return`, 'POST', body);
  }

  @Post('api/news/:id/require-edit')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  requireNewsEdit(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    return this.forwardApi(req, res, `/news/${encodeURIComponent(id)}/require-edit`, 'POST', body);
  }

  @Post('api/news/:id/unrequire')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  unrequireNewsEdit(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
  ) {
    return this.forwardApi(req, res, `/news/${encodeURIComponent(id)}/unrequire`, 'POST');
  }

  @Post('api/news/:id/schedule')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  scheduleNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    return this.forwardApi(req, res, `/news/${encodeURIComponent(id)}/schedule`, 'POST', body);
  }

  @Post('api/news/:id/unschedule')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  unscheduleNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
  ) {
    return this.forwardApi(req, res, `/news/${encodeURIComponent(id)}/unschedule`, 'POST');
  }

  @Post('api/news/:id/unpublish')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  unpublishNews(
    @Req() req: BffRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
  ) {
    return this.forwardApi(req, res, `/news/${encodeURIComponent(id)}/unpublish`, 'POST');
  }

  // =====================================================
  // CATEGORY API
  // =====================================================

  @Get('api/categories/dashboard-stats')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getCategoryDashboardStats(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response) {
    return this.forwardApi(req, res, '/categories/dashboard-stats', 'GET');
  }

  @Get('api/categories/options')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getCategoryOptions(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response) {
    return this.forwardApi(req, res, '/categories/options', 'GET');
  }

  @Get('api/categories')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getCategories(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response) {
    return this.forwardApi(req, res, '/categories', 'GET');
  }

  @Get('api/categories/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getCategory(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.forwardApi(req, res, `/categories/${encodeURIComponent(id)}`, 'GET');
  }

  @Post('api/categories')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  createCategory(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Body() body: any) {
    return this.forwardApi(req, res, '/categories', 'POST', body);
  }

  @Patch('api/categories/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  updateCategory(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string, @Body() body: any) {
    return this.forwardApi(req, res, `/categories/${encodeURIComponent(id)}`, 'PATCH', body);
  }

  @Delete('api/categories/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  deleteCategory(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.forwardApi(req, res, `/categories/${encodeURIComponent(id)}`, 'DELETE');
  }

  // =====================================================
  // TAG API
  // =====================================================

  @Get('api/tags/dashboard-stats')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getTagDashboardStats(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response) {
    return this.forwardApi(req, res, '/tags/dashboard-stats', 'GET');
  }

  @Get('api/tags/options')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getTagOptions(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response) {
    return this.forwardApi(req, res, '/tags/options', 'GET');
  }

  @Get('api/tags')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getTags(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response) {
    return this.forwardApi(req, res, '/tags', 'GET');
  }

  @Get('api/tags/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getTag(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.forwardApi(req, res, `/tags/${encodeURIComponent(id)}`, 'GET');
  }

  @Post('api/tags')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  createTag(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Body() body: any) {
    return this.forwardApi(req, res, '/tags', 'POST', body);
  }

  @Patch('api/tags/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  updateTag(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string, @Body() body: any) {
    return this.forwardApi(req, res, `/tags/${encodeURIComponent(id)}`, 'PATCH', body);
  }

  @Delete('api/tags/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  deleteTag(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.forwardApi(req, res, `/tags/${encodeURIComponent(id)}`, 'DELETE');
  }

  // =====================================================
  // USER API
  // =====================================================

  @Get('api/users/dashboard-stats')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getUserDashboardStats(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response) {
    return this.forwardApi(req, res, '/users/dashboard-stats', 'GET');
  }

  @Get('api/users')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getUsers(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response) {
    return this.forwardApi(req, res, '/users', 'GET');
  }

  @Get('api/users/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getUser(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.forwardApi(req, res, `/users/${encodeURIComponent(id)}`, 'GET');
  }

  @Patch('api/users/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  updateUser(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string, @Body() body: any) {
    return this.forwardApi(req, res, `/users/${encodeURIComponent(id)}`, 'PATCH', body);
  }

  @Delete('api/users/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  deleteUser(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.forwardApi(req, res, `/users/${encodeURIComponent(id)}`, 'DELETE');
  }

  // =====================================================
  // COMMENT API
  // =====================================================

  @Get('api/comments/dashboard-stats')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getCommentDashboardStats(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response) {
    return this.forwardApi(req, res, '/comments/dashboard-stats', 'GET');
  }

  @Get('api/comments/news/:newsId')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getCommentsByNews(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('newsId') newsId: string) {
    return this.forwardApi(req, res, `/comments/news/${encodeURIComponent(newsId)}`, 'GET');
  }

  @Get('api/comments')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getComments(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response) {
    return this.forwardApi(req, res, '/comments', 'GET');
  }

  @Get('api/comments/:id/parent')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getCommentParent(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.forwardApi(req, res, `/comments/${encodeURIComponent(id)}/parent`, 'GET');
  }

  @Get('api/comments/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getComment(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.forwardApi(req, res, `/comments/${encodeURIComponent(id)}`, 'GET');
  }

  @Patch('api/comments/:id/approve')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  approveComment(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.forwardApi(req, res, `/comments/${encodeURIComponent(id)}/approve`, 'PATCH', {});
  }

  @Patch('api/comments/:id/reject')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  rejectComment(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.forwardApi(req, res, `/comments/${encodeURIComponent(id)}/reject`, 'PATCH', {});
  }

  @Delete('api/comments/:id')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  deleteComment(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.forwardApi(req, res, `/comments/${encodeURIComponent(id)}`, 'DELETE');
  }

  @Post('api/comments/news/:newsId')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  createComment(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('newsId') newsId: string, @Body() body: any) {
    return this.forwardApi(req, res, `/comments/news/${encodeURIComponent(newsId)}`, 'POST', body);
  }

  @Post('api/comments/news/:newsId/:commentId/like')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  toggleCommentLike(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response, @Param('newsId') newsId: string, @Param('commentId') commentId: string) {
    return this.forwardApi(req, res, `/comments/news/${encodeURIComponent(newsId)}/${encodeURIComponent(commentId)}/like`, 'POST', {});
  }

  // =====================================================
  // NOTIFICATION API
  // =====================================================

  @Get('api/notifications/recent')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getRecentNotifications(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response) {
    return this.forwardApi(req, res, '/notifications/recent', 'GET');
  }

  @Get('api/notifications/daily-views')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  getDailyViews(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response) {
    return this.forwardApi(req, res, '/notifications/daily-views', 'GET');
  }

  @Post('api/notifications/websocket-token')
  @UseGuards(BffOriginGuard, BffSessionGuard)
  createWebSocketToken(@Req() req: BffRequest, @Res({ passthrough: true }) res: Response) {
    return this.forwardApi(req, res, '/notifications/websocket-token', 'POST', {});
  }

   // =====================================================
  // COMMON SESSION HELPERS
  // =====================================================

  private requireSession(req: BffRequest) {
    const session = req.bffSession;
    const sessionId = req.bffSessionId;

    if (!session || !sessionId) {
      throw new UnauthorizedException(
        'Bạn chưa đăng nhập hoặc phiên đăng nhập đã hết hạn',
      );
    }

    return { session, sessionId };
  }

  // Giữ nguyên cách xử lý lỗi của BffAccountController cũ.
  private requireAccountSession(req: BffRequest) {
    const session = req.bffSession;
    const sessionId = req.bffSessionId;

    if (!session || !sessionId) {
      throw new InternalServerErrorException(
        'Session guard không cung cấp session hợp lệ',
      );
    }

    return { session, sessionId };
  }

  // =====================================================
  // COMMON COOKIE HELPERS
  // =====================================================

  private getCookieOptions(expires: Date) {
    return {
      httpOnly: true,
      secure: this.isProduction,
      sameSite: 'strict' as const,
      path: '/',
      expires,
    };
  }

  private getClearCookieOptions() {
    return {
      httpOnly: true,
      secure: this.isProduction,
      sameSite: 'strict' as const,
      path: '/',
    };
  }
}
