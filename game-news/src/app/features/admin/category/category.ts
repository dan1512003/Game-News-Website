
import {
  Component,
  inject,
  OnInit,
  DestroyRef,
  computed,
  signal,
  PLATFORM_ID,
} from '@angular/core';

import {
  isPlatformBrowser,
} from '@angular/common';

import { FormsModule } from '@angular/forms';

import { Store, Action } from '@ngrx/store';

import {
  Actions,
  ofType,
} from '@ngrx/effects';

import {
  takeUntilDestroyed,
} from '@angular/core/rxjs-interop';

import type { AppState } from '../../../app.state';

import type {
  Category as CategoryModel,
  CreateCategoryDto,
  UpdateCategoryDto,
} from '../../../store/category/models/category.model';

import {
  loadCategories,
  loadCategoriesSuccess,
  loadCategoriesFailure,
  createCategory,
  createCategorySuccess,
  updateCategory,
  updateCategorySuccess,
  deleteCategory,
  deleteCategorySuccess,
  clearCategoryMessages,
} from '../../../store/category/category.actions';

import * as CategorySelectors from '../../../store/category/category.selectors';

import {
  ApiPageError,
  getApiErrorStatus,
  isApiForbiddenError,
  toApiPageError,
} from '../../../shared/utils/api-error.util';

@Component({
  selector: 'app-category',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './category.html',
  styleUrl: './category.css',
})
export class Category implements OnInit {
  private readonly store = inject(Store<AppState>);

  private readonly actions$ = inject(Actions);

  private readonly destroyRef = inject(DestroyRef);

  // ==========================================================
  // PLATFORM
  // ==========================================================

  private readonly platformId = inject(PLATFORM_ID);

  private readonly isBrowser = isPlatformBrowser(
    this.platformId,
  );

  // ==========================================================
  // BROWSER ONLY DISPATCH
  // ==========================================================

  private dispatchBrowser(action: Action): void {
    if (!this.isBrowser) {
      return;
    }

    this.store.dispatch(action);
  }

  // ==========================================================
  // STORE
  // ==========================================================

  readonly categories = this.store.selectSignal(
    CategorySelectors.selectCategories,
  );

  readonly meta = this.store.selectSignal(
    CategorySelectors.selectCategoryMeta,
  );

  readonly loading = this.store.selectSignal(
    CategorySelectors.selectCategoryLoading,
  );

  readonly submitting = this.store.selectSignal(
    CategorySelectors.selectCategorySubmitting,
  );

  readonly deleting = this.store.selectSignal(
    CategorySelectors.selectCategoryDeleting,
  );

  readonly error = this.store.selectSignal(
    CategorySelectors.selectCategoryError,
  );

  readonly successMessage = this.store.selectSignal(
    CategorySelectors.selectCategorySuccessMessage,
  );

  // ==========================================================
  // PAGE LOADING
  // ==========================================================

  readonly hasLoadedCategories = signal(false);

  readonly pageLoading = computed(
    () => !this.hasLoadedCategories(),
  );

  // ==========================================================
  // ERROR HANDLING
  // ==========================================================

  private getErrorPayload(
    error: unknown,
  ): Record<string, unknown> | null {
    if (!error || typeof error !== 'object') {
      return null;
    }

    const root = error as Record<string, unknown>;

    const nested = root['error'];

    if (nested && typeof nested === 'object') {
      return nested as Record<string, unknown>;
    }

    return root;
  }

  private getFieldErrors(): Record<string, string> {
    const error = this.error();

    if (!error) {
      return {};
    }

    const status = getApiErrorStatus(error);

    if (status !== 400 && status !== 409) {
      return {};
    }

    const payload = this.getErrorPayload(error);

    const errors = payload?.['errors'];

    if (!Array.isArray(errors)) {
      return {};
    }

    const result: Record<string, string> = {};

    for (const item of errors) {
      if (!item || typeof item !== 'object') {
        continue;
      }

      const fieldError = item as {
        field?: unknown;
        messages?: unknown;
        message?: unknown;
      };

      if (typeof fieldError.field !== 'string') {
        continue;
      }

      const field = fieldError.field;

      if (!['name', 'description'].includes(field)) {
        continue;
      }

      let message = '';

      if (Array.isArray(fieldError.messages)) {
        message = fieldError.messages
          .filter(
            (value): value is string =>
              typeof value === 'string',
          )
          .join(', ');
      } else if (typeof fieldError.message === 'string') {
        message = fieldError.message;
      }

      if (message) {
        result[field] = message;
      }
    }

    return result;
  }

  readonly fieldErrors = computed(
    () => this.getFieldErrors(),
  );

  fieldError(field: string): string | null {
    return this.fieldErrors()[field] ?? null;
  }

  private hasInlineFieldError(): boolean {
    return Object.keys(this.fieldErrors()).length > 0;
  }

  readonly forbiddenError = computed(() =>
    isApiForbiddenError(this.error()),
  );

  readonly pageError = computed<ApiPageError | null>(() => {
    const error = this.error();

    if (!error) {
      return null;
    }

    // 403 sử dụng modal riêng
    if (isApiForbiddenError(error)) {
      return null;
    }

    // Lỗi validation hiển thị ngay tại input
    if (this.hasInlineFieldError()) {
      return null;
    }

    return toApiPageError(error);
  });

  clearError(): void {
    this.dispatchBrowser(
      clearCategoryMessages(),
    );
  }

  // ==========================================================
  // SEARCH
  // ==========================================================

  search = '';

  // ==========================================================
  // PAGINATION
  // ==========================================================

  readonly PER_PAGE = 1;

  page = 1;

  // ==========================================================
  // MODAL
  // ==========================================================

  modal: 'closed' | 'add' | 'edit' = 'closed';

  editItem: CategoryModel | null = null;

  deleteItem: CategoryModel | null = null;

  // ==========================================================
  // FORM
  // ==========================================================

  form: {
    name: string;
    description: string;
  } = {
    name: '',
    description: '',
  };

  // ==========================================================
  // INITIALIZE
  // ==========================================================

  ngOnInit(): void {
    // SSR không dispatch hoặc đăng ký theo dõi actions
    if (!this.isBrowser) {
      return;
    }

    // Tải danh sách lần đầu trên Browser
    this.loadPage();

    // --------------------------------------------------------
    // THEO DÕI LẦN TẢI DANH SÁCH ĐẦU TIÊN
    // --------------------------------------------------------

    this.actions$
      .pipe(
        ofType(
          loadCategoriesSuccess,
          loadCategoriesFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.hasLoadedCategories.set(true);
      });

    // --------------------------------------------------------
    // THÊM VÀ SỬA THÀNH CÔNG
    // --------------------------------------------------------

    this.actions$
      .pipe(
        ofType(
          createCategorySuccess,
          updateCategorySuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.closeModal();
        this.reloadCurrentPage();
      });

    // --------------------------------------------------------
    // XÓA THÀNH CÔNG
    // --------------------------------------------------------

    this.actions$
      .pipe(
        ofType(deleteCategorySuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.adjustPageAfterDelete();
        this.closeDelete();
        this.reloadCurrentPage();
      });
  }

  // ==========================================================
  // DATA
  // ==========================================================

  get items(): CategoryModel[] {
    return this.categories();
  }

  get filtered(): CategoryModel[] {
    return this.items;
  }

  get paged(): CategoryModel[] {
    // API đã phân trang.
    return this.items;
  }

  // ==========================================================
  // PAGINATION
  // ==========================================================

  get total(): number {
    return this.meta().total;
  }

  get totalPages(): number {
    return this.meta().totalPages;
  }

  get recordStart(): number {
    if (this.total === 0) {
      return 0;
    }

    return (this.page - 1) * this.PER_PAGE + 1;
  }

  get recordEnd(): number {
    return Math.min(
      this.page * this.PER_PAGE,
      this.total,
    );
  }

  get paginationItems(): (number | 'dots')[] {
    const total = this.totalPages;
    const current = this.page;

    if (total === 0) {
      return [];
    }

    if (total <= 6) {
      return Array.from(
        { length: total },
        (_, index) => index + 1,
      );
    }

    if (current <= 3) {
      return [
        1,
        2,
        3,
        4,
        'dots',
        total - 1,
        total,
      ];
    }

    if (current >= total - 2) {
      return [
        1,
        2,
        'dots',
        total - 3,
        total - 2,
        total - 1,
        total,
      ];
    }

    return [
      1,
      2,
      'dots',
      current - 1,
      current,
      'dots',
      total - 1,
      total,
    ];
  }

  changePage(page: number): void {
    if (
      page < 1 ||
      page > this.totalPages ||
      page === this.page
    ) {
      return;
    }

    this.page = page;
    this.loadPage();
  }

  // ==========================================================
  // LOAD CATEGORIES
  // ==========================================================

  loadPage(): void {
    if (!this.isBrowser) {
      return;
    }

    this.dispatchBrowser(
      loadCategories({
        query: {
          page: this.page,
          limit: this.PER_PAGE,
          ...(this.search.trim()
            ? { search: this.search.trim() }
            : {}),
        },
      }),
    );
  }

  // ==========================================================
  // RELOAD AFTER CRUD SUCCESS
  // ==========================================================

  private reloadCurrentPage(): void {
    if (!this.isBrowser) {
      return;
    }

    this.loadPage();
  }

  private adjustPageAfterDelete(): void {
    const remainingTotal = Math.max(
      0,
      this.total - 1,
    );

    const lastValidPage = Math.max(
      1,
      Math.ceil(
        remainingTotal / this.PER_PAGE,
      ),
    );

    if (this.page > lastValidPage) {
      this.page = lastValidPage;
    }
  }

  // ==========================================================
  // SEARCH
  // ==========================================================

  onSearchChange(): void {
    if (!this.isBrowser) {
      return;
    }

    this.page = 1;
    this.loadPage();
  }

  clearSearch(): void {
    if (!this.isBrowser) {
      return;
    }

    this.search = '';
    this.page = 1;
    this.loadPage();
  }

  // ==========================================================
  // FORM INPUT CHANGE
  // ==========================================================

  onNameChange(value: string): void {
    this.form.name = value;

    if (this.isBrowser && this.error()) {
      this.dispatchBrowser(
        clearCategoryMessages(),
      );
    }
  }

  onDescriptionChange(value: string): void {
    this.form.description = value;

    if (this.isBrowser && this.error()) {
      this.dispatchBrowser(
        clearCategoryMessages(),
      );
    }
  }

  // ==========================================================
  // ADD
  // ==========================================================

  openAdd(): void {
    if (!this.isBrowser) {
      return;
    }

    this.dispatchBrowser(
      clearCategoryMessages(),
    );

    this.form = {
      name: '',
      description: '',
    };

    this.editItem = null;
    this.modal = 'add';
  }

  // ==========================================================
  // EDIT
  // ==========================================================

  openEdit(item: CategoryModel): void {
    if (!this.isBrowser) {
      return;
    }

    this.dispatchBrowser(
      clearCategoryMessages(),
    );

    this.editItem = item;

    this.form = {
      name: item.name,
      description: item.description ?? '',
    };

    this.modal = 'edit';
  }

  // ==========================================================
  // SAVE
  // ==========================================================

  save(): void {
    if (
      !this.isBrowser ||
      this.submitting()
    ) {
      return;
    }

    const name = this.form.name.trim();

    if (!name) {
      return;
    }

    const description =
      this.form.description.trim() || null;

    // Xóa lỗi cũ trước khi gửi request mới.
    this.dispatchBrowser(
      clearCategoryMessages(),
    );

    if (this.modal === 'add') {
      const dto: CreateCategoryDto = {
        name,
        description,
      };

      this.page = 1;

      this.dispatchBrowser(
        createCategory({ dto }),
      );

      return;
    }

    if (this.modal === 'edit' && this.editItem) {
      const dto: UpdateCategoryDto = {
        name,
        description,
      };

      this.dispatchBrowser(
        updateCategory({
          id: this.editItem.category_id,
          dto,
        }),
      );
    }
  }

  // ==========================================================
  // CLOSE MODAL
  // ==========================================================

  closeModal(): void {
    if (
      !this.isBrowser ||
      this.submitting()
    ) {
      return;
    }

    this.modal = 'closed';
    this.editItem = null;

    this.form = {
      name: '',
      description: '',
    };

    this.dispatchBrowser(
      clearCategoryMessages(),
    );
  }

  closeOnOverlay(event: MouseEvent): void {
    if (
      !this.isBrowser ||
      event.target !== event.currentTarget
    ) {
      return;
    }

    this.closeModal();
  }

  // ==========================================================
  // DELETE
  // ==========================================================

  openDelete(item: CategoryModel): void {
    if (!this.isBrowser) {
      return;
    }

    this.dispatchBrowser(
      clearCategoryMessages(),
    );

    this.deleteItem = item;
  }

  cancelDelete(): void {
    if (
      !this.isBrowser ||
      this.deleting()
    ) {
      return;
    }

    this.deleteItem = null;

    this.dispatchBrowser(
      clearCategoryMessages(),
    );
  }

  closeDelete(): void {
    this.cancelDelete();
  }

  confirmDelete(): void {
    if (
      !this.isBrowser ||
      !this.deleteItem ||
      this.deleting()
    ) {
      return;
    }

    this.dispatchBrowser(
      deleteCategory({
        id: this.deleteItem.category_id,
      }),
    );
  }

  // ==========================================================
  // FORBIDDEN MODAL
  // ==========================================================

  closeForbiddenError(): void {
    this.dispatchBrowser(
      clearCategoryMessages(),
    );
  }
}
