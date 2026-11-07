import {
  BadRequestException,
  mixin,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
  type Type,
} from '@nestjs/common';

import multer, { MulterError } from 'multer';

import type { Observable } from 'rxjs';

type MulterOptions = NonNullable<
  Parameters<typeof multer>[0]
>;

export function AnyFilesUploadInterceptor(
  options: MulterOptions,
): Type<NestInterceptor> {
  const upload = multer(options).any();

  class AnyFilesUploadInterceptorMixin implements NestInterceptor {
    async intercept(
      context: ExecutionContext,
      next: CallHandler,
    ): Promise<Observable<unknown>> {
      const httpContext = context.switchToHttp();

      const request = httpContext.getRequest();
      const response = httpContext.getResponse();

      await new Promise<void>((resolve, reject) => {
        upload(request, response, (error: unknown) => {
          if (!error) {
            resolve();
            return;
          }

          if (error instanceof MulterError) {
            reject(
              new BadRequestException({
                message: error.message,
                uploadCode: error.code,
                uploadField: error.field ?? 'files',
              }),
            );
            return;
          }

          if (error instanceof BadRequestException) {
            reject(error);
            return;
          }

          reject(error);
        });
      });

      return next.handle();
    }
  }

  return mixin(AnyFilesUploadInterceptorMixin);
}