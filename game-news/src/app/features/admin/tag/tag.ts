import {
  Component,
  inject,
  OnInit,
  DestroyRef,
  computed,
  signal,
  PLATFORM_ID,
} from '@angular/core';

import { isPlatformBrowser } from '@angular/common';

import { FormsModule } from '@angular/forms';
import { Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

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
  deleteTag,
  deleteTagSuccess,
  clearTagMessages,
} from '../../../store/tag/tag.actions';

import * as TagSelectors from '../../../store/tag/tag.selectors';

import {
  ApiPageError,
  getApiErrorStatus,
  isApiForbiddenError,
  toApiPageError,
} from '../../../shared/utils/api-error.util';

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
  private readonly platformId = inject(PLATFORM_ID);

  // ==========================================================
  // PLATFORM
  // ==========================================================

  private get isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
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
  // PAGE LOADING
  // ==========================================================

  readonly hasLoadedTags = signal(false);

  readonly pageLoading = computed(
    () => !this.hasLoadedTags(),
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

    if (isApiForbiddenError(error)) {
      return null;
    }

    if (this.hasInlineFieldError()) {
      return null;
    }

    return toApiPageError(error);
  });

  clearError(): void {
    this.store.dispatch(clearTagMessages());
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
  // INITIALIZE
  // ==========================================================

  ngOnInit(): void {
    // SSR: Không đăng ký subscription và không dispatch API.
    if (!this.isBrowser) {
      return;
    }

    // --------------------------------------------------------
    // THEO DÕI LẦN TẢI DANH SÁCH ĐẦU TIÊN
    // --------------------------------------------------------

    this.actions$
      .pipe(
        ofType(
          loadTagsSuccess,
          loadTagsFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.hasLoadedTags.set(true);
      });

    // --------------------------------------------------------
    // THÊM VÀ SỬA THÀNH CÔNG
    // --------------------------------------------------------

    this.actions$
      .pipe(
        ofType(
          createTagSuccess,
          updateTagSuccess,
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
        ofType(deleteTagSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.adjustPageAfterDelete();
        this.closeDelete();
        this.reloadCurrentPage();
      });

    // --------------------------------------------------------
    // LOAD DATA - CHỈ CHẠY TRÊN BROWSER
    // --------------------------------------------------------

    this.loadPage();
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
        1, 2, 3, 4, 'dots',
        total - 1, total,
      ];
    }

    if (current >= total - 2) {
      return [
        1, 2, 'dots',
        total - 3,
        total - 2,
        total - 1,
        total,
      ];
    }

    return [
      1, 2, 'dots',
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
  // LOAD TAGS
  // ==========================================================

  loadPage(): void {
    // Chặn dispatch khi chạy SSR.
    if (!this.isBrowser) {
      return;
    }

    this.store.dispatch(
      loadTags({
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
    this.page = 1;
    this.loadPage();
  }

  clearSearch(): void {
    this.search = '';
    this.page = 1;
    this.loadPage();
  }

  // ==========================================================
  // FORM INPUT CHANGE
  // ==========================================================

  onNameChange(value: string): void {
    this.form.name = value;

    if (this.error()) {
      this.store.dispatch(clearTagMessages());
    }
  }

  onDescriptionChange(value: string): void {
    this.form.description = value;

    if (this.error()) {
      this.store.dispatch(clearTagMessages());
    }
  }

  // ==========================================================
  // ADD
  // ==========================================================

  openAdd(): void {
    this.store.dispatch(clearTagMessages());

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

  openEdit(tag: TagModel): void {
    this.store.dispatch(clearTagMessages());

    this.editItem = tag;

    this.form = {
      name: tag.name,
      description: tag.description ?? '',
    };

    this.modal = 'edit';
  }

  // ==========================================================
  // SAVE
  // ==========================================================

  save(): void {
    if (this.submitting()) {
      return;
    }

    const name = this.form.name.trim();

    if (!name) {
      return;
    }

    const description = this.form.description.trim();

    this.store.dispatch(clearTagMessages());

    if (this.modal === 'add') {
      const dto: CreateTagDto = {
        name,
        description,
      };

      this.page = 1;

      this.store.dispatch(
        createTag({ dto }),
      );

      return;
    }

    if (this.modal === 'edit' && this.editItem) {
      const dto: UpdateTagDto = {
        name,
        description,
      };

      this.store.dispatch(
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
    if (this.submitting()) {
      return;
    }

    this.modal = 'closed';
    this.editItem = null;

    this.form = {
      name: '',
      description: '',
    };

    this.store.dispatch(clearTagMessages());
  }

  closeOnOverlay(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeModal();
    }
  }

  // ==========================================================
  // DELETE
  // ==========================================================

  openDelete(tag: TagModel): void {
    this.store.dispatch(clearTagMessages());
    this.deleteItem = tag;
  }

  closeDelete(): void {
    if (this.deleting()) {
      return;
    }

    this.deleteItem = null;
    this.store.dispatch(clearTagMessages());
  }

  confirmDelete(): void {
    if (!this.deleteItem || this.deleting()) {
      return;
    }

    this.store.dispatch(
      deleteTag({
        id: String(this.deleteItem.tag_id),
      }),
    );
  }

  // ==========================================================
  // FORBIDDEN MODAL
  // ==========================================================

  closeForbiddenError(): void {
    this.store.dispatch(clearTagMessages());
  }
}