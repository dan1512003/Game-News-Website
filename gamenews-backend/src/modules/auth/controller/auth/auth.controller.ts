import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
  HttpCode,
  UnauthorizedException,
  Patch,
} from '@nestjs/common';

import type {
  Request,
} from 'express';

import {
  InjectRepository,
} from '@nestjs/typeorm';

import {
  IsNull,
  Repository,
} from 'typeorm';

import {
  JwtService,
} from '@nestjs/jwt';

import {
  ConfigService,
} from '@nestjs/config';

import {
  AuthGuard,
} from '@nestjs/passport';

import * as crypto from 'crypto';

import { AuthService } from '../../service/auth/auth.service.js';

import { RegisterDto } from '../../dto/register.dto/register.dto.js';

import { LoginDto } from '../../dto/login.dto/login.dto.js';

import { RefreshTokenDto } from '../../dto/refresh-token.dto/refresh-token.dto.js';

import { RefreshTokenEntity } from '../../entities/refresh-token.entity/refresh-token.entity.js';

import { UserEntity } from '../../../users/entities/user.entity/user.entity.js';

import { ResetPasswordDto } from '../../dto/password-reset.dto/reset-password.dto.js';

import { VerifyPasswordResetOtpDto } from '../../dto/password-reset.dto/verify-password-reset-otp.dto.js';

import { RequestPasswordResetDto } from '../../dto/password-reset.dto/request-password-reset.dto.js';

import { UpdateUsernameDto } from '../../../users/dto/update-username.dto/update-username.dto.js';

import { ChangePasswordDto } from '../../../users/dto/change-password.dto/change-password.dto.js';
import { InternalServiceGuard } from '../../guards/internal-service.guard.js';


@Controller('auth')
@UseGuards(InternalServiceGuard)
export class AuthController {

  constructor(
    private readonly authService: AuthService,

    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,

    @InjectRepository(RefreshTokenEntity)
    private readonly refreshTokenRepo: Repository<RefreshTokenEntity>,

    private readonly jwtService: JwtService,

    private readonly configService: ConfigService,
  ) {}


  // =====================================================
  // REGISTER
  // POST /auth/register
  // =====================================================

  @Post('register')
  register(
    @Body() dto: RegisterDto,
  ) {
    return this.authService.register(dto);
  }


  // =====================================================
  // VERIFY EMAIL
  // GET /auth/verify-email
  // =====================================================

  @Get('verify-email')
  verifyEmail(
    @Query('userId') userId: string,
    @Query('token') token: string,
  ) {
    return this.authService.verifyEmail(
      userId,
      token,
    );
  }


  // =====================================================
  // LOGIN
  // POST /auth/login
  //
  // BFF nhận cả accessToken và refreshToken
  // rồi lưu vào PostgreSQL.
  // Không set cookie tại Auth API.
  // =====================================================

  @Post('login')
  @HttpCode(200)
  async login(
    @Req() req: Request,
    @Body() dto: LoginDto,
  ) {
    const deviceName =
      req.headers['user-agent'] ?? null;

    const result = await this.authService.login(
      dto,
      deviceName,
      req.ip ?? null,
    );

    return {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      refreshExpiresAt: result.refreshExpiresAt,
    };
  }


  // =====================================================
  // REFRESH TOKEN
  // POST /auth/refresh
  //
  // Body:
  // {
  //   "refreshToken": "..."
  // }
  //
  // BFF gửi refresh token trong body.
  // Không đọc cookie.
  // =====================================================

  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() req: Request,
    @Body() dto: RefreshTokenDto,
  ) {
    const refreshToken = dto.refreshToken;

    if (!refreshToken) {
      throw new UnauthorizedException(
        'Refresh token không tồn tại',
      );
    }

    // 1. Xác thực chữ ký và thời hạn JWT refresh

    let payload: {
      sub?: string;
      id?: string;
      jti?: string;
      type?: string;
    };

    try {
      payload = await this.jwtService.verifyAsync(
        refreshToken,
        {
          secret: this.configService.getOrThrow<string>(
            'JWT_REFRESH_SECRET',
          ),
        },
      );
    } catch {
      throw new UnauthorizedException(
        'Refresh token không hợp lệ hoặc đã hết hạn',
      );
    }

    if (
      payload.type !== 'refresh' ||
      !payload.jti
    ) {
      throw new UnauthorizedException(
        'Refresh token không hợp lệ',
      );
    }

    const userId = payload.sub ?? payload.id;

    if (!userId) {
      throw new UnauthorizedException(
        'Refresh token không chứa user ID',
      );
    }

    // 2. Hash refresh token

    const tokenHash = crypto
      .createHash('sha256')
      .update(refreshToken)
      .digest('hex');

    // 3. Tìm refresh token trong PostgreSQL

    const storedToken =
      await this.refreshTokenRepo.findOne({
        where: {
          userId,
          tokenHash,
        },
      });

    // 4. Không tìm thấy token

    if (!storedToken) {
      throw new UnauthorizedException(
        'Refresh token không tồn tại',
      );
    }

    // 5. Kiểm tra JTI

    if (storedToken.jti !== payload.jti) {
      throw new UnauthorizedException(
        'Refresh token không hợp lệ',
      );
    }

    // 6. Kiểm tra token reuse

    if (storedToken.revokedAt) {
      await this.refreshTokenRepo
        .createQueryBuilder()
        .update(RefreshTokenEntity)
        .set({
          revokedAt: new Date(),
        })
        .where('"family_id" = :familyId', {
          familyId: storedToken.familyId,
        })
        .andWhere('"revoked_at" IS NULL')
        .execute();

      throw new UnauthorizedException(
        'Refresh token reuse detected — all sessions invalidated',
      );
    }

    // 7. Kiểm tra thời hạn trong database

    if (
      storedToken.expiresAt.getTime() <= Date.now()
    ) {
      await this.refreshTokenRepo.update(
        {
          id: storedToken.id,
          revokedAt: IsNull(),
        },
        {
          revokedAt: new Date(),
        },
      );

      throw new UnauthorizedException(
        'Refresh token đã hết hạn',
      );
    }

    // 8. Tìm user

    const user = await this.userRepo.findOne({
      where: {
        userId,
      },
    });

    if (!user || user.status !== 'active') {
      throw new UnauthorizedException(
        'Tài khoản không tồn tại hoặc không hoạt động',
      );
    }

    // 9. Thu hồi refresh token cũ

    const revokeResult =
      await this.refreshTokenRepo.update(
        {
          id: storedToken.id,
          revokedAt: IsNull(),
        },
        {
          revokedAt: new Date(),
        },
      );

    if (revokeResult.affected !== 1) {
      throw new UnauthorizedException(
        'Refresh token đã được sử dụng',
      );
    }

    // 10. Tạo access token và refresh token mới
    //
    // Không sửa issueTokens().
    // issueTokens() tự tạo familyId mới.

    const deviceName =
      req.headers['user-agent'] ?? null;

    const result = await this.authService.issueTokens(
      user,
      storedToken.rememberMe,
      deviceName,
      req.ip ?? null,
    );

    // 11. Trả token mới cho BFF lưu PostgreSQL

    return {
      message: 'Refresh successful',
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      refreshExpiresAt: result.refreshExpiresAt,
    };
  }


  // =====================================================
  // LOGOUT
  // POST /auth/logout
  //
  // Body:
  // {
  //   "refreshToken": "..."
  // }
  //
  // Access token: Authorization: Bearer ...
  // =====================================================

  @Post('logout')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(200)
  async logout(
    @Req() req: Request,
    @Body() dto: RefreshTokenDto,
  ) {
    const user = req.user as UserEntity;

    const refreshToken = dto.refreshToken;

    if (!refreshToken) {
      throw new UnauthorizedException(
        'Refresh token không tồn tại',
      );
    }

    // 1. Hash refresh token

    const tokenHash = crypto
      .createHash('sha256')
      .update(refreshToken)
      .digest('hex');

    // 2. Tìm refresh token của user hiện tại

    const storedToken =
      await this.refreshTokenRepo.findOne({
        where: {
          userId: user.userId,
          tokenHash,
          revokedAt: IsNull(),
        },
      });

    if (!storedToken) {
      throw new UnauthorizedException(
        'Refresh token không hợp lệ hoặc đã bị thu hồi',
      );
    }

    // 3. Thu hồi refresh token

    await this.refreshTokenRepo.update(
      {
        id: storedToken.id,
        revokedAt: IsNull(),
      },
      {
        revokedAt: new Date(),
      },
    );

    // 4. Xác thực access token và blacklist

    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException(
        'Access token không tồn tại',
      );
    }

    const accessToken = authHeader.substring(7);

    let accessPayload: {
      jti?: string;
      exp?: number;
    };

    try {
      accessPayload = await this.jwtService.verifyAsync(
        accessToken,
        {
          secret: this.configService.getOrThrow<string>(
            'JWT_ACCESS_SECRET',
          ),
        },
      );
    } catch {
      throw new UnauthorizedException(
        'Access token không hợp lệ',
      );
    }

    if (accessPayload.jti && accessPayload.exp) {
      const remainingSeconds =
        accessPayload.exp -
        Math.floor(Date.now() / 1000);

      await this.authService.blacklistAccessToken(
        accessPayload.jti,
        Math.max(remainingSeconds, 0),
      );
    }

    return {
      message: 'Logged out successfully',
    };
  }


  // =====================================================
  // GET ME
  // GET /auth/me
  //
  // Vẫn sử dụng JWT access token.
  // =====================================================

  @Get('me')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(200)
  async getMe(
    @Req() req: Request,
  ) {
    const payload = req.user as {
      userId?: string;
      id?: string;
      sub?: string;
    };

    const userId =
      payload.userId ??
      payload.id ??
      payload.sub;

    if (!userId) {
      throw new UnauthorizedException(
        'Không xác định được người dùng',
      );
    }

    const user = await this.userRepo.findOne({
      where: {
        userId,
      },
      select: {
        userId: true,
        username: true,
        email: true,
        role: true,
        status: true,
      },
    });

    if (!user || user.status !== 'active') {
      throw new UnauthorizedException(
        'Tài khoản không tồn tại hoặc không hoạt động',
      );
    }

    return {
      user,
    };
  }


  // =====================================================
  // REQUEST PASSWORD RESET
  // POST /auth/password-reset/request
  // =====================================================

  @Post('password-reset/request')
  @HttpCode(200)
  async requestPasswordReset(
    @Body() dto: RequestPasswordResetDto,
  ) {
    return this.authService.requestPasswordReset(dto);
  }


  // =====================================================
  // VERIFY PASSWORD RESET OTP
  // POST /auth/password-reset/verify
  //
  // Header:
  // x-reset-token: current reset token
  //
  // Response:
  // resetToken được BFF lưu PostgreSQL.
  // =====================================================

  @Post('password-reset/verify')
  @HttpCode(200)
  async verifyPasswordResetOtp(
    @Req() req: Request,
    @Body() dto: VerifyPasswordResetOtpDto,
  ) {
    const resetTokenHeader =
      req.headers['x-reset-token'];

    const currentResetToken =
      typeof resetTokenHeader === 'string'
        ? resetTokenHeader
        : undefined;

    const result =
      await this.authService.verifyPasswordResetOtp(
        dto,
        currentResetToken,
      );

    return {
      message: result.message,

      resetToken:
        result.resetToken ?? currentResetToken ?? null,

      expireResetTokenAt:
        result.expireResetTokenAt ?? null,
    };
  }


  // =====================================================
  // RESET PASSWORD
  // POST /auth/password-reset/reset
  //
  // Header:
  // x-reset-token: reset token
  //
  // Không đọc cookie.
  // =====================================================

  @Post('password-reset/reset')
  @HttpCode(200)
  async resetPassword(
    @Req() req: Request,
    @Body() dto: ResetPasswordDto,
  ) {
    const resetTokenHeader =
      req.headers['x-reset-token'];

    const resetToken =
      typeof resetTokenHeader === 'string'
        ? resetTokenHeader
        : undefined;

    if (!resetToken) {
      throw new UnauthorizedException(
        'Reset token không tồn tại hoặc đã hết hạn',
      );
    }

    const result = await this.authService.resetPassword(
      dto,
      resetToken,
    );

    return {
      message: result.message,
    };
  }


  // =====================================================
  // UPDATE USERNAME
  // PATCH /auth/username
  //
  // Vẫn sử dụng JWT access token.
  // =====================================================

  @Patch('username')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(200)
  async updateUsername(
    @Req() req: Request,
    @Body() dto: UpdateUsernameDto,
  ) {
    const user = req.user as UserEntity;

    return this.authService.updateUsername(
      user.userId,
      dto,
    );
  }


  // =====================================================
  // CHANGE PASSWORD
  // PATCH /auth/password
  //
  // Authorization: Bearer accessToken
  // x-refresh-token: refreshToken
  //
  // Thu hồi token cũ, blacklist access token,
  // tạo token mới và trả về cho BFF.
  // =====================================================

  @Patch('password')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(200)
  async changePassword(
    @Req() req: Request,
    @Body() dto: ChangePasswordDto,
  ) {
    const userAuth = req.user as UserEntity;

    // 1. Nhận refresh token từ header

    const refreshTokenHeader =
      req.headers['x-refresh-token'];

    const refreshToken =
      typeof refreshTokenHeader === 'string'
        ? refreshTokenHeader
        : undefined;

    if (!refreshToken) {
      throw new UnauthorizedException(
        'Refresh token không tồn tại',
      );
    }

    // 2. Xác thực refresh token

    let refreshPayload: {
      sub?: string;
      id?: string;
      jti?: string;
      type?: string;
    };

    try {
      refreshPayload = await this.jwtService.verifyAsync(
        refreshToken,
        {
          secret: this.configService.getOrThrow<string>(
            'JWT_REFRESH_SECRET',
          ),
        },
      );
    } catch {
      throw new UnauthorizedException(
        'Refresh token không hợp lệ hoặc đã hết hạn',
      );
    }

    if (
      refreshPayload.type !== 'refresh' ||
      !refreshPayload.jti
    ) {
      throw new UnauthorizedException(
        'Refresh token không hợp lệ',
      );
    }

    const tokenHash = crypto
      .createHash('sha256')
      .update(refreshToken)
      .digest('hex');

    // 3. Tìm refresh token hiện tại

    const storedToken =
      await this.refreshTokenRepo.findOne({
        where: {
          userId: userAuth.userId,
          tokenHash,
          jti: refreshPayload.jti,
          revokedAt: IsNull(),
        },
      });

    if (!storedToken) {
      throw new UnauthorizedException(
        'Refresh token không hợp lệ hoặc đã bị thu hồi',
      );
    }

    if (
      storedToken.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException(
        'Refresh token đã hết hạn',
      );
    }

    // 4. Đổi mật khẩu

    const changeResult =
      await this.authService.changePassword(
        userAuth.userId,
        dto,
      );

    const user = changeResult.user;

    // 5. Thu hồi refresh token cũ

    const revokeResult =
      await this.refreshTokenRepo.update(
        {
          id: storedToken.id,
          revokedAt: IsNull(),
        },
        {
          revokedAt: new Date(),
        },
      );

    if (revokeResult.affected !== 1) {
      throw new UnauthorizedException(
        'Refresh token đã được sử dụng',
      );
    }

    // 6. Blacklist access token hiện tại

    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException(
        'Access token không tồn tại',
      );
    }

    const accessToken = authHeader.substring(7);

    let accessPayload: {
      jti?: string;
      exp?: number;
    };

    try {
      accessPayload = await this.jwtService.verifyAsync(
        accessToken,
        {
          secret: this.configService.getOrThrow<string>(
            'JWT_ACCESS_SECRET',
          ),
        },
      );
    } catch {
      throw new UnauthorizedException(
        'Access token không hợp lệ',
      );
    }

    if (accessPayload.jti && accessPayload.exp) {
      const remainingSeconds =
        accessPayload.exp -
        Math.floor(Date.now() / 1000);

      await this.authService.blacklistAccessToken(
        accessPayload.jti,
        Math.max(remainingSeconds, 0),
      );
    }

    // 7. Tạo access token và refresh token mới
    //
    // Không sửa issueTokens().
    // issueTokens() tạo familyId mới.

    const deviceName =
      req.headers['user-agent'] ?? null;

    const result = await this.authService.issueTokens(
      user,
      storedToken.rememberMe,
      deviceName,
      req.ip ?? null,
    );

    // 8. Trả token mới cho BFF lưu PostgreSQL

    return {
      message: 'Password changed successfully',
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      refreshExpiresAt: result.refreshExpiresAt,
    };
  }

}