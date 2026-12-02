// import {
//   Body,
//   Controller,
//   Get,
//   HttpCode,
//   InternalServerErrorException,
//   Post,
//   Req,
//   Res,
//   UnauthorizedException,
//   UseGuards,
// } from '@nestjs/common';

// import type { Request, Response } from 'express';

// import { ConfigService } from '@nestjs/config';
// import { InjectRepository } from '@nestjs/typeorm';
// import { Repository } from 'typeorm';
// import { randomBytes } from 'node:crypto';

// import { BffSessionService } from '../services/bff-session.service.js';
// import { BffProxyService } from '../services/bff-proxy.service.js';

// import { BffSessionGuard } from '../guards/bff-session.guard.js';
// import { BffOriginGuard } from '../guards/bff-origin.guard.js';

// import type { BffRequest } from '../interfaces/bff-request.interface.js';

// import { BffPasswordResetEntity } from '../entities/bff-password-reset.entity.js';

// // =====================================================
// // AUTH API RESPONSE
// // =====================================================

// interface AuthApiResponse<T> {
//   statusCode: number;
//   message: string;
//   data: T;
//   timestamp: string;
//   path: string;
// }

// // =====================================================
// // AUTH TOKEN DATA
// // =====================================================

// interface AuthTokenData {
//   user: any;
//   accessToken: string;
//   refreshToken: string;
//   refreshExpiresAt: string;
//   message?: string;
// }

// // =====================================================
// // AUTH ME DATA
// // =====================================================

// interface AuthMeData {
//   user: any;
// }

// // =====================================================
// // PASSWORD RESET VERIFY DATA
// // =====================================================

// interface PasswordResetVerifyData {
//   message: string;
//   resetToken: string | null;
//   expireResetTokenAt: string | Date | null;
// }

// @Controller('bff/auth')
// export class BffAuthController {
//   private readonly cookieName: string;
//   private readonly resetCookieName: string;
//   private readonly isProduction: boolean;

//   constructor(
//     @InjectRepository(BffPasswordResetEntity)
//     private readonly resetSessionRepo: Repository<BffPasswordResetEntity>,

//     private readonly sessionService: BffSessionService,
//     private readonly proxyService: BffProxyService,
//     private readonly configService: ConfigService,
//   ) {
//     this.cookieName = this.configService.get<string>(
//       'BFF_COOKIE_NAME',
//       'gz_bff_session',
//     );

//     this.resetCookieName = this.configService.get<string>(
//       'BFF_RESET_COOKIE_NAME',
//       'gz_bff_reset',
//     );

//     this.isProduction =
//       this.configService.get<string>('NODE_ENV') === 'production';
//   }

//   // =====================================================
//   // REGISTER
//   // POST /bff/auth/register
//   // =====================================================

//   @Post('register')
//   @UseGuards(BffOriginGuard)
//   @HttpCode(200)
//   async register(@Body() dto: any) {
//     return this.proxyService.request<AuthApiResponse<unknown>>(
//       '/auth/register',
//       'POST',
//       dto,
//     );
//   }

//   // =====================================================
//   // LOGIN
//   // POST /bff/auth/login
//   // =====================================================

//   @Post('login')
//   @UseGuards(BffOriginGuard)
//   @HttpCode(200)
//   async login(
//     @Req() req: Request,
//     @Res({ passthrough: true }) res: Response,
//     @Body() dto: any,
//   ) {
//     const response =
//       await this.proxyService.request<AuthApiResponse<AuthTokenData>>(
//         '/auth/login',
//         'POST',
//         dto,
//       );

//     const result = response.data;

//     if (
//       !result?.user?.userId ||
//       !result.accessToken ||
//       !result.refreshToken ||
//       !result.refreshExpiresAt
//     ) {
//       throw new UnauthorizedException(
//         'Auth API không trả về thông tin đăng nhập hợp lệ',
//       );
//     }

//     const refreshExpiresAt = new Date(result.refreshExpiresAt);

//     if (
//       Number.isNaN(refreshExpiresAt.getTime()) ||
//       refreshExpiresAt.getTime() <= Date.now()
//     ) {
//       throw new UnauthorizedException(
//         'Refresh token đã hết hạn hoặc không hợp lệ',
//       );
//     }

//     const userAgent = req.headers['user-agent'];

//     const { sessionId } = await this.sessionService.createSession(
//       String(result.user.userId),
//       result.accessToken,
//       result.refreshToken,
//       new Date(Date.now() + 15 * 60 * 1000),
//       refreshExpiresAt,
//       Array.isArray(userAgent)
//         ? userAgent.join(', ')
//         : userAgent ?? null,
//       req.ip ?? null,
//     );

//     res.cookie(
//       this.cookieName,
//       sessionId,
//       this.getCookieOptions(refreshExpiresAt),
//     );

//     // Không trả access token và refresh token về Angular.
//     return {
//       message: response.message,
//       user: result.user,
//     };
//   }

//   // =====================================================
//   // REFRESH
//   // POST /bff/auth/refresh
//   // =====================================================

//   @Post('refresh')
//   @UseGuards(BffOriginGuard, BffSessionGuard)
//   @HttpCode(200)
//   async refresh(
//     @Req() req: BffRequest,
//     @Res({ passthrough: true }) res: Response,
//   ) {
//     const { session, sessionId } = this.requireSession(req);

//     const tokens = this.sessionService.getTokens(session);

//     const response =
//       await this.proxyService.request<AuthApiResponse<AuthTokenData>>(
//         '/auth/refresh',
//         'POST',
//         {
//           refreshToken: tokens.refreshToken,
//         },
//       );

//     const result = response.data;

//     if (
//       !result?.user?.userId ||
//       !result.accessToken ||
//       !result.refreshToken ||
//       !result.refreshExpiresAt
//     ) {
//       throw new UnauthorizedException(
//         'Auth API không trả về token refresh hợp lệ',
//       );
//     }

//     const refreshExpiresAt = new Date(result.refreshExpiresAt);

//     if (
//       Number.isNaN(refreshExpiresAt.getTime()) ||
//       refreshExpiresAt.getTime() <= Date.now()
//     ) {
//       throw new UnauthorizedException(
//         'Refresh token mới không hợp lệ',
//       );
//     }

//     await this.sessionService.updateTokens(
//       session,
//       result.accessToken,
//       result.refreshToken,
//       new Date(Date.now() + 15 * 60 * 1000),
//       refreshExpiresAt,
//     );

//     res.cookie(
//       this.cookieName,
//       sessionId,
//       this.getCookieOptions(refreshExpiresAt),
//     );

//     return {
//       message: result.message ?? response.message,
//       user: result.user,
//     };
//   }

//   // =====================================================
//   // LOGOUT
//   // POST /bff/auth/logout
//   // =====================================================

//   @Post('logout')
//   @UseGuards(BffOriginGuard, BffSessionGuard)
//   @HttpCode(200)
//   async logout(
//     @Req() req: BffRequest,
//     @Res({ passthrough: true }) res: Response,
//   ) {
//     const { session } = this.requireSession(req);

//     const tokens = this.sessionService.getTokens(session);

//     try {
//       await this.proxyService.request(
//         '/auth/logout',
//         'POST',
//         {
//           refreshToken: tokens.refreshToken,
//         },
//         tokens.accessToken,
//       );
//     } finally {
//       // Dù Auth API logout lỗi, BFF vẫn thu hồi session hiện tại.
//       await this.sessionService.revokeSession(session);

//       res.clearCookie(
//         this.cookieName,
//         this.getClearCookieOptions(),
//       );
//     }

//     return {
//       message: 'Logged out successfully',
//     };
//   }

//   // =====================================================
//   // SESSION
//   // GET /bff/auth/session
//   // =====================================================

//   @Get('session')
//   @UseGuards(BffSessionGuard)
//   @HttpCode(200)
//   async getSession(
//     @Req() req: BffRequest,
//     @Res({ passthrough: true }) res: Response,
//   ) {
//     const { session, sessionId } = this.requireSession(req);

//     let currentSession = session;
//     let tokens = this.sessionService.getTokens(currentSession);

//     // -------------------------------------------------
//     // REFRESH ACCESS TOKEN IF EXPIRED OR ABOUT TO EXPIRE
//     // -------------------------------------------------

//     if (
//       currentSession.accessExpiresAt.getTime() <=
//       Date.now() + 30_000
//     ) {
//       const refreshResponse =
//         await this.proxyService.request<
//           AuthApiResponse<AuthTokenData>
//         >(
//           '/auth/refresh',
//           'POST',
//           {
//             refreshToken: tokens.refreshToken,
//           },
//         );

//       const refreshed = refreshResponse.data;

//       if (
//         !refreshed?.accessToken ||
//         !refreshed.refreshToken ||
//         !refreshed.refreshExpiresAt
//       ) {
//         throw new UnauthorizedException(
//           'Không thể làm mới phiên đăng nhập',
//         );
//       }

//       const refreshExpiresAt = new Date(
//         refreshed.refreshExpiresAt,
//       );

//       if (
//         Number.isNaN(refreshExpiresAt.getTime()) ||
//         refreshExpiresAt.getTime() <= Date.now()
//       ) {
//         throw new UnauthorizedException(
//           'Refresh token mới không hợp lệ',
//         );
//       }

//       currentSession = await this.sessionService.updateTokens(
//         currentSession,
//         refreshed.accessToken,
//         refreshed.refreshToken,
//         new Date(Date.now() + 15 * 60 * 1000),
//         refreshExpiresAt,
//       );

//       tokens = this.sessionService.getTokens(currentSession);

//       res.cookie(
//         this.cookieName,
//         sessionId,
//         this.getCookieOptions(refreshExpiresAt),
//       );
//     }

//     // -------------------------------------------------
//     // GET CURRENT USER FROM AUTH API
//     // -------------------------------------------------

//     const meResponse =
//       await this.proxyService.request<AuthApiResponse<AuthMeData>>(
//         '/auth/me',
//         'GET',
//         undefined,
//         tokens.accessToken,
//       );

//     const user = meResponse.data?.user;

//     if (!user) {
//       throw new UnauthorizedException(
//         'Không thể khôi phục thông tin người dùng',
//       );
//     }

//     return {
//       isAuthenticated: true,
//       user,
//     };
//   }

//   // =====================================================
//   // REQUEST PASSWORD RESET
//   // POST /bff/auth/password-reset/request
//   // =====================================================

//   @Post('password-reset/request')
//   @UseGuards(BffOriginGuard)
//   @HttpCode(200)
//   async requestPasswordReset(@Body() dto: any) {
//     return this.proxyService.request<AuthApiResponse<unknown>>(
//       '/auth/password-reset/request',
//       'POST',
//       dto,
//     );
//   }

//   // =====================================================
//   // VERIFY PASSWORD RESET OTP
//   // POST /bff/auth/password-reset/verify
//   // =====================================================

//   @Post('password-reset/verify')
//   @UseGuards(BffOriginGuard)
//   @HttpCode(200)
//   async verifyPasswordResetOtp(
//     @Req() req: Request,
//     @Res({ passthrough: true }) res: Response,
//     @Body() dto: any,
//   ) {
//     const resetSessionId = req.cookies?.[this.resetCookieName];

//     let currentResetSession: BffPasswordResetEntity | null = null;

//     // -------------------------------------------------
//     // FIND EXISTING RESET SESSION
//     // -------------------------------------------------

//     if (
//       typeof resetSessionId === 'string' &&
//       resetSessionId.trim()
//     ) {
//       currentResetSession =
//         await this.resetSessionRepo.findOne({
//           where: {
//             resetSessionHash:
//               this.sessionService.hashSessionId(resetSessionId),
//           },
//         });

//       if (
//         currentResetSession &&
//         currentResetSession.expiresAt.getTime() <= Date.now()
//       ) {
//         await this.resetSessionRepo.delete({
//           id: currentResetSession.id,
//         });

//         currentResetSession = null;
//       }
//     }

//     // -------------------------------------------------
//     // DECRYPT CURRENT RESET TOKEN
//     // -------------------------------------------------

//     const currentResetToken = currentResetSession
//       ? this.sessionService.decrypt(
//           currentResetSession.resetTokenEncrypted,
//         )
//       : undefined;

//     // -------------------------------------------------
//     // CALL AUTH API
//     // -------------------------------------------------

//     const response =
//       await this.proxyService.request<
//         AuthApiResponse<PasswordResetVerifyData>
//       >(
//         '/auth/password-reset/verify',
//         'POST',
//         dto,
//         undefined,
//         currentResetToken
//           ? {
//               'x-reset-token': currentResetToken,
//             }
//           : undefined,
//       );

//     const result = response.data;

//     const resetToken =
//       result.resetToken ?? currentResetToken;

//     const expiresAtValue =
//       result.expireResetTokenAt ??
//       currentResetSession?.expiresAt;

//     if (!resetToken || !expiresAtValue) {
//       throw new UnauthorizedException(
//         'Không nhận được reset token hợp lệ',
//       );
//     }

//     const expiresAt = new Date(expiresAtValue);

//     if (
//       Number.isNaN(expiresAt.getTime()) ||
//       expiresAt.getTime() <= Date.now()
//     ) {
//       throw new UnauthorizedException(
//         'Reset token đã hết hạn hoặc không hợp lệ',
//       );
//     }

//     // -------------------------------------------------
//     // CREATE OR REUSE RESET SESSION ID
//     // -------------------------------------------------

//     const resetSessionIdToSave =
//       typeof resetSessionId === 'string' &&
//       resetSessionId.trim()
//         ? resetSessionId
//         : randomBytes(32).toString('hex');

//     const resetSessionHash =
//       this.sessionService.hashSessionId(
//         resetSessionIdToSave,
//       );

//     // -------------------------------------------------
//     // SAVE ENCRYPTED RESET TOKEN
//     // -------------------------------------------------

//     await this.resetSessionRepo.save(
//       this.resetSessionRepo.create({
//         ...(currentResetSession
//           ? {
//               id: currentResetSession.id,
//             }
//           : {}),
//         resetSessionHash,
//         email: dto.email,
//         authSessionId: dto.sessionId,
//         resetTokenEncrypted:
//           this.sessionService.encrypt(resetToken),
//         expiresAt,
//       }),
//     );

//     // -------------------------------------------------
//     // SET HTTP ONLY COOKIE
//     // -------------------------------------------------

//     res.cookie(
//       this.resetCookieName,
//       resetSessionIdToSave,
//       this.getCookieOptions(expiresAt),
//     );

//     // Không trả reset token về Angular.
//     return {
//       message: result.message ?? response.message,
//     };
//   }

//   // =====================================================
//   // RESET PASSWORD
//   // POST /bff/auth/password-reset/reset
//   // =====================================================

//   @Post('password-reset/reset')
//   @UseGuards(BffOriginGuard)
//   @HttpCode(200)
//   async resetPassword(
//     @Req() req: Request,
//     @Res({ passthrough: true }) res: Response,
//     @Body() dto: any,
//   ) {
//     const resetSessionId = req.cookies?.[this.resetCookieName];

//     if (
//       typeof resetSessionId !== 'string' ||
//       !resetSessionId.trim()
//     ) {
//       throw new UnauthorizedException(
//         'Reset session không tồn tại hoặc đã hết hạn',
//       );
//     }

//     // -------------------------------------------------
//     // FIND RESET SESSION
//     // -------------------------------------------------

//     const resetSession =
//       await this.resetSessionRepo.findOne({
//         where: {
//           resetSessionHash:
//             this.sessionService.hashSessionId(resetSessionId),
//         },
//       });

//     if (
//       !resetSession ||
//       resetSession.expiresAt.getTime() <= Date.now()
//     ) {
//       if (resetSession) {
//         await this.resetSessionRepo.delete({
//           id: resetSession.id,
//         });
//       }

//       res.clearCookie(
//         this.resetCookieName,
//         this.getClearCookieOptions(),
//       );

//       throw new UnauthorizedException(
//         'Reset session không hợp lệ hoặc đã hết hạn',
//       );
//     }

//     // -------------------------------------------------
//     // DECRYPT RESET TOKEN
//     // -------------------------------------------------

//     const resetToken = this.sessionService.decrypt(
//       resetSession.resetTokenEncrypted,
//     );

//     // -------------------------------------------------
//     // CALL AUTH API
//     // -------------------------------------------------

//     const response =
//       await this.proxyService.request<AuthApiResponse<unknown>>(
//         '/auth/password-reset/reset',
//         'POST',
//         dto,
//         undefined,
//         {
//           'x-reset-token': resetToken,
//         },
//       );

//     // -------------------------------------------------
//     // DELETE RESET SESSION AFTER SUCCESS
//     // -------------------------------------------------

//     await this.resetSessionRepo.delete({
//       id: resetSession.id,
//     });

//     res.clearCookie(
//       this.resetCookieName,
//       this.getClearCookieOptions(),
//     );

//     return response;
//   }

  
//   // =====================================================
//   // SESSION VALIDATION
//   // =====================================================

//   private requireSession(req: BffRequest) {
//     const session = req.bffSession;
//     const sessionId = req.bffSessionId;

//     if (!session || !sessionId) {
//       throw new UnauthorizedException(
//         'Bạn chưa đăng nhập hoặc phiên đăng nhập đã hết hạn',
//       );
//     }

//     return {
//       session,
//       sessionId,
//     };
//   }

//   // =====================================================
//   // COOKIE OPTIONS
//   // =====================================================

//   private getCookieOptions(expires: Date) {
//     return {
//       httpOnly: true,
//       secure: this.isProduction,
//       sameSite: 'strict' as const,
//       path: '/',
//       expires,
//     };
//   }

//   private getClearCookieOptions() {
//     return {
//       httpOnly: true,
//       secure: this.isProduction,
//       sameSite: 'strict' as const,
//       path: '/',
//     };
//   }

// }