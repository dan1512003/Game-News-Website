
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { CategoryEntity } from './entities/category.entity/category.entity.js';
import { CreateCategoryDto } from './dto/create-category.dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto/update-category.dto.js';
import { QueryCategoryDto } from './dto/query-category.dto/query-category.dto.js';

import { NewsEntity } from '../news/entities/news.entity/news.entity.js';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(CategoryEntity)
    private readonly categoryRepository: Repository<CategoryEntity>,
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
        'Tên danh mục đã tồn tại',
      );
    }

    throw error;
  }

  // =====================================================
  // DANH SÁCH + TÌM KIẾM + PHÂN TRANG + ĐẾM BÀI VIẾT
  // =====================================================

  async findAll(query: QueryCategoryDto) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.max(1, query.limit ?? 5);
    const search = query.search?.trim();

    const qb = this.categoryRepository
      .createQueryBuilder('category')
      .addSelect(
        (subQuery) =>
          subQuery
            .select('COUNT(*)')
            .from(NewsEntity, 'news')
            .where(
              'news.category_id = category.category_id',
            ),
        'news_count',
      )
      .orderBy('category.categoryId', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (search) {
      qb.andWhere(
        'category.name ILIKE :search',
        {
          search: `%${search}%`,
        },
      );
    }

    const countQb = this.categoryRepository
      .createQueryBuilder('category');

    if (search) {
      countQb.where(
        'category.name ILIKE :search',
        {
          search: `%${search}%`,
        },
      );
    }

    const [result, total] = await Promise.all([
      qb.getRawAndEntities(),
      countQb.getCount(),
    ]);

    const { entities, raw } = result;

    return {
      items: entities.map(
        (category: CategoryEntity, index: number) => ({
          category_id: category.categoryId,
          name: category.name,
          description: category.description,
          news_count: Number(
            raw[index]?.news_count ?? 0,
          ),
        }),
      ),

      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // =====================================================
  // TOÀN BỘ CATEGORY DÙNG CHO SELECT / OPTIONS
  // =====================================================

  async findAllOptions() {
    const categoryOptions = await this.categoryRepository.find({
      select: {
        categoryId: true,
        name: true,
      },
      order: {
        categoryId: 'DESC',
      },
    });

    return categoryOptions.map((category) => ({
      category_id: category.categoryId,
      name: category.name,
    }));
  }

  // =====================================================
  // CHI TIẾT
  // =====================================================

  async findOne(id: string) {
    const category = await this.categoryRepository.findOne({
      where: {
        categoryId: id,
      },
    });

    if (!category) {
      throw new NotFoundException(
        'Không tìm thấy danh mục',
      );
    }

    return category;
  }

  // =====================================================
  // TẠO MỚI
  // =====================================================

  async create(dto: CreateCategoryDto) {
    const name = dto.name?.trim();

    if (!name) {
      this.throwValidationError(
        'name',
        'Tên danh mục không được để trống',
      );
    }

    await this.ensureNameAvailable(name);

    const category = this.categoryRepository.create({
      name,
      description: dto.description?.trim() || null,
    });

    try {
      const saved = await this.categoryRepository.save(category);

      return {
        category_id: saved.categoryId,
        name: saved.name,
        description: saved.description,
        news_count: 0,
      };
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  // =====================================================
  // CẬP NHẬT
  // =====================================================

  async update(id: string, dto: UpdateCategoryDto) {
    const category = await this.findOne(id);

    if (dto.name !== undefined) {
      const name = dto.name.trim();

      if (!name) {
        this.throwValidationError(
          'name',
          'Tên danh mục không được để trống',
        );
      }

      await this.ensureNameAvailable(name, id);

      category.name = name;
    }

    if (dto.description !== undefined) {
      category.description = dto.description?.trim() || null;
    }

    try {
      const saved = await this.categoryRepository.save(category);

      return {
        category_id: saved.categoryId,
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
    const category = await this.findOne(id);

    try {
      await this.categoryRepository.remove(category);

      return {
        message: 'Xóa danh mục thành công',
        category_id: id,
      };
    } catch (error) {
      const code = this.getDatabaseErrorCode(error);

      // PostgreSQL: foreign_key_violation
      if (code === '23503') {
        this.throwConflictError(
          'category_id',
          'Không thể xóa danh mục đang được bài viết sử dụng',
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
    const qb = this.categoryRepository
      .createQueryBuilder('category')
      .where(
        'LOWER(category.name) = LOWER(:name)',
        {
          name,
        },
      );

    if (excludeId) {
      qb.andWhere(
        'category.categoryId != :excludeId',
        {
          excludeId,
        },
      );
    }

    const existingCategory = await qb.getOne();

    if (existingCategory) {
      this.throwConflictError(
        'name',
        'Tên danh mục đã tồn tại',
      );
    }
  }

  // =====================================================
  // DASHBOARD STATS
  // =====================================================

  async getDashboardStats() {
    const total = await this.categoryRepository.count();

    return {
      total,
    };
  }
}
