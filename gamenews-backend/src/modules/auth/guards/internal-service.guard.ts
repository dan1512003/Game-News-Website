import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import * as crypto from 'node:crypto';

@Injectable()
export class InternalServiceGuard implements CanActivate {
  constructor(
    private readonly configService: ConfigService,
  ) {}

  canActivate(
    context: ExecutionContext,
  ): boolean {
    const request = context
      .switchToHttp()
      .getRequest();

    const expectedSecret =
      this.configService.get<string>(
        'BFF_INTERNAL_SECRET',
      );

    if (!expectedSecret) {
      throw new InternalServerErrorException(
        'BFF_INTERNAL_SECRET is not configured',
      );
    }

    const receivedSecret =
      request.headers['x-internal-service-key'];

    if (
      typeof receivedSecret !== 'string' ||
      !receivedSecret
    ) {
      throw new ForbiddenException(
        'Internal service authentication required',
      );
    }

    const expectedBuffer = Buffer.from(
      expectedSecret,
      'utf8',
    );

    const receivedBuffer = Buffer.from(
      receivedSecret,
      'utf8',
    );

    if (
      expectedBuffer.length !== receivedBuffer.length ||
      !crypto.timingSafeEqual(
        expectedBuffer,
        receivedBuffer,
      )
    ) {
      throw new ForbiddenException(
        'Invalid internal service credentials',
      );
    }

    return true;
  }
}