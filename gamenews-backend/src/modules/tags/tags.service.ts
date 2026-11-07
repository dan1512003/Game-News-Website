
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { TagEntity } from './entities/tag.entity/tag.entity.js';
import { CreateTagDto } from './dto/create-tag.dto/create-tag.dto.js';
import { UpdateTagDto } from './dto/update-tag.dto/update-tag.dto.js';
import { QueryTagDto } from './dto/query-tag.dto/query-tag.dto.js';

@Injectable()
export class TagsService {
  constructor(
    @InjectRepository(TagEntity)
    private readonly tagRepository: Repository<TagEntity>,
  ) {}

  // =====================================================
  // ERROR HELPERS
  // =====================================================

  /**
   * Lỗi dữ liệu không hợp lệ - HTTP 400.
   */
  private throwValidationError(
    field: string,
    message: string,
  ): never {
    throw new BadRequestException({
      message: 'Validation failed',
      errors: [
        {
          field,
          messages: [message],
        },
      ],
    });
  }

  /**
   * Lỗi dữ liệu đã tồn tại hoặc không thể thực hiện - HTTP 409.
   */
  private throwConflictError(
    field: string,
    message: string,
  ): never {
    throw new ConflictException({
      message: 'Validation failed',
      errors: [
        {
          field,
          messages: [message],
        },
      ],
    });
  }

  /**
   * Lấy mã lỗi PostgreSQL từ lỗi TypeORM.
   */
  private getDatabaseErrorCode(
    error: unknown,
  ): string | undefined {
    if (!error || typeof error !== 'object') {
      return undefined;
    }

    const err = error as {
      code?: string;
      driverError?: {
        code?: string;
      };
    };

    return err.code ?? err.driverError?.code;
  }

  /**
   * Xử lý lỗi database.
   */
  private handleDatabaseError(error: unknown): never {
    const code = this.getDatabaseErrorCode(error);

    // PostgreSQL: unique_violation
    if (code === '23505') {
      this.throwConflictError(
        'name',
        'Tên thẻ đã tồn tại',
      );
    }

    throw error;
  }

  // =====================================================
  // DANH SÁCH + TÌM KIẾM + PHÂN TRANG
  // =====================================================

  async findAll(query: QueryTagDto) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.max(1, query.limit ?? 10);
    const search = query.search?.trim();

    const qb = this.tagRepository
      .createQueryBuilder('tag')
      .orderBy('tag.tagId', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (search) {
      qb.andWhere(
        `(
          tag.name ILIKE :search
          OR COALESCE(tag.description, '') ILIKE :search
        )`,
        {
          search: `%${search}%`,
        },
      );
    }

    const [items, total] = await qb.getManyAndCount();

    return {
      items: items.map((tag) => ({
        tag_id: tag.tagId,
        name: tag.name,
        description: tag.description,
      })),

      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // =====================================================
  // TOÀN BỘ TAG DÙNG CHO SELECT / OPTIONS
  // =====================================================

  async findAllOptions() {
    const tagOptions = await this.tagRepository.find({
      select: {
        tagId: true,
        name: true,
      },
      order: {
        tagId: 'DESC',
      },
    });

    return tagOptions.map((tag) => ({
      tag_id: tag.tagId,
      name: tag.name,
    }));
  }

  // =====================================================
  // CHI TIẾT
  // =====================================================

  async findOne(id: string) {
    const tag = await this.tagRepository.findOne({
      where: {
        tagId: id,
      },
    });

    if (!tag) {
      throw new NotFoundException(
        'Không tìm thấy thẻ bài viết',
      );
    }

    return tag;
  }

  // =====================================================
  // TẠO
  // =====================================================

  async create(dto: CreateTagDto) {
    const name = dto.name?.trim();

    if (!name) {
      this.throwValidationError(
        'name',
        'Tên thẻ không được để trống',
      );
    }

    await this.ensureNameAvailable(name);

    const tag = this.tagRepository.create({
      name,
      description: dto.description?.trim() || null,
    });

    try {
      const saved = await this.tagRepository.save(tag);

      return {
        tag_id: saved.tagId,
        name: saved.name,
        description: saved.description,
      };
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  // =====================================================
  // CẬP NHẬT
  // =====================================================

  async update(id: string, dto: UpdateTagDto) {
    const tag = await this.findOne(id);

    if (dto.name !== undefined) {
      const name = dto.name.trim();

      if (!name) {
        this.throwValidationError(
          'name',
          'Tên thẻ không được để trống',
        );
      }

      await this.ensureNameAvailable(name, id);

      tag.name = name;
    }

    if (dto.description !== undefined) {
      tag.description = dto.description?.trim() || null;
    }

    try {
      const saved = await this.tagRepository.save(tag);

      return {
        tag_id: saved.tagId,
        name: saved.name,
        description: saved.description,
      };
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  // =====================================================
  // XÓA
  // =====================================================

  async remove(id: string) {
    const tag = await this.findOne(id);

    try {
      await this.tagRepository.remove(tag);

      return {
        message: 'Xóa thẻ thành công',
        tag_id: id,
      };
    } catch (error) {
      const code = this.getDatabaseErrorCode(error);

      // PostgreSQL: foreign_key_violation
      if (code === '23503') {
        this.throwConflictError(
          'tag_id',
          'Không thể xóa thẻ đang được bài viết sử dụng',
        );
      }

      throw error;
    }
  }

  // =====================================================
  // KIỂM TRA TÊN ĐÃ TỒN TẠI
  // =====================================================

  private async ensureNameAvailable(
    name: string,
    excludeId?: string,
  ) {
    const qb = this.tagRepository
      .createQueryBuilder('tag')
      .where(
        'LOWER(tag.name) = LOWER(:name)',
        {
          name,
        },
      );

    if (excludeId) {
      qb.andWhere(
        'tag.tagId != :excludeId',
        {
          excludeId,
        },
      );
    }

    const existingTag = await qb.getOne();

    if (existingTag) {
      this.throwConflictError(
        'name',
        'Tên thẻ đã tồn tại',
      );
    }
  }

  // =====================================================
  // DASHBOARD STATS
  // =====================================================

  async getDashboardStats() {
    const total = await this.tagRepository.count();

    return {
      total,
    };
  }
}
