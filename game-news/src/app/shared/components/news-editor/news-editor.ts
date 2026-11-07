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

  /**
   * Lỗi 403:
   * Template sử dụng biến này để hiển thị modal
   * và ẩn toàn bộ nội dung editor.
   */
  forbiddenError = false;

  /**
   * Lỗi 400 liên quan đến trạng thái bài viết.
   */
  statusError = false;

  /**
   * Lỗi API thông thường.
   */
  pageError: ApiPageError | null = null;

  /**
   * Lỗi validation theo từng trường.
   *
   * Ví dụ:
   * {
   *   thumbnail: ['Thông báo lỗi ảnh đại diện'],
   *   'contentBlocks[1].content': ['Thông báo lỗi nội dung']
   * }
   */
  fieldErrors: Record<string, string[]> = {};

  /**
   * Lấy lỗi đầu tiên của một trường.
   */
  getFieldError(field: string): string {
    return this.fieldErrors[field]?.[0] ?? '';
  }

  /**
   * Lấy lỗi nội dung theo index của block.
   */
  getBlockError(index: number): string {
    return (
      this.getFieldError(`contentBlocks[${index}].content`) ||
      this.getFieldError(`contentBlocks.${index}.content`)
    );
  }

  /**
   * Xóa lỗi của một trường khi người dùng chỉnh sửa.
   */
  // clearFieldError(field: string): void {
  //   if (!this.fieldErrors[field]) {
  //     return;
  //   }

  //   const updated = { ...this.fieldErrors };
  //   delete updated[field];

  //   this.fieldErrors = updated;

  //   if (field === 'thumbnail') {
  //     this.thumbnailError = '';
  //   }
  // }

  /**
   * Xóa toàn bộ lỗi API trước khi gửi yêu cầu mới.
   */
 clearApiErrors(): void {
    this.forbiddenError = false;
    this.statusError = false;
    this.pageError = null;
    this.fieldErrors = {};
    this.thumbnailError = '';
  }

  /**
   * Nhận lỗi từ NgRx effects và phân loại lỗi.
   */
private handleApiError(error: ApiErrorResponse): void {
  // LOG TOÀN BỘ RESPONSE LỖI BACKEND
  console.group('%c[NEWS EDITOR - BACKEND ERROR]', 'color: #ff5c00; font-weight: bold;');

  console.log('Raw error:', error);
  console.log('Status code:', getApiErrorStatus(error));
  console.log('Status name:', getApiErrorStatusName(error));
  console.log('Message:', getApiErrorMessage(error));
  console.log('Validation errors:', error.errors ?? []);
  console.log('Path:', (error as any).path);
  console.log('Timestamp:', (error as any).timestamp);

  console.groupEnd();

  this.clearApiErrors();

  // 1. Lỗi 403
  if (isApiForbiddenError(error)) {
    this.forbiddenError = true;
    this.cdr.detectChanges();
    return;
  }

  const status = getApiErrorStatus(error);
  const errors = error.errors ?? [];

  // 2. Lỗi 400 liên quan đến trạng thái bài viết
  if (
    status === 400 &&
    errors.some((item) => {
      const field = String(item.field ?? '')
        .trim()
        .toLowerCase();

      return field === 'status' || field === 'statusid';
    })
  ) {
    this.statusError = true;
    this.cdr.detectChanges();
    return;
  }

  // 3. Lỗi validation theo từng trường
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

      this.thumbnailError =
        mappedErrors['thumbnail']?.[0] ?? '';

      console.log(
        '[NEWS EDITOR] Mapped field errors:',
        this.fieldErrors,
      );

      this.cdr.detectChanges();
      return;
    }
  }

  // 4. Lỗi mạng
  if (isApiNetworkError(error)) {
    this.pageError = toApiPageError(error);
    this.cdr.detectChanges();
    return;
  }

  // 5. Các lỗi API còn lại
  const pageError = toApiPageError(error);

  this.pageError = {
    ...pageError,
    status: status ?? pageError.status,
    name: getApiErrorStatusName(error, status ?? undefined),
    message: getApiErrorMessage(error) || pageError.message,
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

  private blockImagePreviewUrls = new Map<number, string>();

  // =====================================================
  // NEWS FORM
  // =====================================================

  form: NewsEditorForm = {
    news_id: 0,
    title: '',
    category_id: null,
    author_id: '',
    thumbnail: '',
    published_at: '',
    status: 'draft',
    views: 0,
    reviewer_id: null,
    editor_note: '',
    requirement_note: '',
    author_name: null,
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

  private readonly API_URL = 'http://localhost:3001';

  // =====================================================
  // THUMBNAIL URL
  // =====================================================

  getThumbnailUrl(thumbnail: string | null | undefined): string {
    if (!thumbnail?.trim()) {
      return '';
    }

    if (/^https?:\/\//i.test(thumbnail)) {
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

    const oldUrl = this.blockImagePreviewUrls.get(block.id);

    if (oldUrl) {
      URL.revokeObjectURL(oldUrl);
    }

    block.imageFile = file;

    const newUrl = URL.createObjectURL(file);

    this.blockImagePreviewUrls.set(block.id, newUrl);
  }

  getBlockImagePreview(block: EditorBlock): string {
    if (!block.imageFile) {
      return '';
    }

    const cachedUrl = this.blockImagePreviewUrls.get(block.id);

    if (cachedUrl) {
      return cachedUrl;
    }

    const url = URL.createObjectURL(block.imageFile);

    this.blockImagePreviewUrls.set(block.id, url);

    return url;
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
    
    // Đóng editor khi tạo hoặc cập nhật thành công.
    this.actions$
      .pipe(
        ofType(
          NewsActions.createNewsSuccess,
          NewsActions.updateNewsSuccess,
          NewsActions.newsWorkflowSuccess
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.clearApiErrors();
        this.closeEditor();
      });

    // Nhận lỗi từ các action thất bại.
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
// Nhận kết quả lưu bài thành công.
this.actions$
  .pipe(
    ofType(
      NewsActions.createNewsSuccess,
      NewsActions.updateNewsSuccess,
    ),
    takeUntilDestroyed(this.destroyRef),
  )
  .subscribe(() => {
    this.showRequirementDialog = false;
    this.showReturnDialog = false;
    this.showScheduleDialog = false;

    this.requiredNote = '';
    this.editorNote = '';
  });
    // Load tên tác giả và reviewer.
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

  private initializeForm(): void {
    const article = this.news;
console.group('%c[NEWS EDITOR] INITIALIZE FORM', 'color: #ff5c00; font-weight: bold;');

  console.log('Article nhận từ component cha:', article);
  console.log('News ID:', article?.news_id);
  console.log('News Status:', article?.status);

  console.log(
    'Article editor_note:',
    article?.editor_note,
  );

  console.log(
    'Article requirement_note:',
    article?.requirement_note,
  );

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

    this.blocks = (this.initialBlocks ?? [])
      .map((block, originalIndex) => ({
        block,
        originalIndex,
      }))
      .sort((a, b) => {
        const positionA = Number(a.block.position);
        const positionB = Number(b.block.position);

        const hasPositionA =
          Number.isFinite(positionA) && positionA > 0;

        const hasPositionB =
          Number.isFinite(positionB) && positionB > 0;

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
      })
      .map(({ block }, index) => ({
        id: block.id ?? index + 1,
        position: block.position,
        type: block.type,
        content: block.content ?? '',
        imageFile: block.imageFile ?? null,
        imagePreview: block.imagePreview,
      }));

    this.nextId =
      Math.max(999, ...this.blocks.map((block) => block.id)) + 1;

    this.selectedTags = [...(this.initialTagIds ?? [])];

    this.review = this.initialReview;

    this.editorNote = article?.editor_note ?? '';
    this.requiredNote = article?.requirement_note ?? '';
  }

  ngOnDestroy(): void {
    if (typeof document !== 'undefined') {
      document.body.classList.remove('side-nav-open');
    }

    this.releaseThumbnailPreview();

    for (const url of this.blockImagePreviewUrls.values()) {
      URL.revokeObjectURL(url);
    }

    this.blockImagePreviewUrls.clear();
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

    // this.clearFieldError('categoryId');
    // this.clearFieldError('category_id');
    this.clearApiErrors()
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

    // Backend NestJS chịu trách nhiệm chuẩn hóa HTML.
    block.content = content;

    const index = this.blocks.findIndex(
      (item) => item.id === block.id,
    );

    // if (index >= 0) {
    //   this.clearFieldError(
    //     `contentBlocks[${index}].content`,
    //   );

    //   this.clearFieldError(
    //     `contentBlocks.${index}.content`,
    //   );
    // }
      this.clearApiErrors()
  }

  deleteBlock(id: number): void {
    this.clearApiErrors()
    if (this.viewOnly) {
      return;
    }

    this.blocks = this.blocks.filter(
      (block) => block.id !== id,
    );
  }

  moveBlock(index: number, direction: -1 | 1): void {
    this.clearApiErrors()
    if (this.viewOnly) {
      return;
    }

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
  // SAVE ARTICLE
  // =====================================================

  saveArticle(status?: string): void {
    // Xóa lỗi của lần gửi trước.
    this.clearApiErrors();

    // 1. Kiểm tra tiêu đề.
    const title = this.form.title.trim();

    // if (!title) {
    //   this.tab = 'basic';
    //   return;
    // }

    // 2. Chuyển categoryId thành number.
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

    // 3. Kiểm tra trạng thái.
    const allowedStatuses = [
      'draft',
      'submitted',
      'processing',
      'returned',
      'scheduled',
      'published',
    ] as const;

    type AllowedStatus = (typeof allowedStatuses)[number];

    const requestedStatus = status ?? this.form.status;

    const newsStatus: AllowedStatus = allowedStatuses.includes(
      requestedStatus as AllowedStatus,
    )
      ? (requestedStatus as AllowedStatus)
      : 'draft';

    // 4. Tạo slug từ tiêu đề.
    const slug = title
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    // 5. Nội dung block.
    // Backend chịu trách nhiệm chuẩn hóa HTML.
    const contentBlocks: import(
      '../../../shared/models/common/common'
    ).NewsContentBlockInput[] = this.blocks.map(
      (block, index) => ({
        type: block.type,
        content: block.content ?? '',
        position: index + 1,
      }),
    );

    // 6. Ảnh trong các block.
    const blockImages = this.blocks
      .map((block, index) => ({
        position: index + 1,
        file: block.imageFile,
      }))
      .filter(
        (item): item is { position: number; file: File } =>
          item.file instanceof File,
      );

    // 7. Tag IDs.
    const tagIds: number[] = this.selectedTags
      .map((id) => Number(id))
      .filter(
        (id) => Number.isInteger(id) && id > 0,
      );

    // 8. Thumbnail.
    const thumbnail = this.form.thumbnail.trim() || null;

    // // 9. Author ID.
    // const authorId = String(
    //   this.form.author_id || this.currentUser?.id || '',
    // ).trim();

    // if (!authorId) {
    //   return;
    // }

    // 10. Reviewer ID.
    const reviewerId =
      this.form.reviewer_id == null ||
      String(this.form.reviewer_id).trim() === ''
        ? null
        : String(this.form.reviewer_id).trim();

    // 11. Views.
    const parsedViews = Number(this.form.views ?? 0);

    const views =
      Number.isInteger(parsedViews) && parsedViews >= 0
        ? parsedViews
        : 0;

    // 12. Published date.
    const publishedAt = this.form.published_at
      ? new Date(this.form.published_at).toISOString()
      : null;

    // 13. Scheduled date.
    const scheduledAt =
      newsStatus === 'scheduled' ? publishedAt : null;

    // 14. Notes.
    const editorNote = this.form.editor_note.trim() || null;

    const requirementNote =
      this.form.requirement_note.trim() || null;

    // 15. Review score.
    const reviewScore =
      this.form.review_score == null ||
      String(this.form.review_score).trim() === ''
        ? null
        : Number(this.form.review_score);

    // 16. News ID.
    const newsId = String(this.form.news_id ?? '').trim();

    // 17. Dữ liệu chung.
    const commonFields = {
      title,
      slug,
      categoryId,
      thumbnail,
      status: newsStatus,
      tagIds,
      contentBlocks,
      reviewScore,
    };

    // 18. Update.
    if (newsId !== '' && newsId !== '0') {
      const dto: UpdateNewsDto = {
        ...commonFields,
        // authorId,
        reviewerId,
        views,
        publishedAt,
        scheduledAt,
        editorNote,
        requirementNote,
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

    // 19. Create.
    const dto: CreateNewsDto = {
      ...commonFields,
      // authorId,
      reviewerId,
      views,
      publishedAt,
      scheduledAt,
      editorNote,
      requirementNote,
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
//  unsubmitNews(): void {
//     this.store.dispatch(
//       NewsActions.unsubmitNews({
//         id: String(this.form.news_id),
//       }),
//     );
//   }
  handleAction(action: NewsAction): void {
    switch (action) {
      case 'edit':
        this.viewOnly = false;
        break;

      case 'draft':
        this.saveArticle('draft');
        break;

      case 'save':
        this.saveArticle(this.form.status);
        break;

      case 'submit':
        this.saveArticle('submitted');
        break;

      case 'publish':
        if (this.currentUser) {
          this.form.reviewer_id = this.currentUser.id;
        }

        this.saveArticle('published');
        break;

      case 'unpublish':
        if (this.currentUser) {
          this.form.reviewer_id = this.currentUser.id;
        }

        this.saveArticle('processing');
        break;

      case 'unschedule':
      case 'apply':
        if (this.currentUser) {
          this.form.reviewer_id = this.currentUser.id;
        }

        this.saveArticle('processing');
        break;

      case 'return':
        this.showReturnDialog = true;
        break;

      case 'required':
        this.showRequirementDialog = true;
        break;

      case 'unrequired':
        this.form.requirement_note = '';
        this.requiredNote = '';
        this.saveArticle();
        break;

      case 'schedule': {
        if (this.currentUser) {
          this.form.reviewer_id = this.currentUser.id;
        }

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

      case 'unsubmitted':
        this.saveArticle('draft');
        break;
    }
  }

confirmRequire(): void {
  const note = this.requiredNote.trim();

  if (!note) {
    return;
  }

  this.form.requirement_note = note;

  this.saveArticle('returned');
}
confirmReturn(): void {
  const note = this.editorNote.trim();

  this.form.editor_note = note;

  this.saveArticle('returned');
}

confirmSchedule(): void {
  if (!this.scheduleDate || !this.scheduleTime) {
    return;
  }

  this.form.published_at =
    `${this.scheduleDate}T${this.scheduleTime}:00`;

  this.saveArticle('scheduled');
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

    // this.clearFieldError('thumbnail');
  this.clearApiErrors()
    this.releaseThumbnailPreview();

    this.selectedThumbnail = file;
    this.thumbnailPreview = URL.createObjectURL(file);
  }

  removeThumbnail(input?: HTMLInputElement): void {
    this.releaseThumbnailPreview();

    this.selectedThumbnail = null;
    this.form.thumbnail = '';
    this.thumbnailError = '';

    // this.clearFieldError('thumbnail');
  this.clearApiErrors()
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