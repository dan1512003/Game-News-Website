
import {
  BadRequestException,
  ValidationPipe,
} from '@nestjs/common';

import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';

import { join } from 'node:path';

import {
  AppModule,
  ObserveInstrument,
} from './app.module.js';

import { ConfigService } from '@nestjs/config';

import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';

import { ResponseInterceptor } from './common/interceptors/response.interceptor.js';

import cookieParser from 'cookie-parser';

import { LoggingInterceptor } from './common/interceptors/logging.interceptor.js';

import { flattenValidationErrors } from './common/untils/validation-error.util.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
    {
      instrument: ObserveInstrument,
    },
  );

  // =====================================================
  // COOKIE PARSER
  // =====================================================

  app.use(cookieParser());

  // =====================================================
  // STATIC ASSETS
  // =====================================================

  app.useStaticAssets(
    join(process.cwd(), 'uploads'),
    {
      prefix: '/uploads/',
    },
  );

  // =====================================================
  // GLOBAL VALIDATION
  // =====================================================

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,

      exceptionFactory: (validationErrors) => {
        console.log(
          '[VALIDATION PIPE - RAW]',
          JSON.stringify(validationErrors, null, 2),
        );

        const errors = flattenValidationErrors(
          validationErrors,
        );

        console.log(
          '[VALIDATION PIPE - NORMALIZED]',
          JSON.stringify(errors, null, 2),
        );

        return new BadRequestException({
          message: 'Validation failed',
          errors,
        });
      },
    }),
  );

  // =====================================================
  // GLOBAL INTERCEPTORS
  // =====================================================

  app.useGlobalInterceptors(
    new ResponseInterceptor(),
    new LoggingInterceptor(),
  );

  // =====================================================
  // GLOBAL EXCEPTION FILTER
  // =====================================================

  app.useGlobalFilters(
    new AllExceptionsFilter(),
  );

  // =====================================================
  // CONFIGURATION
  // =====================================================

  const configService = app.get(ConfigService);

  const port =
    configService.get<number>('app.port') ?? 3002;

  // =====================================================
  // START SERVER
  // =====================================================

  await app.listen(port);

  console.log('');
  console.log('======================================');
  console.log('         GAME NEWS AUTH API');
  console.log('======================================');
  console.log(`Auth API: http://localhost:${port}`);
  console.log('Called internally by BFF :3001');
  console.log('======================================');
}

await bootstrap();
