import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import {
  InjectRepository,
} from '@nestjs/typeorm';

import {
  MoreThan,
  Repository,
} from 'typeorm';

import {
  JwtService,
} from '@nestjs/jwt';

import {
  ConfigService,
} from '@nestjs/config';

import * as bcrypt from 'bcrypt';

import {
  createHash,
  randomBytes,
  randomUUID,
} from 'crypto';

import { UserEntity } from '../../../users/entities/user.entity/user.entity.js';

import { MailService } from '../../../mail/mail.service.js';

import { RefreshTokenEntity } from '../../entities/refresh-token.entity/refresh-token.entity.js';

import { RegisterDto } from '../../dto/register.dto/register.dto.js';

import { LoginDto } from '../../dto/login.dto/login.dto.js';

import {
  compareOtp,
  generateOtp,
  hashOtp,
} from '../../../../common/untils/otp.util.js';

import { PasswordResetTokenEntity } from '../../entities/password-reset-token.entity/password-reset-token.entity.js';

import { RequestPasswordResetDto } from '../../dto/password-reset.dto/request-password-reset.dto.js';

import { VerifyPasswordResetOtpDto } from '../../dto/password-reset.dto/verify-password-reset-otp.dto.js';

import { ResetPasswordDto } from '../../dto/password-reset.dto/reset-password.dto.js';

import { AccessTokenBlacklistEntity } from '../../entities/access-token-blacklist.entity/access-token-blacklist.entity.js';

import { UpdateUsernameDto } from '../../../users/dto/update-username.dto/update-username.dto.js';

import { ChangePasswordDto } from '../../../users/dto/change-password.dto/change-password.dto.js';

import { NotificationService } from '../../../notification/notification.service.js';

@Injectable()
export class AuthService {
  private readonly otpExpiresInMs = 5 * 60 * 1000;

  private readonly resetTokenExpiresInMs = 15 * 60 * 1000;

  private readonly maxAttempts = 5;

  constructor(
    private readonly configService: ConfigService,

    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,

    @InjectRepository(RefreshTokenEntity)
    private readonly refreshTokenRepository: Repository<RefreshTokenEntity>,

    @InjectRepository(PasswordResetTokenEntity)
    private readonly passwordResetTokenRepository: Repository<PasswordResetTokenEntity>,

    @InjectRepository(AccessTokenBlacklistEntity)
    private readonly blacklistRepository: Repository<AccessTokenBlacklistEntity>,

    private readonly mailService: MailService,

    private readonly jwtService: JwtService,

    private readonly notificationService: NotificationService,
  ) {}

  // =====================================================
  // ERROR HELPERS
  // =====================================================

  /**
   * Lỗi validation - HTTP 400.
   */
  private throwValidationError(
    field: string,
    message: string,
  ): never {
    throw new BadRequestException({
      message: 'Validation failed',
      errors: [
        {
          field,
          messages: [message],
        },
      ],
    });
  }

  /**
   * Lỗi dữ liệu đã tồn tại - HTTP 409.
   */
  private throwConflictError(
    field: string,
    message: string,
  ): never {
    throw new ConflictException({
      message: 'Validation failed',
      errors: [
        {
          field,
          messages: [message],
        },
      ],
    });
  }



  // =====================================================
  // BLACKLIST ACCESS TOKEN
  // =====================================================

  async blacklistAccessToken(
    jti: string,
    expiresInSeconds: number,
  ): Promise<void> {
    if (expiresInSeconds <= 0) {
      return;
    }

    const expiresAt = new Date(
      Date.now() + expiresInSeconds * 1000,
    );

    await this.blacklistRepository.upsert(
      {
        jti,
        expiresAt,
      },
      ['jti'],
    );
  }

  // =====================================================
  // CHECK BLACKLIST
  // =====================================================

  async isBlacklisted(jti: string): Promise<boolean> {
    const token = await this.blacklistRepository.findOne({
      where: {
        jti,
        expiresAt: MoreThan(new Date()),
      },
      select: {
        jti: true,
      },
    });

    return token !== null;
  }

  // =====================================================
  // VERIFY EMAIL
  // =====================================================

  async verifyEmail(
    userId: string,
    token: string,
  ) {
    const user = await this.userRepository.findOne({
      where: {
        userId,
        status: 'pending_verification',
      },
    });

    if (!user) {
      this.throwValidationError(
        'token',
        'Link xác thực không hợp lệ',
      );
    }

    if (!user.verificationTokenHash) {
      this.throwValidationError(
        'token',
        'Token xác thực không hợp lệ',
      );
    }

    if (
      !user.verificationExpiresAt ||
      user.verificationExpiresAt.getTime() <= Date.now()
    ) {
      this.throwValidationError(
        'token',
        'Token xác thực đã hết hạn',
      );
    }

    const tokenValid = await bcrypt.compare(
      token,
      user.verificationTokenHash,
    );

    if (!tokenValid) {
      this.throwValidationError(
        'token',
        'Token xác thực không hợp lệ',
      );
    }

    const otherPendingUsers = await this.userRepository.find({
      where: {
        email: user.email,
        status: 'pending_verification',
      },
    });

    user.status = 'active';

    user.verificationTokenHash = null;

    user.verificationExpiresAt = null;

    await this.userRepository.save(user);

    const usersToDelete = otherPendingUsers.filter(
      otherUser => otherUser.userId !== user.userId,
    );

    if (usersToDelete.length > 0) {
      await this.userRepository.remove(usersToDelete);
    }

    return {
      message:
        'Xác thực email thành công. Bạn có thể đăng nhập.',
    };
  }

  // =====================================================
  // ISSUE TOKENS
  // =====================================================

  async issueTokens(
    user: UserEntity,
    remember: boolean,
    deviceName: string | null,
    deviceIp: string | null,
  ) {
    const refreshExpiresInSeconds = remember
      ? 24 * 60 * 60
      : 7 * 24 * 60 * 60;

    const refreshExpiresAt = new Date(
      Date.now() + refreshExpiresInSeconds * 1000,
    );

    // ACCESS TOKEN

    const accessJti = randomUUID();

    const accessToken = await this.jwtService.signAsync(
      {
        sub: user.userId,
        email: user.email,
        username: user.username,
        role: user.role,
        jti: accessJti,
        type: 'access',
      },
      {
        secret: this.configService.getOrThrow<string>(
          'JWT_ACCESS_SECRET',
        ),
        expiresIn: '15m',
      },
    );

    // REFRESH TOKEN

    const refreshJti = randomUUID();

    const refreshToken = await this.jwtService.signAsync(
      {
        sub: user.userId,
        email: user.email,
        jti: refreshJti,
        type: 'refresh',
      },
      {
        secret: this.configService.getOrThrow<string>(
          'JWT_REFRESH_SECRET',
        ),
        expiresIn: refreshExpiresInSeconds,
      },
    );

    // HASH REFRESH TOKEN

    const tokenHash = createHash('sha256')
      .update(refreshToken)
      .digest('hex');

    // TOKEN FAMILY

    const familyId = randomUUID();

    // SAVE REFRESH TOKEN

    await this.refreshTokenRepository.insert({
      userId: user.userId,
      jti: refreshJti,
      tokenHash,
      familyId,
      deviceName,
      deviceIp,
      expiresAt: refreshExpiresAt,
      rememberMe: remember,
      revokedAt: null,
    });

    return {
      user: {
        userId: user.userId,
        username: user.username,
        email: user.email,
        role: user.role,
        status: user.status,
      },

      accessToken,

      refreshToken,

      refreshExpiresAt,
    };
  }


// =====================================================
// REQUEST PASSWORD RESET
// =====================================================

async requestPasswordReset(
  dto: RequestPasswordResetDto,
) {
  const normalizedEmail = dto.email.trim().toLowerCase();

  // FIND USER

  const user = await this.userRepository.findOne({
    where: {
      email: normalizedEmail,
      status: 'active',
    },
  });

  // có dùng mã lối 404 not found chính xác hơn

if (!user) {
  this.throwValidationError(
    'email',
    'Email không tồn tại hoặc tài khoản không hợp lệ',
  );
}

  // GENERATE OTP

  const secret = this.configService.getOrThrow<string>(
    'OTP_SECRET',
  );

  const sessionId = randomUUID();

  const otp = generateOtp();

  const otpHash = await hashOtp(
    otp,
    secret,
  );

  const expiresAt = new Date(
    Date.now() + this.otpExpiresInMs,
  );

  // CREATE RESET SESSION

  const resetSession = this.passwordResetTokenRepository.create({
    userId: user.userId,
    sessionId,
    otpHash,
    expiresAt,
    attempts: 0,
    resetTokenHash: null,
    expireResetTokenAt: null,
  });

  await this.passwordResetTokenRepository.save(resetSession);

  // SEND OTP EMAIL

  try {
    await this.mailService.sendPasswordResetOtp({
      email: user.email,
      username: user.username,
      otp,
    });
  } catch (error) {
    await this.passwordResetTokenRepository.delete({
      id: resetSession.id,
    });

    throw error;
  }

  // RESPONSE

  return {
    sessionId,

    message:
      'Nếu email hợp lệ, mã OTP sẽ được gửi đến email của bạn.',

    expiresIn: this.otpExpiresInMs / 1000,
  };
}



// =====================================================
// VERIFY PASSWORD RESET OTP
// =====================================================


async verifyPasswordResetOtp(
  dto: VerifyPasswordResetOtpDto,
  currentResetToken?: string,
) {
  const normalizedEmail = dto.email.trim().toLowerCase();

  // FIND USER

  const user = await this.userRepository.findOne({
    where: {
      email: normalizedEmail,
      status: 'active',
    },
  });

  if (!user) {
    this.throwValidationError(
      'otp',
      'OTP không hợp lệ hoặc đã hết hạn',
    );
  }

  // FIND SESSION

  const token = await this.passwordResetTokenRepository.findOne({
    where: {
      userId: user.userId,
      sessionId: dto.sessionId,
    },
  });

  if (!token) {
    this.throwValidationError(
      'otp',
      'OTP không hợp lệ hoặc đã hết hạn',
    );
  }

  // CHECK OTP EXPIRATION

  if (token.expiresAt.getTime() <= Date.now()) {
    const remainingAttempts = Math.max(
      0,
      this.maxAttempts - token.attempts,
    );

    await this.passwordResetTokenRepository.delete({
      id: token.id,
    });

    this.throwValidationError(
      'otp',
      `OTP đã hết hạn (Còn ${remainingAttempts} lần thử)`,
    );
  }

  // CHECK ATTEMPTS

  if (token.attempts >= this.maxAttempts) {
    await this.passwordResetTokenRepository.delete({
      id: token.id,
    });

    this.throwValidationError(
      'otp',
      'Bạn đã nhập sai OTP quá số lần cho phép (Còn 0 lần thử)',
    );
  }

  // VERIFY OTP

  const secret = this.configService.getOrThrow<string>(
    'OTP_SECRET',
  );

  const isOtpValid = await compareOtp(
    dto.otp,
    token.otpHash,
    secret,
  );

  // OTP INVALID

  if (!isOtpValid) {
    token.attempts += 1;

    const remainingAttempts = Math.max(
      0,
      this.maxAttempts - token.attempts,
    );

    if (remainingAttempts <= 0) {
      await this.passwordResetTokenRepository.delete({
        id: token.id,
      });

      this.throwValidationError(
        'otp',
        'Bạn đã nhập sai OTP quá số lần cho phép (Còn 0 lần thử)',
      );
    }

    await this.passwordResetTokenRepository.save(token);

    this.throwValidationError(
      'otp',
      `OTP không chính xác (Còn ${remainingAttempts} lần thử)`,
    );
  }

  // CHECK EXISTING RESET COOKIE

  if (currentResetToken) {
    const currentResetTokenHash = createHash('sha256')
      .update(currentResetToken)
      .digest('hex');

    const sameToken =
      token.resetTokenHash === currentResetTokenHash;

    const resetTokenStillValid =
      token.expireResetTokenAt !== null &&
      token.expireResetTokenAt.getTime() > Date.now();

    if (sameToken && resetTokenStillValid) {
      return {
        resetToken: null,

        expireResetTokenAt: token.expireResetTokenAt,

        message: 'OTP xác nhận thành công',
      };
    }
  }

  // GENERATE NEW RESET TOKEN

  const resetToken = randomBytes(32).toString('hex');

  const resetTokenHash = createHash('sha256')
    .update(resetToken)
    .digest('hex');

  const expireResetTokenAt = new Date(
    Date.now() + this.resetTokenExpiresInMs,
  );

  // SAVE TOKEN

  token.resetTokenHash = resetTokenHash;

  token.expireResetTokenAt = expireResetTokenAt;

  await this.passwordResetTokenRepository.save(token);

  // RESPONSE

  return {
    resetToken,

    expireResetTokenAt,

    message: 'OTP xác nhận thành công',
  };
}



// =====================================================
// RESET PASSWORD
// =====================================================

async resetPassword(
  dto: ResetPasswordDto,
  resetToken: string,
) {
  const normalizedEmail = dto.email.trim().toLowerCase();

  // FIND USER

  const user = await this.userRepository.findOne({
    where: {
      email: normalizedEmail,
      status: 'active',
    },
  });

  if (!user) {
    this.throwValidationError(
      'resetToken',
      'Reset token không hợp lệ',
    );
  }

  // CHECK RESET TOKEN COOKIE

  if (!resetToken) {
    this.throwValidationError(
      'resetToken',
      'Reset token không tồn tại',
    );
  }

  // HASH RESET TOKEN

  const resetTokenHash = createHash('sha256')
    .update(resetToken)
    .digest('hex');

  // FIND SESSION

  const token = await this.passwordResetTokenRepository.findOne({
    where: {
      userId: user.userId,
      sessionId: dto.sessionId,
      resetTokenHash,
    },
  });

  if (!token) {
    this.throwValidationError(
      'resetToken',
      'Reset token không hợp lệ hoặc đã hết hạn',
    );
  }

  // CHECK RESET TOKEN EXPIRATION

  if (
    !token.expireResetTokenAt ||
    token.expireResetTokenAt.getTime() <= Date.now()
  ) {
    await this.passwordResetTokenRepository.delete({
      id: token.id,
    });

    this.throwValidationError(
      'resetToken',
      'Reset token đã hết hạn hoặc không hợp lệ',
    );
  }

  // HASH NEW PASSWORD

  const passwordHash = await bcrypt.hash(
    dto.newPassword,
    12,
  );

  // UPDATE PASSWORD

  user.passwordHash = passwordHash;

  const updatedUser = await this.userRepository.save(user);

  // DELETE USED RESET SESSION

  await this.passwordResetTokenRepository.delete({
    id: token.id,
  });

  // RESPONSE

  return {
    user: {
      userId: updatedUser.userId,
      username: updatedUser.username,
      email: updatedUser.email,
      role: updatedUser.role,
      status: updatedUser.status,
    },

    message: 'Đặt lại mật khẩu thành công',
  };
}


  // =====================================================
  // REGISTER
  // =====================================================

  async register(dto: RegisterDto) {
    const {
      username,
      email,
      password,
    } = dto;

    const normalizedEmail = email.trim().toLowerCase();

    const usernameExists = await this.userRepository.findOne({
      where: {
        username,
      },
    });

    if (usernameExists) {
      this.throwConflictError(
        'username',
        'Username đã tồn tại',
      );
    }

    const verifiedUser = await this.userRepository.findOne({
      where: {
        email: normalizedEmail,
        status: 'active',
      },
    });

    if (verifiedUser) {
      this.throwConflictError(
        'email',
        'Email đã được đăng ký',
      );
    }

    const passwordHash = await bcrypt.hash(
      password,
      12,
    );

    const verificationToken = randomBytes(32).toString('hex');

    const verificationTokenHash = await bcrypt.hash(
      verificationToken,
      12,
    );

    const verificationExpiresAt = new Date(
      Date.now() + 24 * 60 * 60 * 1000,
    );

    const user = this.userRepository.create({
      username,

      email: normalizedEmail,

      passwordHash,

      role: 'user',

      status: 'pending_verification',

      verificationTokenHash,

      verificationExpiresAt,
    });

    const savedUser = await this.userRepository.save(user);

    await this.notificationService.createActivity(
      'USER',
      `Người dùng ${savedUser.username} vừa đăng ký tài khoản mới.`,
    );

    await this.mailService.sendVerificationEmail({
      email: savedUser.email,
      username: savedUser.username,
      userId: savedUser.userId,
      token: verificationToken,
    });

    return {
      message:
        'Đăng ký thành công. Vui lòng kiểm tra Gmail để xác thực tài khoản.',

      user: {
        userId: savedUser.userId,
        username: savedUser.username,
        email: savedUser.email,
        role: savedUser.role,
        status: savedUser.status,
      },
    };
  }

    // =====================================================
  // LOGIN
  // =====================================================
async login(
  dto: LoginDto,
  deviceName: string | null,
  ip: string | null,
) {
  const {
    email,
    password,
    remember = false,
  } = dto;

  const normalizedEmail = email.trim().toLowerCase();

  const user = await this.userRepository.findOne({
    where: {
      email: normalizedEmail,
      status: 'active',
    },
  });

  if (!user) {
    this.throwValidationError(
      'login',
      'Email hoặc mật khẩu không chính xác',
    );
  }

  const passwordValid = await bcrypt.compare(
    password,
    user.passwordHash,
  );

  if (!passwordValid) {
    this.throwValidationError(
      'login',
      'Email hoặc mật khẩu không chính xác',
    );
  }

  return this.issueTokens(
    user,
    remember,
    deviceName,
    ip,
  );
}
//GET ME
async getMe(payload: {
    userId?: string;
    id?: string;
    sub?: string;
  }) {
    const userId =
      payload.userId ??
      payload.id ??
      payload.sub;

    if (!userId) {
      throw new UnauthorizedException(
        'Không xác định được người dùng',
      );
    }

    const user = await this.userRepository.findOne({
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
  // UPDATE USERNAME
  // =====================================================

  async updateUsername(
    userId: string,
    dto: UpdateUsernameDto,
  ) {
    const normalizedUserId =  userId.trim();

    const requestedUserId = dto.userId.trim();

    const username = dto.username.trim();

    // CHECK USER ID

    if (normalizedUserId !== requestedUserId) {
      throw new ForbiddenException(
        'Bạn không có quyền thay đổi người dùng này',
      );
    }

    // FIND USER

    const user = await this.userRepository.findOne({
      where: {
        userId: normalizedUserId,
      },
    });

    if (!user) {
      throw new NotFoundException(
        'Người dùng không tồn tại',
      );
    }

    // CHECK CURRENT USERNAME

    if (user.username === username) {
      this.throwValidationError(
        'username',
        'Username trùng với username hiện tại',
      );
    }

    // CHECK EXISTING USERNAME

    const existingUser = await this.userRepository.findOne({
      where: {
        username,
      },
    });

    if (existingUser) {
      this.throwConflictError(
        'username',
        'Username đã tồn tại',
      );
    }

    // UPDATE USERNAME

    user.username = username;

    const updatedUser = await this.userRepository.save(user);

    return {
      user: {
        userId: updatedUser.userId,
        username: updatedUser.username,
        email: updatedUser.email,
        role: updatedUser.role,
        status: updatedUser.status,
      },

      message: 'update username successfully',
    };
  }

  // =====================================================
  // CHANGE PASSWORD
  // =====================================================

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ) {
    const normalizedUserId = userId.trim();

    const requestedUserId = dto.userId.trim();

    // CHECK USER ID

    if (normalizedUserId !== requestedUserId) {
      throw new ForbiddenException(
        'Bạn không có quyền thay đổi người dùng này',
      );
    }

    // FIND USER

    const user = await this.userRepository.findOne({
      where: {
        userId: normalizedUserId,
      },
    });

    if (!user) {
      throw new NotFoundException(
        'Người dùng không tồn tại',
      );
    }

    // CHECK CURRENT PASSWORD

    const isCurrentPasswordValid = await bcrypt.compare(
      dto.currentPassword,
      user.passwordHash,
    );

   if (!isCurrentPasswordValid) {
  this.throwValidationError(
    'currentPassword',
    'Mật khẩu hiện tại không chính xác',
  );
}

    // CHECK SAME PASSWORD

    const isSamePassword = await bcrypt.compare(
      dto.newPassword,
      user.passwordHash,
    );

    if (isSamePassword) {
      this.throwValidationError(
        'newPassword',
        'Mật khẩu mới phải khác mật khẩu hiện tại',
      );
    }

    // HASH NEW PASSWORD

    const passwordHash = await bcrypt.hash(
      dto.newPassword,
      12,
    );

    user.passwordHash = passwordHash;

    const updatedPassword = await this.userRepository.save(user);

    // RETURN RESULT

    return {
      user: updatedPassword,
    };
  }
}