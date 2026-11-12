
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

import {
  Store,
  Action,
} from '@ngrx/store';

import {
  Actions,
  ofType,
} from '@ngrx/effects';

import {
  takeUntilDestroyed,
} from '@angular/core/rxjs-interop';

import type { AppState } from '../../../app.state';

import type {
  Tag as TagModel,
  CreateTagDto,
  UpdateTagDto,
} from '../../../store/tag/models/tag.model';

import {
  loadTags,
  loadTagsSuccess,
  loadTagsFailure,

  createTag,
  createTagSuccess,

  updateTag,
  updateTagSuccess,
  updateTagFailure,

  deleteTag,
  deleteTagSuccess,
  deleteTagFailure,

  clearTagMessages,
} from '../../../store/tag/tag.actions';

import * as TagSelectors from '../../../store/tag/tag.selectors';

import {
  ApiPageError,
  getApiErrorStatus,
  isApiForbiddenError,
  toApiPageError,
} from '../../../shared/utils/api-error.util';

// ==========================================================
// TRANSFER STATE
// ==========================================================

type TagLoadResponse =
  ReturnType<typeof loadTagsSuccess>['response'];

type TagLoadError =
  ReturnType<typeof loadTagsFailure>['error'];

interface TagPageTransfer {
  response: TagLoadResponse | null;
  error: TagLoadError | null;
  loaded: boolean;
}

const TAG_PAGE_TRANSFER_KEY =
  makeStateKey<TagPageTransfer>(
    'GAMEZONE_TAG_PAGE_TRANSFER',
  );

// ==========================================================
// COMPONENT
// ==========================================================

@Component({
  selector: 'app-tag',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './tag.html',
  styleUrl: './tag.css',
})
export class Tag implements OnInit {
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

  // ==========================================================
  // DOCUMENT REFRESH STATE
  // ==========================================================

  /**
   * Chỉ bật khi CRUD thành công và chuẩn bị
   * chuyển sang document mới.
   */
  readonly refreshingAfterMutation = signal(false);

  // ==========================================================
  // SUCCESS MESSAGE STORAGE
  // ==========================================================

  private readonly SUCCESS_STORAGE_KEY =
    'GAMEZONE_TAG_SUCCESS_MESSAGE';


  readonly flashSuccessMessage = signal<string | null>(
    null,
  );
  private successMessageTimeout: number | null = null;


  readonly displayedSuccessMessage = computed(
    () => this.flashSuccessMessage(),
  );

  constructor() {
    if (this.isBrowser) {
      afterNextRender(() => {
        this.restoreFlashSuccessMessage();
      });
    }

    this.destroyRef.onDestroy(() => {
      this.clearSuccessMessageTimeout();
    });
  }

  // ==========================================================
  // SUCCESS MESSAGE TIMER
  // ==========================================================

  private clearSuccessMessageTimeout(): void {
    if (
      !this.isBrowser ||
      this.successMessageTimeout === null
    ) {
      return;
    }

    window.clearTimeout(
      this.successMessageTimeout,
    );

    this.successMessageTimeout = null;
  }

  /**
   * Hiển thị thông báo và tự ẩn sau 5 giây.
   */
  private showFlashSuccessMessage(
    message: string,
  ): void {
    if (
      !this.isBrowser ||
      !message.trim()
    ) {
      return;
    }

    this.clearSuccessMessageTimeout();

    this.flashSuccessMessage.set(message);

    this.successMessageTimeout = window.setTimeout(
      () => {
        this.flashSuccessMessage.set(null);

        this.successMessageTimeout = null;
      },
      5000,
    );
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
        this.SUCCESS_STORAGE_KEY,
      );

      if (!message) {
        return;
      }

      sessionStorage.removeItem(
        this.SUCCESS_STORAGE_KEY,
      );

      this.showFlashSuccessMessage(message);
    } catch {
      this.flashSuccessMessage.set(null);
    }
  }

  /**
   * Lưu thông báo thành công trước khi tải lại document.
   */
  private saveFlashSuccessMessage(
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
        this.SUCCESS_STORAGE_KEY,
        message,
      );
    } catch {
      // Không làm gián đoạn document navigation.
    }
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

  readonly tags = this.store.selectSignal(
    TagSelectors.selectAllTags,
  );

  readonly meta = this.store.selectSignal(
    TagSelectors.selectTagMeta,
  );

  readonly loading = this.store.selectSignal(
    TagSelectors.selectTagLoading,
  );

  readonly submitting = this.store.selectSignal(
    TagSelectors.selectTagSubmitting,
  );

  readonly deleting = this.store.selectSignal(
    TagSelectors.selectTagDeleting,
  );

  readonly error = this.store.selectSignal(
    TagSelectors.selectTagError,
  );

  readonly successMessage = this.store.selectSignal(
    TagSelectors.selectTagSuccessMessage,
  );

  // ==========================================================
  // SSR / TRANSFER STATE
  // ==========================================================

  readonly hasLoadedTags = signal(false);

  readonly ssrReady = signal(false);

  readonly pageLoading = computed(
    () =>
   
      this.loading() ||
      !this.hasLoadedTags(),
  );

  readonly showPageLoading = this.pageLoading;

  readonly showTableLoading = computed(
    () =>
      this.loading() &&
      this.tags().length === 0,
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

    if (
      nested &&
      typeof nested === 'object'
    ) {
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

    if (
      status !== 400 &&
      status !== 409
    ) {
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

      if (
        !['name', 'description'].includes(field)
      ) {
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

  readonly forbiddenError = computed(
    () => isApiForbiddenError(this.error()),
  );

  readonly pageError = computed<ApiPageError | null>(
    () => {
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
    },
  );

  clearError(): void {
    this.flashSuccessMessage.set(null);

    this.clearSuccessMessageTimeout();

    this.dispatchBrowser(
      clearTagMessages(),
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

  editItem: TagModel | null = null;

  deleteItem: TagModel | null = null;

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
      ...(keyword
        ? { search: keyword }
        : {}),
    };
  }

  // ==========================================================
  // DOCUMENT NAVIGATION
  // ==========================================================

  private getPageUrl(page: number): string {
    const query = new URLSearchParams();

    query.set(
      'page',
      String(page),
    );

    const keyword = this.search.trim();

    if (keyword) {
      query.set('search', keyword);
    }

    return `/admin/tags?${query.toString()}`;
  }

  /**
   * Tải lại toàn bộ document.
   */
  private navigateToPage(page: number): void {
    if (!this.isBrowser) {
      return;
    }

    window.location.href = this.getPageUrl(page);
  }

  /**
   * Chỉ được gọi sau khi CRUD thành công.
   */
  private reloadDocumentAfterMutation(
    fallbackMessage: string,
  ): void {
    if (!this.isBrowser) {
      return;
    }

    this.refreshingAfterMutation.set(true);

    this.saveFlashSuccessMessage(
      fallbackMessage,
    );

    window.requestAnimationFrame(() => {
      this.navigateToPage(this.page);
    });
  }

  // ==========================================================
  // INITIALIZE
  // ==========================================================

  ngOnInit(): void {
    this.initializeQueryFromUrl();

    if (this.isBrowser) {
      this.initializeBrowser();

      return;
    }

    this.initializeServer();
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
        ofType(loadTagsSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ response }) => {
        this.finishServerRequest({
          response,
          error: null,
          loaded: true,
        });
      });

    this.actions$
      .pipe(
        ofType(loadTagsFailure),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {
        this.finishServerRequest({
          response: null,
          error,
          loaded: true,
        });
      });

    this.store.dispatch(
      loadTags({
        query: this.buildQuery(),
      }),
    );
  }

  // ==========================================================
  // COMPLETE SERVER REQUEST
  // ==========================================================

  private finishServerRequest(
    transfer: TagPageTransfer,
  ): void {
    if (this.initialRequestCompleted) {
      return;
    }

    this.initialRequestCompleted = true;

    this.transferState.set(
      TAG_PAGE_TRANSFER_KEY,
      transfer,
    );

    this.hasLoadedTags.set(true);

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
        TAG_PAGE_TRANSFER_KEY,
      )
    ) {
      this.restoreTransferState();

      return;
    }

    this.ssrReady.set(true);

    this.hasLoadedTags.set(true);

    this.loadPage();
  }

  // ==========================================================
  // RESTORE TRANSFER STATE
  // ==========================================================

  private restoreTransferState(): void {
    const transfer = this.transferState.get(
      TAG_PAGE_TRANSFER_KEY,
      {
        response: null,
        error: null,
        loaded: false,
      },
    );

    this.transferState.remove(
      TAG_PAGE_TRANSFER_KEY,
    );

    if (transfer.loaded) {
      if (transfer.error) {
        this.store.dispatch(
          loadTagsFailure({
            error: transfer.error,
          }),
        );
      } else if (transfer.response) {
        this.store.dispatch(
          loadTagsSuccess({
            response: transfer.response,
          }),
        );
      }
    }

    this.hasLoadedTags.set(true);

    this.ssrReady.set(true);
  }

  // ==========================================================
  // CRUD LISTENERS
  // ==========================================================

  private initializeCrudListeners(): void {
    // ========================================================
    // CREATE SUCCESS
    // ========================================================

    this.actions$
      .pipe(
        ofType(createTagSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.page = 1;

        this.search = '';

        this.reloadDocumentAfterMutation(
          'Thêm thẻ thành công.',
        );
      });

    // ========================================================
    // UPDATE SUCCESS
    // ========================================================

    this.actions$
      .pipe(
        ofType(updateTagSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.reloadDocumentAfterMutation(
          'Cập nhật thẻ thành công.',
        );
      });

    // ========================================================
    // DELETE SUCCESS
    // ========================================================

    this.actions$
      .pipe(
        ofType(deleteTagSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.adjustPageAfterDelete();

        this.reloadDocumentAfterMutation(
          'Xóa thẻ thành công.',
        );
      });

    // ========================================================
    // UPDATE / DELETE FAILURE
    // ========================================================

    /**
     * API cập nhật hoặc xóa thất bại:
     *
     * - Không reload document.
     * - Không lưu success message.
     * - Tắt trạng thái refreshing.
     * - Đóng modal tương ứng.
     * - Giữ nguyên lỗi trong NgRx để pageError hiển thị.
     */
    this.actions$
      .pipe(
        ofType(
          updateTagFailure,
          deleteTagFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((action) => {
        if (!this.isBrowser) {
          return;
        }

        this.refreshingAfterMutation.set(false);

        // UPDATE FAILURE
        if (action.type === updateTagFailure.type) {
          this.modal = 'closed';

          this.editItem = null;
        }

        // DELETE FAILURE
        if (action.type === deleteTagFailure.type) {
          this.deleteItem = null;

          this.totalBeforeDelete = null;
        }
      });
  }

  // ==========================================================
  // DATA
  // ==========================================================

  get items(): TagModel[] {
    return this.tags();
  }

  get filtered(): TagModel[] {
    return this.items;
  }

  get paged(): TagModel[] {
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

    this.navigateToPage(page);
  }

  // ==========================================================
  // LOAD TAGS
  // ==========================================================

  loadPage(): void {
    if (!this.isBrowser) {
      return;
    }

    this.dispatchBrowser(
      loadTags({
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

  onSearchChange(value: string): void {
    this.search = value;

    if (!this.isBrowser) {
      return;
    }

    this.page = 1;

    this.loadPage();
  }

  applySearch(): void {
    if (!this.isBrowser) {
      return;
    }

    this.navigateToPage(1);
  }

  clearSearch(): void {
    if (!this.isBrowser) {
      return;
    }

    this.search = '';

    this.navigateToPage(1);
  }

  // ==========================================================
  // FORM INPUT CHANGE
  // ==========================================================

  onNameChange(value: string): void {
    this.form.name = value;

    if (
      this.isBrowser &&
      this.error()
    ) {
      this.dispatchBrowser(
        clearTagMessages(),
      );
    }
  }

  onDescriptionChange(value: string): void {
    this.form.description = value;

    if (
      this.isBrowser &&
      this.error()
    ) {
      this.dispatchBrowser(
        clearTagMessages(),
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

    this.flashSuccessMessage.set(null);

    this.clearSuccessMessageTimeout();

    this.dispatchBrowser(
      clearTagMessages(),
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

  openEdit(item: TagModel): void {
    if (
      !this.isBrowser ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.flashSuccessMessage.set(null);

    this.clearSuccessMessageTimeout();

    this.dispatchBrowser(
      clearTagMessages(),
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
      this.submitting() ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    const name = this.form.name.trim();

    if (!name) {
      return;
    }

    const description =
      this.form.description.trim() || null;

    this.flashSuccessMessage.set(null);

    this.clearSuccessMessageTimeout();

    this.dispatchBrowser(
      clearTagMessages(),
    );

    // ========================================================
    // CREATE
    // ========================================================

    if (this.modal === 'add') {
      const dto: CreateTagDto = {
        name,
        description,
      };

      this.dispatchBrowser(
        createTag({
          dto,
        }),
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
      const dto: UpdateTagDto = {
        name,
        description,
      };

      this.dispatchBrowser(
        updateTag({
          id: String(this.editItem.tag_id),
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
      this.submitting() ||
      this.refreshingAfterMutation()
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
      clearTagMessages(),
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

  openDelete(item: TagModel): void {
    if (
      !this.isBrowser ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.flashSuccessMessage.set(null);

    this.clearSuccessMessageTimeout();

    this.dispatchBrowser(
      clearTagMessages(),
    );

    this.deleteItem = item;
  }

  cancelDelete(): void {
    if (
      !this.isBrowser ||
      this.deleting() ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.deleteItem = null;

    this.dispatchBrowser(
      clearTagMessages(),
    );
  }

  closeDelete(): void {
    this.cancelDelete();
  }

  confirmDelete(): void {
    if (
      !this.isBrowser ||
      !this.deleteItem ||
      this.deleting() ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.flashSuccessMessage.set(null);

    this.clearSuccessMessageTimeout();

    this.totalBeforeDelete = this.total;

    this.dispatchBrowser(
      deleteTag({
        id: String(this.deleteItem.tag_id),
      }),
    );
  }

  // ==========================================================
  // FORBIDDEN MODAL
  // ==========================================================

  closeForbiddenError(): void {
    this.dispatchBrowser(
      clearTagMessages(),
    );
  }
}
