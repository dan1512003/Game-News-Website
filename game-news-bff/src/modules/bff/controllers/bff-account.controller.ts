// import {
//   Body,
//   Controller,
//   HttpCode,
//   InternalServerErrorException,
//   Patch,
//   Req,
//   Res,
//   UseGuards,
// } from '@nestjs/common';

// import type { Response } from 'express';

// import { ConfigService } from '@nestjs/config';

// import { BffSessionGuard } from '../guards/bff-session.guard.js';
// import { BffOriginGuard } from '../guards/bff-origin.guard.js';

// import { BffSessionService } from '../services/bff-session.service.js';
// import { BffProxyService } from '../services/bff-proxy.service.js';

// import type { BffRequest } from '../interfaces/bff-request.interface.js';

// // =====================================================
// // API ENVELOPE
// // =====================================================

// interface ApiEnvelope<T> {
//   statusCode: number;
//   message: string;
//   data: T;
//   timestamp: string;
//   path: string;
// }

// // =====================================================
// // CHANGE PASSWORD RESPONSE
// // =====================================================

// interface ChangePasswordResponse {
//   user: any;
//   accessToken: string;
//   refreshToken: string;
//   refreshExpiresAt: string;
//   message?: string;
// }

// @Controller('bff/account')
// @UseGuards(
//   BffOriginGuard,
//   BffSessionGuard,
// )
// export class BffAccountController {
//   private readonly cookieName: string;
//   private readonly isProduction: boolean;

//   constructor(
//     private readonly sessionService: BffSessionService,
//     private readonly proxyService: BffProxyService,
//     private readonly configService: ConfigService,
//   ) {
//     this.cookieName = this.configService.get<string>(
//       'BFF_COOKIE_NAME',
//       'gz_bff_session',
//     );

//     this.isProduction =
//       this.configService.get<string>('NODE_ENV') === 'production';
//   }

//   // =====================================================
//   // REQUIRE SESSION
//   // =====================================================

//   private requireSession(req: BffRequest) {
//     const session = req.bffSession;
//     const sessionId = req.bffSessionId;

//     if (!session || !sessionId) {
//       throw new InternalServerErrorException(
//         'Session guard không cung cấp session hợp lệ',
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

//   // =====================================================
//   // UPDATE USERNAME
//   // PATCH /bff/account/username
//   // =====================================================

//   @Patch('username')
//   @HttpCode(200)
//   async updateUsername(
//     @Req() req: BffRequest,
//     @Body() dto: any,
//   ) {
//     const { session } = this.requireSession(req);

//     const tokens = this.sessionService.getTokens(session);

//     return this.proxyService.request<ApiEnvelope<any>>(
//       '/auth/username',
//       'PATCH',
//       dto,
//       tokens.accessToken,
//     );
//   }

//   // =====================================================
//   // CHANGE PASSWORD
//   // PATCH /bff/account/password
//   // =====================================================

//   @Patch('password')
//   @HttpCode(200)
//   async changePassword(
//     @Req() req: BffRequest,
//     @Res({ passthrough: true }) res: Response,
//     @Body() dto: any,
//   ) {
//     const { session, sessionId } = this.requireSession(req);

//     const tokens = this.sessionService.getTokens(session);

//     // -------------------------------------------------
//     // CALL AUTH API
//     // -------------------------------------------------

//     const response =
//       await this.proxyService.request<
//         ApiEnvelope<ChangePasswordResponse>
//       >(
//         '/auth/password',
//         'PATCH',
//         dto,
//         tokens.accessToken,
//         {
//           'x-refresh-token': tokens.refreshToken,
//         },
//       );

//     const result = response.data;

//     // -------------------------------------------------
//     // VALIDATE NEW TOKENS
//     // -------------------------------------------------

//     if (
//       !result?.accessToken ||
//       !result.refreshToken ||
//       !result.refreshExpiresAt
//     ) {
//       throw new InternalServerErrorException(
//         'Auth API không trả về token hợp lệ sau khi đổi mật khẩu',
//       );
//     }

//     const refreshExpiresAt = new Date(
//       result.refreshExpiresAt,
//     );

//     if (
//       Number.isNaN(refreshExpiresAt.getTime()) ||
//       refreshExpiresAt.getTime() <= Date.now()
//     ) {
//       throw new InternalServerErrorException(
//         'Refresh token expiration không hợp lệ',
//       );
//     }

//     // -------------------------------------------------
//     // UPDATE TOKENS IN POSTGRESQL
//     // -------------------------------------------------

//     await this.sessionService.updateTokens(
//       session,
//       result.accessToken,
//       result.refreshToken,
//       new Date(Date.now() + 15 * 60 * 1000),
//       refreshExpiresAt,
//     );

//     // -------------------------------------------------
//     // UPDATE SESSION COOKIE
//     // -------------------------------------------------

//     res.cookie(
//       this.cookieName,
//       sessionId,
//       this.getCookieOptions(refreshExpiresAt),
//     );

//     // -------------------------------------------------
//     // RETURN RESPONSE
//     //


//     return {
//       statusCode: response.statusCode,
//       message: result.message ?? response.message,
//       data: {
//         user: result.user,
//       },
//       timestamp: response.timestamp,
//       path: response.path,
//     };
//   }
// }