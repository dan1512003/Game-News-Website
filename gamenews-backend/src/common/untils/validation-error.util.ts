import type { ValidationError } from 'class-validator';

export interface NormalizedValidationError {
  field: string;
  messages: string[];
}

export function flattenValidationErrors(
  validationErrors: ValidationError[],
  parentPath = '',
): NormalizedValidationError[] {

  const result: NormalizedValidationError[] = [];

  for (const error of validationErrors) {

    const property = /^\d+$/.test(error.property)
      ? `[${error.property}]`
      : parentPath
        ? `.${error.property}`
        : error.property;

    const field = `${parentPath}${property}`;

    if (error.constraints) {

      const messages = Object.values(
        error.constraints,
      );

      result.push({
        field,
        messages: [...new Set(messages)],
      });
    }

    if (error.children?.length) {

      result.push(
        ...flattenValidationErrors(
          error.children,
          field,
        ),
      );
    }
  }

  return result;
}