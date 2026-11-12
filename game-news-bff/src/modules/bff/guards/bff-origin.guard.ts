import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import type { Request } from 'express';

@Injectable()
export class BffOriginGuard implements CanActivate {
  constructor(
    private readonly configService: ConfigService,
  ) {}

  canActivate(
    context: ExecutionContext,
  ): boolean {
    const request = context
      .switchToHttp()
      .getRequest<Request>();

    const frontendOrigin =
      this.configService.getOrThrow<string>(
        'FRONTEND_ORIGIN',
      );

    const origin = request.headers.origin;

    if (
      typeof origin !== 'string' ||
      origin !== frontendOrigin
    ) {
      throw new ForbiddenException(
        'Invalid request origin',
      );
    }

    return true;
  }
}