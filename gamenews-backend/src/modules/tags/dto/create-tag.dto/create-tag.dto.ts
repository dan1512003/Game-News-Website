
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateTagDto {
  @IsString()
  @IsNotEmpty({ message: 'Tên thẻ không được để trống' })
  @MaxLength(3)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  description?: string | null;
}