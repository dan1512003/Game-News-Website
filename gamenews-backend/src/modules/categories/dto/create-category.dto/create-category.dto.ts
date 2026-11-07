import {
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateCategoryDto {
  @IsString()
  @IsNotEmpty({ message: 'Tên danh mục không được để trống' })
  @MaxLength(3)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  description?: string | null;
}