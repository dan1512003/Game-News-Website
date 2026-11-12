
import {
  Component,
  inject,
  OnInit,
  DestroyRef,
  computed,
  signal,
  PLATFORM_ID,
  TransferState,
  makeStateKey,
  PendingTasks,
  afterNextRender,
} from '@angular/core';

import {
  isPlatformBrowser,
} from '@angular/common';

import {
  ActivatedRoute,
} from '@angular/router';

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
  CategoryListResponse,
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
  categoryOperationFailure,
  clearCategoryMessages,
} from '../../../store/category/category.actions';

import * as CategorySelectors from '../../../store/category/category.selectors';

import {
  ApiPageError,
  getApiErrorStatus,
  isApiForbiddenError,
  toApiPageError,
} from '../../../shared/utils/api-error.util';

// ==========================================================
// TRANSFER STATE
// ==========================================================

type CategoryLoadError =
  ReturnType<typeof loadCategoriesFailure>['error'];

interface CategoryPageTransfer {
  result: CategoryListResponse | null;
  error: CategoryLoadError | null;
  loaded: boolean;
}

const CATEGORY_PAGE_TRANSFER_KEY =
  makeStateKey<CategoryPageTransfer>(
    'GAMEZONE_CATEGORY_PAGE_TRANSFER',
  );

// ==========================================================
// COMPONENT
// ==========================================================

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

  private readonly transferState = inject(TransferState);

  private readonly pendingTasks = inject(PendingTasks);

  private readonly route = inject(ActivatedRoute);

  // ==========================================================
  // PLATFORM
  // ==========================================================

  private readonly platformId = inject(PLATFORM_ID);

  private readonly isBrowser = isPlatformBrowser(
    this.platformId,
  );

  private readonly isServer = !this.isBrowser;

  // ==========================================================
  // SUCCESS MESSAGE STORAGE
  // ==========================================================

  private readonly CATEGORY_SUCCESS_STORAGE_KEY =
    'GAMEZONE_CATEGORY_SUCCESS_MESSAGE';

  private successMessageTimeout: number | null = null;

  // ==========================================================
  // CONSTRUCTOR
  // ==========================================================

  constructor() {
    if (this.isBrowser) {
      afterNextRender(() => {
        this.restoreFlashSuccessMessage();
      });
    }

    this.destroyRef.onDestroy(() => {
      if (this.successMessageTimeout !== null) {
        clearTimeout(this.successMessageTimeout);
        this.successMessageTimeout = null;
      }
    });
  }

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
  // CRUD REFRESH STATE
  // ==========================================================

  readonly refreshingAfterMutation = signal(false);

  readonly pendingSuccessMessage = signal<string | null>(null);

  readonly saveLoading = computed(
    () =>
      this.submitting() ||
      this.refreshingAfterMutation(),
  );

  readonly deleteLoading = computed(
    () =>
      !this.ssrReady() ||
      !this.hasLoadedCategories() ||
      this.loading() ||
      this.deleting() ||
      this.refreshingAfterMutation(),
  );


  readonly visibleSuccessMessage = computed(() => {
    if (this.refreshingAfterMutation()) {
      return null;
    }

    return this.pendingSuccessMessage();
  });

  // ==========================================================
  // SSR / TRANSFER STATE
  // ==========================================================

  readonly hasLoadedCategories = signal(false);

  readonly ssrReady = signal(false);

  readonly pageLoading = computed(
    () =>
      
      this.loading() ||
      !this.hasLoadedCategories(),
  );

  readonly showPageLoading = this.pageLoading;

  /**
   * Hiển thị loading bảng khi API đang tải trên browser.
   *
   * Không hiển thị loading bảng khi CRUD thành công
   * và chuẩn bị tải lại toàn bộ document.
   */
  readonly showTableLoading = computed(
    () =>
      this.isBrowser &&
      this.loading() &&
      this.categories().length ===0,
  );

  // ==========================================================
  // SSR REQUEST CONTROL
  // ==========================================================

  private releasePendingTask?: () => void;

  private initialRequestCompleted = false;

  private totalBeforeDelete: number | null = null;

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
      } else if (
        typeof fieldError.message === 'string'
      ) {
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

  /**
   * Chỉ đưa lỗi cấp trang ra ngoài modal.
   *
   * - 403: xử lý riêng.
   * - 400/409 có lỗi field: hiển thị tại input.
   * - Các lỗi còn lại: hiển thị pageError.
   */
  readonly pageError = computed<ApiPageError | null>(() => {
    const error = this.error();

    if (!error) {
      return null;
    }

    if (isApiForbiddenError(error)) {
      return null;
    }

    if (this.hasInlineFieldError()) {
      return null;
    }

    return toApiPageError(error);
  });

  clearError(): void {
    this.pendingSuccessMessage.set(null);

    this.dispatchBrowser(
      clearCategoryMessages(),
    );
  }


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
  // URL QUERY PARAMETERS
  // ==========================================================

  private initializeQueryFromUrl(): void {
    const params = this.route.snapshot.queryParamMap;

    const pageParam = Number(
      params.get('page') ?? 1,
    );

    this.page =
      Number.isInteger(pageParam) && pageParam > 0
        ? pageParam
        : 1;

    this.search =
      params.get('search')?.trim() ?? '';
  }

  private buildQuery(): {
    page: number;
    limit: number;
    search?: string;
  } {
    const keyword = this.search.trim();

    return {
      page: this.page,
      limit: this.PER_PAGE,
      ...(keyword ? { search: keyword } : {}),
    };
  }

  // ==========================================================
  // DOCUMENT NAVIGATION
  // ==========================================================

  /**
   * Tải lại toàn bộ document.
   *
   * Dùng cho:
   * - Phân trang.
   * - Tìm kiếm.
   * - Thêm danh mục thành công.
   * - Sửa danh mục thành công.
   * - Xóa danh mục thành công.
   */
  private navigateToPage(params: {
    page: number;
    search: string;
  }): void {
    if (!this.isBrowser) {
      return;
    }

    const query = new URLSearchParams();

    query.set(
      'page',
      String(params.page),
    );

    const keyword = params.search.trim();

    if (keyword) {
      query.set('search', keyword);
    }

    window.location.href =
      `${window.location.pathname}?${query.toString()}`;
  }

  // ==========================================================
  // INITIALIZE
  // ==========================================================

  ngOnInit(): void {
    this.initializeQueryFromUrl();

    if (this.isServer) {
      this.initializeServer();
      return;
    }

    this.initializeBrowser();
  }

  // ==========================================================
  // SERVER INITIALIZE
  // ==========================================================

  private initializeServer(): void {
    this.releasePendingTask =
      this.pendingTasks.add();

    this.destroyRef.onDestroy(() => {
      this.releasePendingTask?.();
      this.releasePendingTask = undefined;
    });

    this.actions$
      .pipe(
        ofType(loadCategoriesSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ result }) => {
        this.finishServerRequest({
          result,
          error: null,
          loaded: true,
        });
      });

    this.actions$
      .pipe(
        ofType(loadCategoriesFailure),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {
        this.finishServerRequest({
          result: null,
          error,
          loaded: true,
        });
      });

    this.store.dispatch(
      loadCategories({
        query: this.buildQuery(),
      }),
    );
  }

  // ==========================================================
  // COMPLETE SERVER REQUEST
  // ==========================================================

  private finishServerRequest(
    transfer: CategoryPageTransfer,
  ): void {
    if (this.initialRequestCompleted) {
      return;
    }

    this.initialRequestCompleted = true;

    this.transferState.set(
      CATEGORY_PAGE_TRANSFER_KEY,
      transfer,
    );

    this.hasLoadedCategories.set(true);

    this.ssrReady.set(true);

    this.releasePendingTask?.();

    this.releasePendingTask = undefined;
  }

  // ==========================================================
  // BROWSER INITIALIZE
  // ==========================================================

  private initializeBrowser(): void {
    this.initializeCrudListeners();

    if (
      this.transferState.hasKey(
        CATEGORY_PAGE_TRANSFER_KEY,
      )
    ) {
      this.restoreTransferState();
      return;
    }

    this.ssrReady.set(true);

    this.hasLoadedCategories.set(true);

    this.loadPage();
  }

  // ==========================================================
  // RESTORE TRANSFER STATE
  // ==========================================================

  private restoreTransferState(): void {
    const transfer = this.transferState.get(
      CATEGORY_PAGE_TRANSFER_KEY,
      {
        result: null,
        error: null,
        loaded: false,
      },
    );

    this.transferState.remove(
      CATEGORY_PAGE_TRANSFER_KEY,
    );

    if (transfer.loaded) {
      if (transfer.error) {
        this.store.dispatch(
          loadCategoriesFailure({
            error: transfer.error,
          }),
        );
      } else if (transfer.result) {
        this.store.dispatch(
          loadCategoriesSuccess({
            result: transfer.result,
          }),
        );
      }
    }

    this.hasLoadedCategories.set(true);

    this.ssrReady.set(true);
  }

  // ==========================================================
  // CRUD LISTENERS
  // ==========================================================

  private initializeCrudListeners(): void {
    /**
     * CREATE SUCCESS
     *
     * Thêm thành công:
     * - Lưu thông báo.
     * - Trở về trang 1.
     * - Xóa từ khóa tìm kiếm.
     * - Reload document.
     */
    this.actions$
      .pipe(
        ofType(createCategorySuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.startMutationRefresh(
          'Thêm danh mục thành công.',
        );

        this.navigateToPage({
          page: 1,
          search: '',
        });
      });

    /**
     * UPDATE SUCCESS
     *
     * Giữ nguyên trang hiện tại và từ khóa tìm kiếm.
     */
    this.actions$
      .pipe(
        ofType(updateCategorySuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.startMutationRefresh(
          'Cập nhật danh mục thành công.',
        );

        this.navigateToPage({
          page: this.page,
          search: this.search,
        });
      });

    /**
     * DELETE SUCCESS
     *
     * Điều chỉnh trang nếu vừa xóa bản ghi cuối
     * của trang cuối.
     */
    this.actions$
      .pipe(
        ofType(deleteCategorySuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.startMutationRefresh(
          'Xóa danh mục thành công.',
        );

        this.adjustPageAfterDelete();

        this.navigateToPage({
          page: this.page,
          search: this.search,
        });
      });

    // ========================================================
    // OPERATION FAILURE
    // ========================================================

    /**
     * CREATE / UPDATE / DELETE FAILURE
     *
     * 400/409 có lỗi field:
     * - Giữ modal mở.
     * - Hiển thị lỗi tại input.
     *
     * Lỗi cấp trang:
     * - Đóng modal.
     * - Đóng hộp thoại xóa.
     * - Giữ nguyên lỗi NgRx để pageError hiển thị.
     *
     * Không reload document khi API thất bại.
     */
    this.actions$
      .pipe(
        ofType(categoryOperationFailure),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        if (!this.isBrowser) {
          return;
        }

        this.refreshingAfterMutation.set(false);

  
        if (!this.pageError()) {
          return;
        }

     
        this.modal = 'closed';

        this.editItem = null;

        this.deleteItem = null;

        this.totalBeforeDelete = null;
      });
  }

  // ==========================================================
  // START MUTATION REFRESH
  // ==========================================================


  private startMutationRefresh(
    fallbackMessage: string,
  ): void {
    if (!this.isBrowser) {
      return;
    }

    const message =
      this.successMessage()?.trim() ||
      fallbackMessage;

    try {
      sessionStorage.setItem(
        this.CATEGORY_SUCCESS_STORAGE_KEY,
        message,
      );
    } catch {
 
    }

    this.pendingSuccessMessage.set(null);

    this.refreshingAfterMutation.set(true);
  }

  // ==========================================================
  // RESTORE SUCCESS MESSAGE
  // ==========================================================


  private restoreFlashSuccessMessage(): void {
    if (!this.isBrowser) {
      return;
    }

    try {
      const message = sessionStorage.getItem(
        this.CATEGORY_SUCCESS_STORAGE_KEY,
      );

      if (!message) {
        return;
      }

      sessionStorage.removeItem(
        this.CATEGORY_SUCCESS_STORAGE_KEY,
      );

      this.showFlashSuccessMessage(message);
    } catch {
   
    }
  }

  // ==========================================================
  // SHOW SUCCESS MESSAGE
  // ==========================================================

 
  private showFlashSuccessMessage(
    message: string,
  ): void {
    if (
      !this.isBrowser ||
      !message.trim()
    ) {
      return;
    }

    this.pendingSuccessMessage.set(message);

    if (this.successMessageTimeout !== null) {
      clearTimeout(this.successMessageTimeout);
    }

    this.successMessageTimeout = window.setTimeout(() => {
      this.pendingSuccessMessage.set(null);
      this.successMessageTimeout = null;
    }, 5000);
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
    return this.items;
  }

  // ==========================================================
  // PAGINATION DATA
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

  if (total <= 0) {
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
      total,
    ];
  }

  if (current >= total - 2) {
    return [
      1,
      'dots',
      total - 3,
      total - 2,
      total - 1,
      total,
    ];
  }

  return [
    1,
    'dots',
    current - 1,
    current,
    current + 1,
    'dots',
    total,
  ];
}
  // ==========================================================
  // CHANGE PAGE
  // ==========================================================

  changePage(page: number): void {
    if (
      page < 1 ||
      page > this.totalPages ||
      page === this.page
    ) {
      return;
    }

    this.navigateToPage({
      page,
      search: this.search,
    });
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
        query: this.buildQuery(),
      }),
    );
  }

  // ==========================================================
  // ADJUST PAGE AFTER DELETE
  // ==========================================================

  private adjustPageAfterDelete(): void {
   
    const currentTotal =
      this.totalBeforeDelete ?? this.total;

    const remainingTotal = Math.max(
      0,
      currentTotal - 1,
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

    this.totalBeforeDelete = null;
  }

  // ==========================================================
  // SEARCH
  // ==========================================================

  applySearch(): void {
    if (!this.isBrowser) {
      return;
    }

    this.navigateToPage({
      page: 1,
      search: this.search,
    });
  }

  clearSearch(): void {
    if (!this.isBrowser) {
      return;
    }

    this.navigateToPage({
      page: 1,
      search: '',
    });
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
    if (
      !this.isBrowser ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.pendingSuccessMessage.set(null);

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
    if (
      !this.isBrowser ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.pendingSuccessMessage.set(null);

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
      this.saveLoading()
    ) {
      return;
    }

    const name = this.form.name.trim();

    if (!name) {
      return;
    }

    const description =
      this.form.description.trim() || null;

    this.pendingSuccessMessage.set(null);

    this.dispatchBrowser(
      clearCategoryMessages(),
    );

    // ========================================================
    // CREATE
    // ========================================================

    if (this.modal === 'add') {
      const dto: CreateCategoryDto = {
        name,
        description,
      };

      this.dispatchBrowser(
        createCategory({ dto }),
      );

      return;
    }

    // ========================================================
    // UPDATE
    // ========================================================

    if (
      this.modal === 'edit' &&
      this.editItem
    ) {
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
      this.saveLoading()
    ) {
      return;
    }

    this.modal = 'closed';

    this.editItem = null;

    this.form = {
      name: '',
      description: '',
    };

    this.pendingSuccessMessage.set(null);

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
    if (
      !this.isBrowser ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.pendingSuccessMessage.set(null);

    this.dispatchBrowser(
      clearCategoryMessages(),
    );

    this.deleteItem = item;
  }

  cancelDelete(): void {
    if (
      !this.isBrowser ||
      this.deleteLoading()
    ) {
      return;
    }

    this.deleteItem = null;

    this.pendingSuccessMessage.set(null);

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
      this.deleteLoading()
    ) {
      return;
    }

    this.pendingSuccessMessage.set(null);

    // Lưu tổng số bản ghi trước khi xóa.
    this.totalBeforeDelete = this.total;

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
