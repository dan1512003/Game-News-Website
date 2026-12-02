// import {
//   All,
//   Controller,
//   HttpException,
//   Logger,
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
// // REFRESH TOKEN RESPONSE
// // =====================================================

// interface RefreshTokenResponse {
//   accessToken: string;
//   refreshToken: string;
//   refreshExpiresAt: string;
// }

// @Controller('bff/api')
// @UseGuards(BffOriginGuard, BffSessionGuard)
// export class BffApiController {
//   private readonly logger = new Logger(BffApiController.name);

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
//   // REQUIRE SESSION
//   // =====================================================

//   private requireSession(req: BffRequest) {
//     if (!req.bffSession || !req.bffSessionId) {
//       throw new HttpException(
//         'Bạn chưa đăng nhập hoặc phiên đăng nhập đã hết hạn',
//         401,
//       );
//     }

//     return {
//       session: req.bffSession,
//       sessionId: req.bffSessionId,
//     };
//   }

//   // =====================================================
//   // READ RAW REQUEST BODY
//   //
//   // Dùng cho multipart/form-data.
//   // =====================================================

//   private async readRawBody(
//     req: BffRequest,
//   ): Promise<Buffer> {
//     const chunks: Buffer[] = [];

//     for await (const chunk of req) {
//       chunks.push(
//         Buffer.isBuffer(chunk)
//           ? chunk
//           : Buffer.from(chunk),
//       );
//     }

//     return Buffer.concat(chunks);
//   }

//   // =====================================================
//   // PROXY
//   // ALL /bff/api/*
//   // =====================================================

//   @All('{*path}')
//   async proxy(
//     @Req() req: BffRequest,
//     @Res({ passthrough: true }) res: Response,
//   ) {
//     const requestId = `${Date.now()}-${Math.random()
//       .toString(36)
//       .slice(2, 8)}`;

//     this.logger.log(
//       `[${requestId}] ========== BFF PROXY START ==========`,
//     );

//     // -------------------------------------------------
//     // 1. PARSE ORIGINAL URL
//   const originalUrl = new URL(
//   req.originalUrl,
//   'http://localhost',
// );

// const pathname = originalUrl.pathname;

// const apiPath = pathname.startsWith('/bff/api/')
//   ? pathname.slice('/bff/api'.length)
//   : pathname === '/bff/api'
//     ? '/'
//     : pathname;

// const targetPath = `${apiPath}${originalUrl.search}`;

// const isPublic = req.bffIsPublic === true;
//     // -------------------------------------------------
//     // 3. GET OPTIONAL SESSION
//     // -------------------------------------------------

//     const session = req.bffSession;
//     const sessionId = req.bffSessionId;

//     // Route riêng tư phải có session.
//     if (!isPublic && (!session || !sessionId)) {
//       throw new HttpException(
//         'Bạn chưa đăng nhập hoặc phiên đăng nhập đã hết hạn',
//         401,
//       );
//     }

//     // Chỉ giải mã token khi session tồn tại.
//     const tokens = session
//       ? this.sessionService.getTokens(session)
//       : null;

//     this.logger.debug(
//       `[${requestId}] REQUEST INFO: ${JSON.stringify({
//         method: req.method,
//         originalUrl: req.originalUrl,
//         apiPath,
//         targetPath,
//         isPublic,
//         hasSession: Boolean(session),
//         hasAccessToken: Boolean(tokens?.accessToken),
//       })}`,
//     );

//     // -------------------------------------------------
//     // 4. DETECT MULTIPART
//     // -------------------------------------------------

//     const contentType =
//       req.headers['content-type'] ?? '';

//     const isMultipart = contentType
//       .toLowerCase()
//       .includes('multipart/form-data');

//     // -------------------------------------------------
//     // 5. READ REQUEST BODY
//     // -------------------------------------------------

//     let requestBody: unknown;

//     if (
//       isMultipart &&
//       req.method !== 'GET' &&
//       req.method !== 'HEAD'
//     ) {
//       requestBody = await this.readRawBody(req);

//       this.logger.debug(
//         `[${requestId}] MULTIPART BODY: ${JSON.stringify({
//           isBuffer: Buffer.isBuffer(requestBody),
//           size: Buffer.isBuffer(requestBody)
//             ? requestBody.length
//             : 0,
//         })}`,
//       );
//     } else if (
//       req.method !== 'GET' &&
//       req.method !== 'HEAD'
//     ) {
//       requestBody = req.body;
//     }

//     // -------------------------------------------------
//     // 6. PRESERVE MULTIPART CONTENT-TYPE
//     // -------------------------------------------------

//     const extraHeaders: Record<string, string> = {};

//     if (isMultipart && contentType) {
//       extraHeaders['Content-Type'] = contentType;
//     }

//     // -------------------------------------------------
//     // 7. SEND REQUEST TO AUTH API
//     // -------------------------------------------------

//     try {
//       const result =
//         await this.proxyService.request<ApiEnvelope<any>>(
//           targetPath,
//           req.method,
//           requestBody,
//           tokens?.accessToken,
//           extraHeaders,
//         );

//       this.logger.log(
//         `[${requestId}] BFF PROXY SUCCESS`,
//       );

//       return result;
//     } catch (error: unknown) {
//       // -------------------------------------------------
//       // 8. ONLY HANDLE HTTP 401
//       // -------------------------------------------------

//       if (
//         !(error instanceof HttpException) ||
//         error.getStatus() !== 401
//       ) {
//         this.logger.error(
//           `[${requestId}] PROXY REQUEST FAILED`,
//           error instanceof Error
//             ? error.stack
//             : String(error),
//         );

//         throw error;
//       }

//       // -------------------------------------------------
//       // 9. PUBLIC REQUEST MUST NOT REFRESH
//       // -------------------------------------------------

//       if (isPublic || !session || !sessionId || !tokens) {
//         this.logger.warn(
//           `[${requestId}] GUEST/PUBLIC REQUEST RETURNED 401 - SKIP REFRESH`,
//         );

//         throw error;
//       }

//       this.logger.warn(
//         `[${requestId}] ACCESS TOKEN EXPIRED - REFRESH START`,
//       );

//       // -------------------------------------------------
//       // 10. REFRESH ACCESS TOKEN
//       // -------------------------------------------------

//       let refreshResponse: ApiEnvelope<RefreshTokenResponse>;

//       try {
//         refreshResponse =
//           await this.proxyService.request<
//             ApiEnvelope<RefreshTokenResponse>
//           >(
//             '/auth/refresh',
//             'POST',
//             {
//               refreshToken: tokens.refreshToken,
//             },
//           );
//       } catch (refreshError: unknown) {
//         this.logger.error(
//           `[${requestId}] REFRESH FAILED`,
//           refreshError instanceof Error
//             ? refreshError.stack
//             : String(refreshError),
//         );

//         throw refreshError;
//       }

//       const refreshResult = refreshResponse.data;

//       // -------------------------------------------------
//       // 11. VALIDATE REFRESH RESPONSE
//       // -------------------------------------------------

//       if (
//         !refreshResult?.accessToken ||
//         !refreshResult.refreshToken ||
//         !refreshResult.refreshExpiresAt
//       ) {
//         throw new HttpException(
//           'Không thể làm mới phiên đăng nhập',
//           401,
//         );
//       }

//       const refreshExpiresAt = new Date(
//         refreshResult.refreshExpiresAt,
//       );

//       if (
//         Number.isNaN(refreshExpiresAt.getTime()) ||
//         refreshExpiresAt.getTime() <= Date.now()
//       ) {
//         throw new HttpException(
//           'Refresh token đã hết hạn',
//           401,
//         );
//       }

//       // -------------------------------------------------
//       // 12. UPDATE TOKENS IN POSTGRESQL
//       // -------------------------------------------------

//       await this.sessionService.updateTokens(
//         session,
//         refreshResult.accessToken,
//         refreshResult.refreshToken,
//         new Date(Date.now() + 15 * 60 * 1000),
//         refreshExpiresAt,
//       );

//       // Cập nhật thời hạn cookie nếu refresh token mới
//       // có thời hạn khác với cookie hiện tại.
//       res.cookie(
//         this.cookieName,
//         sessionId,
//         this.getCookieOptions(refreshExpiresAt),
//       );

//       this.logger.log(
//         `[${requestId}] SESSION TOKENS UPDATED`,
//       );

//       // -------------------------------------------------
//       // 13. RETRY ORIGINAL REQUEST ONLY ONCE
//       // -------------------------------------------------

//       // Nếu retry tiếp tục trả 401, lỗi được trả thẳng về
//       // Angular. Không thực hiện refresh lần thứ hai.
//       const retryResult =
//         await this.proxyService.request<ApiEnvelope<any>>(
//           targetPath,
//           req.method,
//           requestBody,
//           refreshResult.accessToken,
//           extraHeaders,
//         );

//       this.logger.log(
//         `[${requestId}] RETRY REQUEST SUCCESS`,
//       );

//       return retryResult;
//     }
//   }
// }