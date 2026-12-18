import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';

interface ContentBlock {
  type: string;
  content?: string;
}

interface NewsDtoInput {
  contentBlocks?: ContentBlock[];
}

interface ContentBlockFilesInput {
  dto: NewsDtoInput;
  files: Express.Multer.File[];
  allowExistingContent?: boolean;
}

@Injectable()
export class ValidateContentBlockFilesPipe
  implements PipeTransform<
    ContentBlockFilesInput,
    ContentBlockFilesInput
  >
{
  transform(
    value: ContentBlockFilesInput,
  ): ContentBlockFilesInput {
    const {
      dto,
      files,
      allowExistingContent = false,
    } = value;

    const contentBlocks = dto.contentBlocks ?? [];

    contentBlocks.forEach((block, index) => {
      if (
        block.type !== 'image' &&
        block.type !== 'video'
      ) {
        return;
      }

      const expectedField = `image_${index + 1}`;

      const fileExists = files.some(
        (file) => file.fieldname === expectedField,
      );

      const hasExistingContent =
        typeof block.content === 'string' &&
        block.content.trim().length > 0;

      if (
        !fileExists &&
        !(allowExistingContent && hasExistingContent)
      ) {
        const message =
          `bạn chưa được upload file`;

        throw new BadRequestException({
          message,
          errors: [
            {
              field: `contentBlocks[${index}].content`,
              messages: [message],
            },
          ],
        });
      }
    });

    return value;
  }
}