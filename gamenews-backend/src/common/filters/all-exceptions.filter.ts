
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';

import type { Request, Response } from 'express';

import multer from 'multer';

import {
  UPLOAD_ERROR_MESSAGE,
} from '../upload/image-upload.config.js';

interface UploadError {
  uploadCode: string;
  field: string;
  message: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();

    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const timestamp = new Date().toISOString();

    // ============================================
    // 1. MULTER ERROR TRỰC TIẾP
    // ============================================

    if (exception instanceof multer.MulterError) {
      const uploadError = this.handleUploadError(exception);

      this.sendUploadError(
        response,
        request,
        timestamp,
        uploadError,
      );

      return;
    }

    // ============================================
    // 2. HTTP EXCEPTION
    // ============================================

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      const body =
        typeof exceptionResponse === 'object' &&
        exceptionResponse !== null
          ? (exceptionResponse as Record<string, unknown>)
          : null;

      const message =
        body?.['message'] ??
        (typeof exceptionResponse === 'string'
          ? exceptionResponse
          : exception.message);

      // ==========================================
      // 3. BAD REQUEST - HTTP 400
      // ==========================================

      if (status === HttpStatus.BAD_REQUEST) {
        // ----------------------------------------
        // 3.1. UPLOAD ERROR
        // ----------------------------------------

        if (body?.['uploadCode']) {
          const uploadField =
            typeof body['uploadField'] === 'string'
              ? body['uploadField']
              : undefined;

          const uploadError: UploadError = {
            uploadCode: String(body['uploadCode']),

            field: this.resolveUploadField(uploadField),

            message:
              typeof message === 'string'
                ? message
                : UPLOAD_ERROR_MESSAGE,
          };

          this.sendUploadError(
            response,
            request,
            timestamp,
            uploadError,
          );

          return;
        }

        // ----------------------------------------
        // 3.2. VALIDATION ERROR TỪ NEWS SERVICE
        // ----------------------------------------

        if (body && Array.isArray(body['errors'])) {
          console.error('[VALIDATION ERROR]', {
            path: request.url,
            errors: body['errors'],
          });

          response.status(status).json({
            statusCode: status,
            message:
              typeof message === 'string'
                ? message
                : 'Validation failed',
            errors: body['errors'],
            timestamp,
            path: request.url,
          });

          return;
        }

        // ----------------------------------------
        // 3.3. VALIDATION PIPE
        // ----------------------------------------

        if (Array.isArray(message)) {
          response.status(status).json({
            statusCode: status,
            message: 'Validation failed',
            errors: [],
            timestamp,
            path: request.url,
          });

          return;
        }

        // ----------------------------------------
        // 3.4. BAD REQUEST THÔNG THƯỜNG
        // ----------------------------------------

        response.status(status).json({
          statusCode: status,
          message:
            typeof message === 'string'
              ? message
              : 'Bad Request',
          errors: [],
          timestamp,
          path: request.url,
        });

        return;
      }

      // ==========================================
      // 4. CÁC HTTP EXCEPTION KHÁC
      // ==========================================

      const responseBody: Record<string, unknown> = {
        statusCode: status,
        message: message ?? 'An error occurred',
        timestamp,
        path: request.url,
      };

      if (body) {
        for (const [key, value] of Object.entries(body)) {
          if (
            ![
              'statusCode',
              'message',
              'timestamp',
              'path',
            ].includes(key)
          ) {
            responseBody[key] = value;
          }
        }
      }

      console.error('[HTTP ERROR]', {
        status,
        path: request.url,
        message,
      });

      response.status(status).json(responseBody);

      return;
    }

    // ============================================
    // 5. UNKNOWN ERROR - HTTP 500
    // ============================================

    console.error('[INTERNAL SERVER ERROR]', exception);

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
      timestamp,
      path: request.url,
    });
  }

  // ==============================================
  // 6. TRẢ VỀ UPLOAD ERROR
  // ==============================================

  private sendUploadError(
    response: Response,
    request: Request,
    timestamp: string,
    uploadError: UploadError,
  ): void {
    console.error('[UPLOAD ERROR]', {
      path: request.url,
      ...uploadError,
    });

    response.status(HttpStatus.BAD_REQUEST).json({
      statusCode: HttpStatus.BAD_REQUEST,
      message: uploadError.message,
      uploadCode: uploadError.uploadCode,
      errors: [
        {
          field: uploadError.field,
          messages: [uploadError.message],
        },
      ],
      timestamp,
      path: request.url,
    });
  }

  // ==============================================
  // 7. XỬ LÝ MULTER ERROR
  // ==============================================

  private handleUploadError(
    error: multer.MulterError,
  ): UploadError {
    return {
      uploadCode: error.code,
      field: this.resolveUploadField(error.field),
      message: UPLOAD_ERROR_MESSAGE,
    };
  }

  // ==============================================
  // 8. ÁNH XẠ TÊN FIELD
  // ==============================================

  private resolveUploadField(
    field?: string,
  ): string {
    if (!field) {
      return 'files';
    }

    if (field === 'file') {
      return 'thumbnail';
    }

    const imageMatch = /^(image|video)_(\d+)$/.exec(field);

    if (imageMatch) {
      const index = Number(imageMatch[2]) - 1;

      return `contentBlocks[${index}].content`;
    }

    return field;
  }
}
