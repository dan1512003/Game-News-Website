
import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Input,
  Output,
  ViewChild,
  OnInit,
  OnDestroy,
  AfterViewChecked,
  DestroyRef,
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Store } from '@ngrx/store';

import {
  NewsData,
  NewsRole,
  CreateNewsDto,
  UpdateNewsDto,
  NewsNoteDto,
  ScheduleNewsDto,
} from '../../../store/news/models/news.model';

import * as NewsActions from '../../../store/news/news.actions';
import * as CategorySelectors from '../../../store/category/category.selectors';
import * as TagActions from '../../../store/tag/tag.actions';
import * as TagSelectors from '../../../store/tag/tag.selectors';

import { Actions, ofType } from '@ngrx/effects';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import * as UserSelectors from '../../../store/users/users.selectors';
import * as UserActions from '../../../store/users/users.actions';

import { ApiErrorResponse } from '../../../shared/models/auth/auth.model';

import {
  ApiPageError,
  getApiErrorStatus,
  getApiErrorStatusName,
  getApiErrorMessage,
  isApiForbiddenError,
  isApiNetworkError,
  toApiPageError,
} from '../../../shared/utils/api-error.util';

export type BlockType =
  | 'paragraph'
  | 'heading1'
  | 'heading2'
  | 'image'
  | 'quote';

export type NewsAction =
  | 'draft'
  | 'save'
  | 'apply'
  | 'submit'
  | 'unsubmitted'
  | 'return'
  | 'schedule'
  | 'publish'
  | 'unpublish'
  | 'required'
  | 'unrequired'
  | 'unschedule'
  | 'edit';

export interface EditorBlock {
  id: number;
  position?: number;
  type: BlockType;
  content: string;
  imageFile?: File | null;
  imagePreview?: string;
}

interface BlockMeta {
  label: string;
  badge: string;
  color: string;
  placeholder: string;
}

export interface NewsEditorForm {
  news_id: number | string;
  title: string;
  category_id: number | string | null;
  author_id: number | string;
  author_name: string | null;
  thumbnail: string;
  published_at: string;
  status: string;
  views: number;
  reviewer_id: number | string | null;
  editor_note: string;
  requirement_note: string;
  review_score: number | null;
}

@Component({
  selector: 'app-news-editor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './news-editor.html',
  styleUrl: './news-editor.css',
})
export class NewsEditor implements OnInit, OnDestroy, AfterViewChecked {
  private readonly store = inject(Store);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly actions$ = inject(Actions);
  private readonly destroyRef = inject(DestroyRef);

  @Input() news: NewsData | null = null;
  @Input() initialBlocks: EditorBlock[] = [];
  @Input() initialTagIds: Array<number | string> = [];
  @Input() initialReview: unknown = null;

  @Input() currentUser!: {
    id: string;
    name: string;
    role: NewsRole;
  };

  @Input() viewOnly = false;

  @Output() close = new EventEmitter<void>();

  @ViewChild('tabsContent')
  tabsContent!: ElementRef<HTMLDivElement>;

  // =====================================================
  // API ERROR STATE
  // =====================================================

  forbiddenError = false;
  statusError = false;
  pageError: ApiPageError | null = null;
  fieldErrors: Record<string, string[]> = {};

  getFieldError(field: string): string {
    return this.fieldErrors[field]?.[0] ?? '';
  }

  getBlockError(index: number): string {
    return (
      this.getFieldError(`contentBlocks[${index}].content`) ||
      this.getFieldError(`contentBlocks.${index}.content`)
    );
  }

  clearApiErrors(): void {
    this.forbiddenError = false;
    this.statusError = false;
    this.pageError = null;
    this.fieldErrors = {};
    this.thumbnailError = '';
  }

  private handleApiError(
    error: ApiErrorResponse | string,
  ): void {
    const apiError: ApiErrorResponse =
      typeof error === 'string'
        ? ({ message: error } as ApiErrorResponse)
        : error;

    console.group(
      '%c[NEWS EDITOR - BACKEND ERROR]',
      'color: #ff5c00; font-weight: bold;',
    );

    console.log('Raw error:', apiError);
    console.log('Status code:', getApiErrorStatus(apiError));
    console.log('Status name:', getApiErrorStatusName(apiError));
    console.log('Message:', getApiErrorMessage(apiError));
    console.log('Validation errors:', apiError.errors ?? []);
    console.log('Path:', (apiError as any).path);
    console.log('Timestamp:', (apiError as any).timestamp);

    console.groupEnd();

    this.clearApiErrors();

    if (isApiForbiddenError(apiError)) {
      this.forbiddenError = true;
      this.cdr.detectChanges();
      return;
    }

    const status = getApiErrorStatus(apiError);
    const errors = apiError.errors ?? [];

    if (
      status === 400 &&
      errors.some((item) => {
        const field = String(item.field ?? '').trim().toLowerCase();

        return field === 'status' || field === 'statusid';
      })
    ) {
      this.statusError = true;
      this.cdr.detectChanges();
      return;
    }

    if (status === 400 && errors.length > 0) {
      const mappedErrors: Record<string, string[]> = {};

      for (const item of errors) {
        const field = String(item.field ?? '').trim();

        if (!field) {
          continue;
        }

        const messages = Array.isArray(item.messages)
          ? item.messages
          : [];

        if (messages.length === 0) {
          continue;
        }

        mappedErrors[field] = messages.map((message) =>
          String(message),
        );
      }

      if (Object.keys(mappedErrors).length > 0) {
        this.fieldErrors = mappedErrors;
        this.thumbnailError = mappedErrors['thumbnail']?.[0] ?? '';

        console.log(
          '[NEWS EDITOR] Mapped field errors:',
          this.fieldErrors,
        );

        this.cdr.detectChanges();
        return;
      }
    }

    if (isApiNetworkError(apiError)) {
      this.pageError = toApiPageError(apiError);
      this.cdr.detectChanges();
      return;
    }

    const pageError = toApiPageError(apiError);

    this.pageError = {
      ...pageError,
      status: status ?? pageError.status,
      name: getApiErrorStatusName(apiError, status ?? undefined),
      message: getApiErrorMessage(apiError) || pageError.message,
    };

    this.cdr.detectChanges();
  }

  // =====================================================
  // CATEGORY
  // =====================================================

  readonly categories = this.store.selectSignal(
    CategorySelectors.selectCategoryOptions,
  );

  readonly categoriesLoading = this.store.selectSignal(
    CategorySelectors.selectCategoryOptionsLoading,
  );

  readonly categoriesError = this.store.selectSignal(
    CategorySelectors.selectCategoryOptionsError,
  );

  // =====================================================
  // TAG
  // =====================================================

  readonly tags = this.store.selectSignal(
    TagSelectors.selectAllTags,
  );

  readonly tagsLoading = this.store.selectSignal(
    TagSelectors.selectTagLoading,
  );

  readonly tagsError = this.store.selectSignal(
    TagSelectors.selectTagError,
  );

  // =====================================================
  // UI STATE
  // =====================================================

  hasScroll = false;

  tab: 'basic' | 'content' | 'meta' | 'other' = 'basic';

  showPreview = false;
  showRequirementDialog = false;
  showReturnDialog = false;
  showScheduleDialog = false;

  selectedThumbnail: File | null = null;
  thumbnailPreview = '';
  thumbnailError = '';

  readonly blockTypes: BlockType[] = [
    'paragraph',
    'heading1',
    'heading2',
    'image',
    'quote',
  ];

  blocks: EditorBlock[] = [];
  nextId = 1000;

  scheduleDate = '';
  scheduleTime = '08:00';

  readonly formatStates: Record<
    number,
    { bold: boolean; italic: boolean; underline: boolean }
  > = {};

  readonly linkInputs: Record<number, string> = {};
  readonly showLinkInputs: Record<number, boolean> = {};

  private readonly savedSelections: Record<number, Range | null> = {};

  /**
   * Lưu object URL của ảnh mới theo block ID.
   * Không lưu URL ảnh cũ từ database vào Map này.
   */
  private readonly blockImagePreviewUrls = new Map<number, string>();

  // =====================================================
  // NEWS FORM
  // =====================================================

  form: NewsEditorForm = {
    news_id: 0,
    title: '',
    category_id: null,
    author_id: '',
    author_name: null,
    thumbnail: '',
    published_at: '',
    status: 'draft',
    views: 0,
    reviewer_id: null,
    editor_note: '',
    requirement_note: '',
    review_score: null,
  };

  selectedTags: Array<number | string> = [];

  review: any = null;

  editorNote = '';
  requiredNote = '';

  // =====================================================
  // BLOCK META
  // =====================================================

  readonly blockMeta: Record<BlockType, BlockMeta> = {
    paragraph: {
      label: 'Đoạn văn',
      badge: 'P',
      color: '#6b6560',
      placeholder: 'Nhập nội dung đoạn văn...',
    },
    heading1: {
      label: 'Tiêu đề lớn',
      badge: 'H1',
      color: '#ff5c00',
      placeholder: 'Tiêu đề lớn...',
    },
    heading2: {
      label: 'Tiêu đề vừa',
      badge: 'H2',
      color: '#f59e0b',
      placeholder: 'Tiêu đề vừa...',
    },
    image: {
      label: 'Hình ảnh',
      badge: '⬛',
      color: '#3b82f6',
      placeholder: 'Dán URL hình ảnh...',
    },
    quote: {
      label: 'Trích dẫn',
      badge: '❝',
      color: '#a78bfa',
      placeholder: 'Nhập nội dung trích dẫn...',
    },
  };

  authorName = '';
  reviewerName = '';

  readonly selectedUser = this.store.selectSignal(
    UserSelectors.selectSelectedUser,
  );

  private readonly API_URL = 'http://localhost:3002';

  // =====================================================
  // IMAGE URL
  // =====================================================

  getThumbnailUrl(
    thumbnail: string | null | undefined,
  ): string {
    if (!thumbnail?.trim()) {
      return '';
    }

    if (/^(https?:\/\/|blob:|data:)/i.test(thumbnail)) {
      return thumbnail;
    }

    return `${this.API_URL}/${thumbnail.replace(/^\/+/, '')}`;
  }

  // =====================================================
  // BLOCK IMAGE
  // =====================================================

  onBlockImageSelected(
    event: Event,
    block: EditorBlock,
  ): void {
    if (this.viewOnly) {
      return;
    }

    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) {
      return;
    }

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
    ];

    if (!allowedTypes.includes(file.type)) {
      input.value = '';
      alert('Chỉ chấp nhận ảnh JPG, PNG, WEBP hoặc GIF.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      input.value = '';
      alert('Ảnh không được vượt quá 5 MB.');
      return;
    }

    this.releaseBlockImagePreview(block.id);

    block.imageFile = file;

    const previewUrl = URL.createObjectURL(file);

    this.blockImagePreviewUrls.set(block.id, previewUrl);
    block.imagePreview = previewUrl;

    this.clearApiErrors();
  }

  getBlockImagePreview(block: EditorBlock): string {
    if (block.imageFile instanceof File) {
      const cachedUrl = this.blockImagePreviewUrls.get(block.id);

      if (cachedUrl) {
        return cachedUrl;
      }

      const url = URL.createObjectURL(block.imageFile);

      this.blockImagePreviewUrls.set(block.id, url);
      block.imagePreview = url;

      return url;
    }

    if (block.imagePreview) {
      return this.getThumbnailUrl(block.imagePreview);
    }

    return this.getThumbnailUrl(block.content);
  }

  private releaseBlockImagePreview(blockId: number): void {
    const oldUrl = this.blockImagePreviewUrls.get(blockId);

    if (oldUrl) {
      URL.revokeObjectURL(oldUrl);
      this.blockImagePreviewUrls.delete(blockId);
    }
  }

  // =====================================================
  // INIT
  // =====================================================

  ngOnInit(): void {
    if (typeof document !== 'undefined') {
      document.body.classList.add('side-nav-open');
    }

    this.store.dispatch(
      TagActions.loadTags({
        query: {
          page: 1,
          limit: 100,
        },
      }),
    );

    this.initializeForm();

    this.loadUserNameById(this.form.author_id, 'author');
    this.loadUserNameById(this.form.reviewer_id, 'reviewer');

    // =====================================================
    // SUCCESS: CREATE / UPDATE / WORKFLOW
    // =====================================================

    this.actions$
      .pipe(
        ofType(
          NewsActions.createNewsSuccess,
          NewsActions.updateNewsSuccess,
          NewsActions.newsWorkflowSuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.clearApiErrors();

        this.showRequirementDialog = false;
        this.showReturnDialog = false;
        this.showScheduleDialog = false;

        this.requiredNote = '';
        this.editorNote = '';

        this.closeEditor();
      });

    // =====================================================
    // FAILURE
    // =====================================================

    this.actions$
      .pipe(
        ofType(
          NewsActions.createNewsFailure,
          NewsActions.updateNewsFailure,
          NewsActions.newsWorkflowFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {
        this.handleApiError(error);
      });

    // =====================================================
    // LOAD USER NAME
    // =====================================================

    this.actions$
      .pipe(
        ofType(UserActions.loadUserByIdSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ user }) => {
        const userId = user.user_id;

        if (this.sameId(userId, this.form.author_id)) {
          this.authorName = user.username;
        }

        if (this.sameId(userId, this.form.reviewer_id)) {
          this.reviewerName = user.username;
        }
      });
  }

  // =====================================================
  // INITIALIZE FORM
  // =====================================================

  private initializeForm(): void {
    const article = this.news;

    console.group(
      '%c[NEWS EDITOR] INITIALIZE FORM',
      'color: #ff5c00; font-weight: bold;',
    );

    console.log('[1] ARTICLE:', article);
    console.log('[1.1] NEWS ID:', article?.news_id);
    console.log('[1.2] NEWS STATUS:', article?.status);

    console.group('[2] RAW ARTICLE CONTENT BLOCKS');

    console.log('article.content_blocks:', article?.content_blocks);
    console.log('Total:', article?.content_blocks?.length);

    console.table(
      (article?.content_blocks ?? []).map(
        (block: any, index: number) => ({
          index,
          block_id: block.block_id,
          id: block.id,
          position: block.position,
          positionType: typeof block.position,
          type: block.type,
          content: block.content?.substring(0, 50),
        }),
      ),
    );

    console.groupEnd();

    console.group('[3] INITIAL BLOCKS');

    console.log('initialBlocks:', this.initialBlocks);
    console.log('Total:', this.initialBlocks?.length);

    console.table(
      (this.initialBlocks ?? []).map(
        (block: any, originalIndex: number) => ({
          originalIndex,
          block_id: block.block_id,
          id: block.id,
          position: block.position,
          positionType: typeof block.position,
          type: block.type,
          content: block.content?.substring(0, 50),
        }),
      ),
    );

    console.groupEnd();

    this.form = {
      news_id: article?.news_id ?? 0,
      title: article?.title ?? '',
      category_id: article?.category_id ?? null,
      author_id: article?.author_id ?? this.currentUser?.id ?? '',
      author_name: article?.author?.username ?? '',
      thumbnail: article?.thumbnail ?? '',
      published_at: this.formatDateForInput(
        article?.published_at ?? '',
      ),
      status: article?.status ?? 'draft',
      views: Number(article?.views ?? 0),
      reviewer_id: article?.reviewer_id ?? null,
      editor_note: article?.editor_note ?? '',
      requirement_note: article?.requirement_note ?? '',
      review_score: article?.review_score ?? null,
    };

    // Giải phóng preview cũ.
    for (const blockId of this.blockImagePreviewUrls.keys()) {
      this.releaseBlockImagePreview(blockId);
    }

    console.group('[4] BEFORE SORT');

    const mappedBeforeSort = (this.initialBlocks ?? []).map(
      (block: any, originalIndex: number) => {
        console.log(`[4.${originalIndex + 1}] BLOCK OBJECT:`, block);

        return {
          block,
          originalIndex,
        };
      },
    );

    console.table(
      mappedBeforeSort.map(({ block, originalIndex }) => ({
        originalIndex,
        block_id: block.block_id,
        id: block.id,
        position: block.position,
        numericPosition: Number(block.position),
        isFinite: Number.isFinite(Number(block.position)),
        type: block.type,
      })),
    );

    console.groupEnd();

    const sortedBlocks = mappedBeforeSort.sort((a, b) => {
      const positionA = Number(a.block.position);
      const positionB = Number(b.block.position);

      const hasPositionA =
        Number.isFinite(positionA) && positionA > 0;

      const hasPositionB =
        Number.isFinite(positionB) && positionB > 0;

      console.log('[SORT COMPARISON]', {
        A: {
          originalIndex: a.originalIndex,
          id: a.block.id,
          block_id: a.block.block_id,
          position: a.block.position,
          numericPosition: positionA,
        },
        B: {
          originalIndex: b.originalIndex,
          id: b.block.id,
          block_id: b.block.block_id,
          position: b.block.position,
          numericPosition: positionB,
        },
        hasPositionA,
        hasPositionB,
        result:
          hasPositionA && hasPositionB
            ? positionA - positionB || a.originalIndex - b.originalIndex
            : hasPositionA
              ? -1
              : hasPositionB
                ? 1
                : a.originalIndex - b.originalIndex,
      });

      if (hasPositionA && hasPositionB) {
        return (
          positionA - positionB ||
          a.originalIndex - b.originalIndex
        );
      }

      if (hasPositionA) {
        return -1;
      }

      if (hasPositionB) {
        return 1;
      }

      return a.originalIndex - b.originalIndex;
    });

    console.group('[5] AFTER SORT');

    console.table(
      sortedBlocks.map(({ block, originalIndex }, index) => ({
        displayIndex: index + 1,
        originalIndex,
        block_id: block.block_id,
        id: block.id,
        position: block.position,
        type: block.type,
        content: block.content?.substring(0, 50),
      })),
    );

    console.groupEnd();

    this.blocks = sortedBlocks.map(
      ({ block, originalIndex }, index) => {
        const result: EditorBlock = {
          id: block.id ?? index + 1,
          position: block.position,
          type: block.type,
          content: block.content ?? '',
          imageFile: null,
          imagePreview: block.imagePreview,
        };

        console.log('[6] MAP BLOCK:', {
          originalIndex,
          sourceBlock: block,
          mappedBlock: result,
        });

        return result;
      },
    );

    console.group('[7] FINAL DISPLAY BLOCKS');

    console.log('Final blocks:', this.blocks);

    console.table(
      this.blocks.map((block, index) => ({
        displayIndex: index + 1,
        id: block.id,
        position: block.position,
        positionType: typeof block.position,
        type: block.type,
        content: block.content?.substring(0, 50),
      })),
    );

    console.groupEnd();

    this.nextId =
      Math.max(999, ...this.blocks.map((block) => block.id)) + 1;

    this.selectedTags = [...(this.initialTagIds ?? [])];

    this.review = this.initialReview;

    this.editorNote = article?.editor_note ?? '';
    this.requiredNote = article?.requirement_note ?? '';

    console.log('[8] NEXT ID:', this.nextId);
    console.log('[9] SELECTED TAGS:', this.selectedTags);

    console.groupEnd();
  }

  // =====================================================
  // DESTROY
  // =====================================================

  ngOnDestroy(): void {
    if (typeof document !== 'undefined') {
      document.body.classList.remove('side-nav-open');
    }

    this.releaseThumbnailPreview();

    for (const blockId of this.blockImagePreviewUrls.keys()) {
      this.releaseBlockImagePreview(blockId);
    }
  }

  // =====================================================
  // USER
  // =====================================================

  private loadUserNameById(
    userId: number | string | null | undefined,
    type: 'author' | 'reviewer',
  ): void {
    if (userId == null || String(userId).trim() === '') {
      if (type === 'author') {
        this.authorName = 'Tác giả';
      } else {
        this.reviewerName = 'Chưa có biên tập viên';
      }

      return;
    }

    this.store.dispatch(
      UserActions.loadUserById({
        id: String(userId),
      }),
    );
  }

  sameId(
    first: number | string | null | undefined,
    second: number | string | null | undefined,
  ): boolean {
    if (first == null || second == null) {
      return first == null && second == null;
    }

    return String(first) === String(second);
  }

  getUserName(
    userId: number | string | null | undefined,
  ): string {
    if (userId == null || String(userId).trim() === '') {
      return 'Chưa xác định';
    }

    if (this.sameId(userId, this.form.author_id)) {
      return this.authorName || 'Tác giả';
    }

    if (this.sameId(userId, this.form.reviewer_id)) {
      return this.reviewerName || 'Biên tập viên';
    }

    if (this.sameId(userId, this.currentUser?.id)) {
      return this.currentUser?.name ?? 'Người dùng';
    }

    return 'Người dùng';
  }

  // =====================================================
  // CATEGORY
  // =====================================================

  getCategoryName(
    categoryId: number | string | null | undefined,
  ): string {
    if (categoryId == null || categoryId === '') {
      return 'Chưa có danh mục';
    }

    const category = this.categories().find(
      (item: any) =>
        this.sameId(item.category_id, categoryId),
    );

    return category?.name ?? 'Chưa phân loại';
  }

  isCategorySelected(id: number | string): boolean {
    return this.sameId(this.form.category_id, id);
  }

  toggleCategory(id: number | string): void {
    if (this.viewOnly) {
      return;
    }

    this.form.category_id = this.isCategorySelected(id)
      ? null
      : id;

    this.clearApiErrors();
  }

  // =====================================================
  // TAG
  // =====================================================

  toggleTag(id: number | string): void {
    if (this.viewOnly) {
      return;
    }

    const exists = this.isTagSelected(id);

    this.selectedTags = exists
      ? this.selectedTags.filter(
          (tagId) => !this.sameId(tagId, id),
        )
      : [...this.selectedTags, id];
  }

  isTagSelected(id: number | string): boolean {
    return this.selectedTags.some(
      (tagId) => this.sameId(tagId, id),
    );
  }

  // =====================================================
  // DATE
  // =====================================================

  private formatDateForInput(
    date: string | Date | null | undefined,
  ): string {
    if (!date) {
      return '';
    }

    const value = String(date).trim();

    if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
      return value.substring(0, 10);
    }

    const match = value.match(
      /^(\d{2})[/-](\d{2})[/-](\d{4})$/,
    );

    if (match) {
      const [, day, month, year] = match;
      return `${year}-${month}-${day}`;
    }

    const parsed = new Date(value);

    if (Number.isNaN(parsed.getTime())) {
      return '';
    }

    const year = parsed.getFullYear();
    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    const day = String(parsed.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  // =====================================================
  // TAB
  // =====================================================

  setTab(tab: 'basic' | 'content' | 'meta' | 'other'): void {
    this.tab = tab;
  }

  // =====================================================
  // BLOCKS
  // =====================================================

  addBlock(type: BlockType): void {
    if (this.viewOnly) {
      return;
    }

    this.blocks = [
      ...this.blocks,
      {
        id: this.nextId++,
        type,
        content: '',
        imageFile: null,
        imagePreview: '',
      },
    ];

    this.tab = 'content';
  }

  @HostListener('document:selectionchange')
  onEditorSelectionChange(): void {
    const activeElement = document.activeElement as HTMLElement | null;

    if (!activeElement?.classList.contains('rich-text-content')) {
      return;
    }

    const idText = activeElement.id.replace('block-editor-', '');
    const blockId = Number(idText);

    if (!Number.isFinite(blockId)) {
      return;
    }

    this.formatStates[blockId] = {
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'),
    };

    this.cdr.detectChanges();
  }

  isFormatActive(
    block: EditorBlock,
    command: 'bold' | 'italic' | 'underline',
  ): boolean {
    return !!this.formatStates[block.id]?.[command];
  }

  formatText(
    block: EditorBlock,
    command: 'bold' | 'italic' | 'underline',
  ): void {
    if (this.viewOnly || block.type === 'image') {
      return;
    }

    const allowedCommands: Record<string, string[]> = {
      paragraph: ['bold', 'italic', 'underline'],
      heading1: ['italic'],
      heading2: ['italic'],
    };

    if (!allowedCommands[block.type]?.includes(command)) {
      return;
    }

    const editor = document.getElementById(
      `block-editor-${block.id}`,
    ) as HTMLElement | null;

    if (!editor) {
      return;
    }

    const selection = window.getSelection();

    const savedRange = selection?.rangeCount
      ? selection.getRangeAt(0).cloneRange()
      : null;

    editor.focus();

    if (
      selection &&
      savedRange &&
      editor.contains(savedRange.commonAncestorContainer)
    ) {
      selection.removeAllRanges();
      selection.addRange(savedRange);
    }

    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand(command, false);

    this.updateBlock(block, editor.innerHTML);

    this.formatStates[block.id] = {
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'),
    };
  }

  toggleLinkInput(block: EditorBlock): void {
    if (this.viewOnly || block.type !== 'paragraph') {
      return;
    }

    const editor = document.getElementById(
      `block-editor-${block.id}`,
    );

    const selection = window.getSelection();

    if (
      editor &&
      selection?.rangeCount &&
      editor.contains(selection.anchorNode)
    ) {
      this.savedSelections[block.id] =
        selection.getRangeAt(0).cloneRange();
    }

    this.showLinkInputs[block.id] =
      !this.showLinkInputs[block.id];

    if (
      this.showLinkInputs[block.id] &&
      this.linkInputs[block.id] === undefined
    ) {
      this.linkInputs[block.id] = '';
    }
  }

  insertTextLink(block: EditorBlock): void {
    if (this.viewOnly || block.type !== 'paragraph') {
      return;
    }

    const url = (this.linkInputs[block.id] || '').trim();

    if (!url) {
      return;
    }

    if (!/^(https?:\/\/|mailto:)/i.test(url)) {
      this.linkInputs[block.id] = url;
      return;
    }

    const editor = document.getElementById(
      `block-editor-${block.id}`,
    );

    if (!editor) {
      return;
    }

    editor.focus();

    const selection = window.getSelection();
    const savedRange = this.savedSelections[block.id];

    if (selection && savedRange) {
      selection.removeAllRanges();
      selection.addRange(savedRange);
    }

    const currentSelection = window.getSelection();

    const range = currentSelection?.rangeCount
      ? currentSelection.getRangeAt(0)
      : null;

    if (
      range &&
      editor.contains(range.startContainer) &&
      editor.contains(range.endContainer) &&
      !range.collapsed
    ) {
      document.execCommand('createLink', false, url);
    } else if (
      range &&
      editor.contains(range.startContainer)
    ) {
      const anchor = document.createElement('a');

      anchor.href = url;
      anchor.textContent = url;

      range.insertNode(anchor);
      range.setStartAfter(anchor);
      range.collapse(true);

      currentSelection?.removeAllRanges();
      currentSelection?.addRange(range);
    } else {
      const anchor = document.createElement('a');

      anchor.href = url;
      anchor.textContent = url;

      editor.appendChild(anchor);
    }

    this.updateBlock(block, editor.innerHTML);

    this.linkInputs[block.id] = '';
    this.showLinkInputs[block.id] = false;
    this.savedSelections[block.id] = null;
  }

  ngAfterViewChecked(): void {
    for (const block of this.blocks) {
      const editor = document.getElementById(
        `block-editor-${block.id}`,
      );

      if (!editor || editor === document.activeElement) {
        continue;
      }

      if (editor.innerHTML !== (block.content ?? '')) {
        editor.innerHTML = block.content ?? '';
      }
    }
  }

  updateBlock(block: EditorBlock, content: string): void {
    if (this.viewOnly) {
      return;
    }

    block.content = content;
    this.clearApiErrors();
  }

  deleteBlock(id: number): void {
    if (this.viewOnly) {
      return;
    }

    this.clearApiErrors();

    this.releaseBlockImagePreview(id);

    this.blocks = this.blocks.filter(
      (block) => block.id !== id,
    );
  }

  moveBlock(index: number, direction: -1 | 1): void {
    if (this.viewOnly) {
      return;
    }

    this.clearApiErrors();

    const target = index + direction;

    if (target < 0 || target >= this.blocks.length) {
      return;
    }

    const updated = [...this.blocks];

    [updated[index], updated[target]] = [
      updated[target],
      updated[index],
    ];

    this.blocks = updated;
  }

  // =====================================================
  // SAVE ARTICLE - CONTENT ONLY
  // =====================================================

  saveArticle(): void {
    this.clearApiErrors();

    if (this.viewOnly) {
      return;
    }

    const title = this.form.title.trim();

    if (!title) {
      this.tab = 'basic';
      return;
    }

    const rawCategoryId = this.form.category_id;

    const categoryId =
      rawCategoryId == null ||
      String(rawCategoryId).trim() === ''
        ? null
        : Number(rawCategoryId);

    if (
      categoryId === null ||
      !Number.isInteger(categoryId) ||
      categoryId < 1
    ) {
      this.tab = 'basic';
      return;
    }

    // =====================================================
    // SLUG
    // =====================================================

    const slug = title
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    // =====================================================
    // CONTENT BLOCKS
    // =====================================================

    const contentBlocks: import(
      '../../../shared/models/common/common'
    ).NewsContentBlockInput[] = this.blocks.map(
      (block, index) => ({
        type: block.type,
        content: block.content ?? '',
        position: index + 1,
      }),
    );

    // =====================================================
    // BLOCK IMAGES
    // =====================================================

    const blockImages = this.blocks
      .map((block, index) => ({
        position: index + 1,
        file: block.imageFile,
      }))
      .filter(
        (item): item is { position: number; file: File } =>
          item.file instanceof File,
      );

    // =====================================================
    // TAG IDS
    // =====================================================

    const tagIds: number[] = this.selectedTags
      .map((id) => Number(id))
      .filter(
        (id) => Number.isInteger(id) && id > 0,
      );

    // =====================================================
    // THUMBNAIL
    // =====================================================

    const thumbnail = this.form.thumbnail.trim() || null;

    const newsId = String(this.form.news_id ?? '').trim();

    console.group(
      '%c[NEWS EDITOR] SAVE ARTICLE',
      'color: #ff5c00; font-weight: bold;',
    );

    console.log('News ID:', newsId);
    console.log('Title:', title);
    console.log('Category ID:', categoryId);
    console.log('Tag IDs:', tagIds);
    console.log('Content blocks:', contentBlocks);
    console.log('New block images:', blockImages);
    console.log('Thumbnail:', thumbnail);

    console.log(
      'Only content fields are sent. Workflow fields are excluded.',
    );

    console.groupEnd();

    // =====================================================
    // UPDATE
    // =====================================================

    if (newsId !== '' && newsId !== '0') {
      const dto: UpdateNewsDto = {
        title,
        slug,
        categoryId,
        thumbnail,
        tagIds,
        contentBlocks,
      };

      this.store.dispatch(
        NewsActions.updateNews({
          id: newsId,
          dto,
          file: this.selectedThumbnail,
          blockImages,
        }),
      );

      return;
    }

    // =====================================================
    // CREATE
    // =====================================================

    const dto: CreateNewsDto = {
      title,
      slug,
      categoryId,
      thumbnail,
      status: 'draft',
      tagIds,
      contentBlocks,
    };

    this.store.dispatch(
      NewsActions.createNews({
        dto,
        file: this.selectedThumbnail,
        blockImages,
      }),
    );
  }

  // =====================================================
  // CLOSE
  // =====================================================

  closeEditor(): void {
    this.close.emit();
  }

  // =====================================================
  // WORKFLOW
  // =====================================================

  handleAction(action: NewsAction): void {
    if (action === 'edit') {
      this.viewOnly = false;
      return;
    }

    const newsId = String(this.form.news_id ?? '').trim();

    // Chưa có ID thì chỉ được lưu hoặc tạo bài viết.
    if (
      (!newsId || newsId === '0') &&
      action !== 'draft' &&
      action !== 'save'
    ) {
      return;
    }

    switch (action) {
      // =====================================================
      // SAVE CONTENT
      // =====================================================

      case 'draft':
      case 'save': {
        this.saveArticle();
        break;
      }

      // =====================================================
      // SUBMIT
      // =====================================================

      case 'submit': {
        this.store.dispatch(
          NewsActions.submitNews({
            id: newsId,
          }),
        );

        break;
      }

      // =====================================================
      // UNSUBMIT
      // =====================================================

      case 'unsubmitted': {
        this.store.dispatch(
          NewsActions.unsubmitNews({
            id: newsId,
          }),
        );

        break;
      }

      // =====================================================
      // APPLY
      // =====================================================

      case 'apply': {
        this.store.dispatch(
          NewsActions.applyNews({
            id: newsId,
          }),
        );

        break;
      }

      // =====================================================
      // PUBLISH
      // =====================================================

      case 'publish': {
        this.store.dispatch(
          NewsActions.publishNews({
            id: newsId,
          }),
        );

        break;
      }

      // =====================================================
      // UNPUBLISH
      // =====================================================

      case 'unpublish': {
        this.store.dispatch(
          NewsActions.unpublishNews({
            id: newsId,
          }),
        );

        break;
      }

      // =====================================================
      // UNSCHEDULE
      // =====================================================

      case 'unschedule': {
        this.store.dispatch(
          NewsActions.unscheduleNews({
            id: newsId,
          }),
        );

        break;
      }

      // =====================================================
      // RETURN TO AUTHOR
      // =====================================================

      case 'return': {
        this.editorNote = this.form.editor_note ?? '';
        this.showReturnDialog = true;
        break;
      }

      // =====================================================
      // REQUIRE EDIT
      // =====================================================

      case 'required': {
        this.requiredNote = this.form.requirement_note ?? '';
        this.showRequirementDialog = true;
        break;
      }

      // =====================================================
      // UNREQUIRE
      // =====================================================

      case 'unrequired': {
        this.store.dispatch(
          NewsActions.unrequireNewsEdit({
            id: newsId,
          }),
        );

        break;
      }

      // =====================================================
      // SCHEDULE
      // =====================================================

      case 'schedule': {
        this.showScheduleDialog = true;

        if (!this.scheduleDate) {
          const tomorrow = new Date();

          tomorrow.setDate(tomorrow.getDate() + 1);

          this.scheduleDate = [
            tomorrow.getFullYear(),
            String(tomorrow.getMonth() + 1).padStart(2, '0'),
            String(tomorrow.getDate()).padStart(2, '0'),
          ].join('-');
        }

        break;
      }
    }
  }

  // =====================================================
  // REQUIRE EDIT
  // =====================================================

  confirmRequire(): void {
    const newsId = String(this.form.news_id ?? '').trim();
    const note = this.requiredNote.trim();

    if (!newsId || newsId === '0' || !note) {
      return;
    }

    const dto: NewsNoteDto = {
      note,
    };

    this.store.dispatch(
      NewsActions.requireNewsEdit({
        id: newsId,
        dto,
      }),
    );
  }

  // =====================================================
  // RETURN TO AUTHOR
  // =====================================================

  confirmReturn(): void {
    const newsId = String(this.form.news_id ?? '').trim();
    const note = this.editorNote.trim();

    if (!newsId || newsId === '0' || !note) {
      return;
    }

    const dto: NewsNoteDto = {
      note,
    };

    this.store.dispatch(
      NewsActions.returnNewsToAuthor({
        id: newsId,
        dto,
      }),
    );
  }

  // =====================================================
  // SCHEDULE
  // =====================================================

  confirmSchedule(): void {
    const newsId = String(this.form.news_id ?? '').trim();

    if (
      !newsId ||
      newsId === '0' ||
      !this.scheduleDate ||
      !this.scheduleTime
    ) {
      return;
    }

    const scheduledDate = new Date(
      `${this.scheduleDate}T${this.scheduleTime}:00`,
    );

    if (
      Number.isNaN(scheduledDate.getTime()) ||
      scheduledDate.getTime() <= Date.now()
    ) {
      return;
    }

    const dto: ScheduleNewsDto = {
      scheduledAt: scheduledDate.toISOString(),
    };

    this.store.dispatch(
      NewsActions.scheduleNews({
        id: newsId,
        dto,
      }),
    );
  }

  // =====================================================
  // TAB SCROLL
  // =====================================================

  @HostListener('window:resize')
  onWindowResize(): void {
    requestAnimationFrame(() => {
      this.updateTabScrollButtons();
    });
  }

  onTabsScroll(): void {
    this.updateTabScrollButtons();
  }

  updateTabScrollButtons(): void {
    if (!this.tabsContent) {
      return;
    }

    const container = this.tabsContent.nativeElement;

    this.hasScroll =
      container.scrollWidth > container.clientWidth + 1;

    this.cdr.detectChanges();
  }

  scrollTabs(direction: 'left' | 'right'): void {
    if (!this.tabsContent) {
      return;
    }

    const container = this.tabsContent.nativeElement;

    const button = container.querySelector(
      'button',
    ) as HTMLElement | null;

    if (!button) {
      return;
    }

    const style = getComputedStyle(container);

    const gap =
      parseFloat(style.columnGap) ||
      parseFloat(style.gap) ||
      0;

    const amount = button.offsetWidth + gap;

    container.scrollBy({
      left: direction === 'right' ? amount : -amount,
      behavior: 'smooth',
    });
  }

  // =====================================================
  // THUMBNAIL
  // =====================================================

  onThumbnailSelected(event: Event): void {
    if (this.viewOnly) {
      return;
    }

    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) {
      return;
    }

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
    ];

    if (!allowedTypes.includes(file.type)) {
      this.thumbnailError =
        'Chỉ chấp nhận ảnh JPG, PNG, WEBP hoặc GIF.';

      input.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      this.thumbnailError = 'Ảnh không được vượt quá 5 MB.';

      input.value = '';
      return;
    }

    this.clearApiErrors();
    this.releaseThumbnailPreview();

    this.selectedThumbnail = file;
    this.thumbnailPreview = URL.createObjectURL(file);
  }

  removeThumbnail(input?: HTMLInputElement): void {
    this.releaseThumbnailPreview();

    this.selectedThumbnail = null;
    this.form.thumbnail = '';
    this.thumbnailError = '';

    this.clearApiErrors();

    if (input) {
      input.value = '';
    }
  }

  private releaseThumbnailPreview(): void {
    if (this.thumbnailPreview) {
      URL.revokeObjectURL(this.thumbnailPreview);
      this.thumbnailPreview = '';
    }
  }
}
