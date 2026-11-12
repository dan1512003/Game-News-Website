import {
  ExecutionContext,
  Injectable,
} from '@nestjs/common';

import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';

import {
  IS_PUBLIC_KEY,
} from '../../../common/decorators/public.decorator.js';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {

  constructor(
    private readonly reflector: Reflector,
  ) {
    super();
  }

  async canActivate(
    context: ExecutionContext,
  ): Promise<boolean> {

    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PUBLIC_KEY,
      [
        context.getHandler(),
        context.getClass(),
      ],
    );

    const request = context.switchToHttp().getRequest();

    const authorization = request.headers.authorization;

    console.log('\n========== JWT AUTH GUARD ==========');

    console.log('[JWT] Method:', request.method);

    console.log('[JWT] URL:', request.originalUrl ?? request.url);

    console.log('[JWT] Is public:', isPublic);

    // ============================================================
    // KIỂM TRA AUTHORIZATION HEADER
    // ============================================================

    console.log('[JWT AUTH CHECK]', {
      method: request.method,
      url: request.originalUrl ?? request.url,

      hasAuthorization: Boolean(authorization),

      isBearer:
        authorization?.startsWith('Bearer ') ?? false,

      authorizationLength:
        authorization?.length ?? 0,

      authorizationScheme:
        authorization?.split(' ')[0] ?? null,
    });

    // ============================================================
    // PUBLIC ROUTE
    // ============================================================

    if (isPublic) {

      if (!authorization) {
        request.user = null;

        console.log(
          '[JWT] Public route - Không có token, tiếp tục truy cập',
        );

        return true;
      }

      try {
        const result = await super.canActivate(context);

        console.log(
          '[JWT] Public route - Passport result:',
          result,
        );

        return Boolean(result);

      } catch (error) {

        request.user = null;

        console.warn(
          '[JWT] Public route - Token không hợp lệ, tiếp tục truy cập',
          error instanceof Error
            ? error.message
            : error,
        );

        return true;
      }
    }

    // ============================================================
    // PROTECTED ROUTE
    // ============================================================

    console.log(
      '[JWT] Protected route - Bắt đầu xác thực JWT',
    );

    try {

      const result = await super.canActivate(context);

      console.log(
        '[JWT] Passport result:',
        result,
      );

      console.log(
        '[JWT] Authentication successful:',
        Boolean(request.user),
      );

      console.log(
        '[JWT] User ID:',
        request.user?.userId ?? null,
      );

      return Boolean(result);

    } catch (error) {

      console.error(
        '[JWT] Protected route - Xác thực thất bại:',
        error instanceof Error
          ? error.message
          : error,
      );

      // Không bỏ qua lỗi xác thực ở protected route.
      throw error;
    }
  }
}