import { BadRequestException } from '@nestjs/common';

import {
  diskStorage,
  type Options,
  type FileFilterCallback,
} from 'multer';

import type { Request } from 'express';

import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';

export type ImageUploadFolder = 'news' | 'avatars';

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_FILES = 20;

const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];

export const UPLOAD_ERROR_MESSAGE =
  'Chỉ chấp nhận ảnh JPG, PNG, WEBP hoặc GIF, dung lượng tối đa 5MB và số lượng ảnh tải lên tối đa là 20';

export function createImageUploadOptions(
  folder: ImageUploadFolder,
  multiple = false,
): Options {
  const uploadDir = join(
    process.cwd(),
    'uploads',
    folder,
  );

  const options: Options = {
    storage: diskStorage({
      destination: (
        _req: Request,
        _file,
        callback,
      ) => {
        try {
          mkdirSync(uploadDir, { recursive: true });
          callback(null, uploadDir);
        } catch (error) {
          callback(
            error instanceof Error
              ? error
              : new Error('Không thể tạo thư mục upload'),
            uploadDir,
          );
        }
      },

      filename: (
        _req: Request,
        file,
        callback,
      ) => {
        const extension = extname(
          file.originalname,
        ).toLowerCase();

        callback(
          null,
          `${randomUUID()}${extension}`,
        );
      },
    }),

    limits: {
      fileSize: MAX_FILE_SIZE,
      files: multiple ? MAX_FILES : 1,
    },

    fileFilter: (
      _req: Request,
      file,
      callback: FileFilterCallback,
    ) => {
      if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
        callback(
          new BadRequestException({
            message: UPLOAD_ERROR_MESSAGE,
            uploadCode: 'INVALID_FILE_TYPE',
            uploadField: file.fieldname,
          }),
        );
        return;
      }

      callback(null, true);
    },
  };

  return options;
}