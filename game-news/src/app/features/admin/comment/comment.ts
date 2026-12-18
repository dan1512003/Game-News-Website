import { CommonModule, isPlatformBrowser } from '@angular/common';

import {
  afterNextRender,
  Component,
  DestroyRef,
  OnInit,
  PLATFORM_ID,
  PendingTasks,
  TransferState,
  computed,
  inject,
  makeStateKey,
  signal,
} from '@angular/core';

import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Store } from '@ngrx/store';

import {
  Actions,
  ofType,
} from '@ngrx/effects';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  filter,
  take,
} from 'rxjs';

import type {
  CommentData,
  CommentParent,
  CommentQuery,
  CommentStatus,
  CommentListResponse,
} from '../../../store/comment/models/comment.model';

import type {
  NewsData,
  NewsContentBlock,
} from '../../../store/news/models/news.model';

import * as CommentActions from '../../../store/comment/comment.actions';
import * as CommentSelectors from '../../../store/comment/comment.selectors';

import * as NewsActions from '../../../store/news/news.actions';
import * as NewsSelectors from '../../../store/news/news.selectors';

import * as AuthSelectors from '../../../store/auth/auth.selectors';

import {
  ApiPageError,
  getApiErrorMessage,
  getApiErrorStatus,
  getApiErrorStatusName,
  isApiForbiddenError,
  toApiPageError,
} from '../../../shared/utils/api-error.util';

type TabKey = 'all' | CommentStatus;

type CommentLoadError =
  ReturnType<typeof CommentActions.loadCommentsFailure>['error'];

interface CommentPageTransfer {
  response: CommentListResponse | null;
  error: CommentLoadError | null;
  loaded: boolean;
}

const COMMENT_PAGE_TRANSFER_KEY =
  makeStateKey<CommentPageTransfer>(
    'GAMEZONE_COMMENT_PAGE_TRANSFER',
  );

@Component({
  selector: 'app-comment',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './comment.html',
  styleUrl: './comment.css',
})
export class Comment implements OnInit {
  private readonly store = inject(Store);
  private readonly actions$ = inject(Actions);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly transferState = inject(TransferState);
  private readonly pendingTasks = inject(PendingTasks);
  private readonly route = inject(ActivatedRoute);

  readonly isBrowser = isPlatformBrowser(this.platformId);
  readonly PER_PAGE = 3;

  private readonly SUCCESS_MESSAGE_STORAGE_KEY =
    'GAMEZONE_COMMENT_SUCCESS_MESSAGE';

  private successMessageTimeout: number | null = null;

  readonly pendingSuccessMessage = signal<string | null>(null);

  readonly refreshingAfterMutation = signal(false);

  readonly visibleSuccessMessage = computed(() => {
    if (this.refreshingAfterMutation()) {
      return null;
    }

    return this.pendingSuccessMessage();
  });

  private releasePendingTask: (() => void) | null = null;
  private initialRequestCompleted = false;

  // ==========================================================
  // AUTH
  // ==========================================================

  readonly authUser = this.store.selectSignal(
    AuthSelectors.selectAuthUser,
  );

  readonly currentUser = computed(() => {
    const user = this.authUser();

    if (!user) {
      return null;
    }

    return {
      id: user.userId,
      name: user.username,
      role: user.role,
    };
  });

  readonly currentUserRole = computed(
    () => this.currentUser()?.role ?? null,
  );

  readonly canCheck = computed(() => {
    const role = this.currentUserRole();

    return (
      role === 'super_admin' ||
      role === 'admin' ||
      role === 'editor'
    );
  });

  readonly canDelete = computed(() => {
    const role = this.currentUserRole();

    return (
      role === 'super_admin' ||
      role === 'admin'
    );
  });

  // ==========================================================
  // COMMENT STORE
  // ==========================================================

  readonly items = this.store.selectSignal(
    CommentSelectors.selectAllComments,
  );

  readonly meta = this.store.selectSignal(
    CommentSelectors.selectCommentMeta,
  );

  readonly counts = this.store.selectSignal(
    CommentSelectors.selectCommentCounts,
  );

  readonly countAll = this.store.selectSignal(
    CommentSelectors.selectCommentCountAll,
  );

  readonly countPending = this.store.selectSignal(
    CommentSelectors.selectCommentCountPending,
  );

  readonly countApproved = this.store.selectSignal(
    CommentSelectors.selectCommentCountApproved,
  );

  readonly countSpam = this.store.selectSignal(
    CommentSelectors.selectCommentCountSpam,
  );

  readonly selectedComment = this.store.selectSignal(
    CommentSelectors.selectSelectedComment,
  );

  readonly selectedParent = this.store.selectSignal(
    CommentSelectors.selectSelectedCommentParent,
  );

  // ==========================================================
  // LOADING
  // ==========================================================

  readonly loading = this.store.selectSignal(
    CommentSelectors.selectCommentLoading,
  );

  readonly loadingDetail = this.store.selectSignal(
    CommentSelectors.selectCommentLoadingDetail,
  );

  readonly loadingParent = this.store.selectSignal(
    CommentSelectors.selectCommentLoadingParent,
  );

  readonly submitting = this.store.selectSignal(
    CommentSelectors.selectCommentSubmitting,
  );

  readonly deleting = this.store.selectSignal(
    CommentSelectors.selectCommentDeleting,
  );

  // ==========================================================
  // ERROR & SUCCESS
  // ==========================================================

  readonly error = this.store.selectSignal(
    CommentSelectors.selectCommentError,
  );

  readonly successMessage = this.store.selectSignal(
    CommentSelectors.selectCommentSuccessMessage,
  );

  // ==========================================================
  // NEWS STORE
  // ==========================================================

  readonly newsItems = this.store.selectSignal(
    NewsSelectors.selectNewsItems,
  );

  readonly selectedNews = this.store.selectSignal(
    NewsSelectors.selectSelectedNews,
  );

  // ==========================================================
  // TABS
  // ==========================================================

 readonly TABS: {
  key: TabKey;
  label: string;
  color: string;
}[] = [
  {
    key: 'all',
    label: 'Tất cả',
    color: '#ff5c00',
  },
  {
    key: 'pending',
    label: 'Chưa kiểm tra',
    color: '#f59e0b',
  },
  {
    key: 'approved',
    label: 'Hợp lệ',
    color: '#22c55e',
  },
  {
    key: 'spam',
    label: 'Không hợp lệ',
    color: '#ef4444',
  },
];
hoveredTab: TabKey | null = null;
  readonly STATUS_LABEL: Record<CommentStatus, string> = {
    pending: 'Chưa kiểm tra',
    approved: 'Hợp lệ',
    spam: 'Không hợp lệ',
  };

  // ==========================================================
  // FILTER STATE
  // ==========================================================

  readonly search = signal('');
  readonly page = signal(1);
  readonly tabFilter = signal<TabKey>('all');

  // ==========================================================
  // MODALS
  // ==========================================================

  readonly deleteItem = signal<CommentData | null>(null);
  readonly viewItem = signal<CommentData | null>(null);
  readonly viewArticleId = signal<string | null>(null);

  // ==========================================================
  // PAGE LOADING
  // ==========================================================

  readonly hasLoadedComments = signal(false);

  readonly pageLoading = computed(
    () => 
   
    this.loading()||
   !this.hasLoadedComments(),
  );

  readonly showTableLoading = computed(() => 
  
      this.loading() &&
    this.items().length==0,
  
  );

  // ==========================================================
  // PAGE ERROR
  // ==========================================================

  private readonly currentPageError = computed(
    () => this.error() ?? null,
  );

  readonly forbiddenError = computed(() => {
    return isApiForbiddenError(
      this.currentPageError(),
    );
  });

  readonly pageError = computed<ApiPageError | null>(() => {
    const error = this.currentPageError();

    if (!error || isApiForbiddenError(error)) {
      return null;
    }

    return toApiPageError(error);
  });

  // ==========================================================
  // NG-RX ACTION TRACKING
  // ==========================================================

  private trackAllActions(): void {
    this.actions$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((action) => {
        console.log(
          '%c[NgRx ACTION]',
          'color: #2196f3; font-weight: bold;',
          action.type,
          action,
        );
      });
  }

  private trackFailedActions(): void {
    this.actions$
      .pipe(
        filter((action) =>
          /(failure|failed|error)/i.test(action.type),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((action) => {
        const payload = action as {
          error?: unknown;
          err?: unknown;
        };

        const error =
          payload.error ??
          payload.err ??
          action;

        const status = getApiErrorStatus(error);

        const statusName = getApiErrorStatusName(
          error,
          status,
        );

        const message = getApiErrorMessage(error);

        console.group(
          `%c[NgRx ACTION FAILED] ${action.type}`,
          'color: #ff4444; font-weight: bold; font-size: 13px;',
        );

        console.error('Action thất bại:', action.type);
        console.error('Action payload:', action);
        console.error('Error:', error);
        console.error('HTTP Status:', status);
        console.error('HTTP Status Name:', statusName);
        console.error('Error Message:', message);

        console.groupEnd();
      });
  }

  private initializeActionTracking(): void {
    this.trackAllActions();
    this.trackFailedActions();
  }

  // ==========================================================
  // SUCCESS MESSAGE AFTER FULL PAGE RELOAD
  // ==========================================================

  private restoreSuccessMessageAfterRender(): void {
    if (!this.isBrowser) {
      return;
    }

    let message: string | null = null;

    try {
      message = sessionStorage.getItem(
        this.SUCCESS_MESSAGE_STORAGE_KEY,
      );

      if (message) {
        sessionStorage.removeItem(
          this.SUCCESS_MESSAGE_STORAGE_KEY,
        );
      }
    } catch {
      return;
    }

    if (!message) {
      return;
    }

    this.pendingSuccessMessage.set(message);

    if (this.successMessageTimeout !== null) {
      window.clearTimeout(this.successMessageTimeout);
    }

    this.successMessageTimeout = window.setTimeout(() => {
      this.pendingSuccessMessage.set(null);
      this.successMessageTimeout = null;
    }, 5000);
  }

  private startMutationRefresh(
    fallbackMessage: string,
  ): void {
    if (!this.isBrowser) {
      return;
    }

    const message =
      this.successMessage()?.trim() ||
      fallbackMessage;

    this.refreshingAfterMutation.set(true);

    try {
      sessionStorage.setItem(
        this.SUCCESS_MESSAGE_STORAGE_KEY,
        message,
      );
    } catch {
    
    }

 
    if (
      this.page() > 1 &&
      this.items().length === 1
    ) {
      this.page.update(
        (page) => Math.max(1, page - 1),
      );
    }

    this.navigateToPage({
      page: this.page(),
      tab: this.tabFilter(),
      search: this.search(),
    });
  }

  // ==========================================================
  // PAGINATION
  // ==========================================================

  readonly total = computed(
    () => this.meta()?.total ?? 0,
  );

  readonly totalPages = computed(
    () => this.meta()?.totalPages ?? 0,
  );

  readonly currentPage = computed(
    () => this.meta()?.page ?? this.page(),
  );

  readonly paged = computed<CommentData[]>(
    () => this.items(),
  );

  readonly recordStart = computed(() => {
    if (this.total() === 0) {
      return 0;
    }

    return (
      (this.currentPage() - 1) * this.PER_PAGE + 1
    );
  });

  readonly recordEnd = computed(() =>
    Math.min(
      this.currentPage() * this.PER_PAGE,
      this.total(),
    ),
  );

readonly paginationItems = computed<(number | 'dots')[]>(() => {
  const total = this.totalPages();
  const current = this.currentPage();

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
});

  // ==========================================================
  // INITIALIZE QUERY FROM URL
  // ==========================================================

  private initializeQueryFromUrl(): void {
    const params = this.route.snapshot.queryParamMap;

    const pageParam = Number(params.get('page') ?? 1);

    this.page.set(
      Number.isInteger(pageParam) && pageParam > 0
        ? pageParam
        : 1,
    );

    this.search.set(
      params.get('search')?.trim() ?? '',
    );

    const statusParam = params.get('status');

    const validTab = this.TABS.find(
      (tab) => tab.key === statusParam,
    );

    this.tabFilter.set(
      validTab?.key ?? 'all',
    );
  }

  // ==========================================================
  // FILTER & QUERY
  // ==========================================================

  private buildQuery(): CommentQuery {
    const query: CommentQuery = {
      page: this.page(),
      limit: this.PER_PAGE,
    };

    const keyword = this.search().trim();

    if (keyword) {
      query.search = keyword;
    }

    const status = this.tabFilter();

    if (status !== 'all') {
      query.status = status;
    }

    return query;
  }

  // ==========================================================
  // FULL PAGE NAVIGATION
  // ==========================================================

  private navigateToPage(params: {
    page: number;
    tab: TabKey;
    search: string;
  }): void {
    if (!this.isBrowser) {
      return;
    }

    const query = new URLSearchParams();

    query.set('page', String(params.page));

    if (params.tab !== 'all') {
      query.set('status', params.tab);
    }

    const keyword = params.search.trim();

    if (keyword) {
      query.set('search', keyword);
    }

    window.location.href =
      `${window.location.pathname}?${query.toString()}`;
  }

  // ==========================================================
  // TRANSFER STATE - SSR
  // ==========================================================

  private initializeServer(): void {
    this.releasePendingTask = this.pendingTasks.add();

    this.destroyRef.onDestroy(() => {
      this.releasePendingTask?.();
      this.releasePendingTask = null;
    });

    this.actions$
      .pipe(
        ofType(
          CommentActions.loadCommentsSuccess,
          CommentActions.loadCommentsFailure,
        ),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((action) => {
        if (this.initialRequestCompleted) {
          return;
        }

        this.initialRequestCompleted = true;

        if (
          action.type ===
          CommentActions.loadCommentsSuccess.type
        ) {
          this.finishServerRequest({
            response: action.response,
            error: null,
            loaded: true,
          });

          return;
        }

        this.finishServerRequest({
          response: null,
          error: action.error,
          loaded: true,
        });
      });

    this.store.dispatch(
      CommentActions.loadComments({
        query: this.buildQuery(),
      }),
    );
  }

  private finishServerRequest(
    transfer: CommentPageTransfer,
  ): void {
    if (!this.initialRequestCompleted) {
      return;
    }

    this.transferState.set(
      COMMENT_PAGE_TRANSFER_KEY,
      transfer,
    );

    this.hasLoadedComments.set(true);

    this.releasePendingTask?.();
    this.releasePendingTask = null;
  }

  // ==========================================================
  // TRANSFER STATE - BROWSER
  // ==========================================================

  private initializeBrowser(): void {
    if (
      this.transferState.hasKey(
        COMMENT_PAGE_TRANSFER_KEY,
      )
    ) {
      this.restoreTransferState();
      return;
    }

    this.hasLoadedComments.set(true);
    this.loadList();
  }

  private restoreTransferState(): void {
    const transfer = this.transferState.get(
      COMMENT_PAGE_TRANSFER_KEY,
      {
        response: null,
        error: null,
        loaded: false,
      },
    );

    this.transferState.remove(
      COMMENT_PAGE_TRANSFER_KEY,
    );

    if (transfer.error) {
      this.store.dispatch(
        CommentActions.loadCommentsFailure({
          error: transfer.error,
        }),
      );

      this.hasLoadedComments.set(true);
      return;
    }

    if (transfer.response) {
      this.store.dispatch(
        CommentActions.loadCommentsSuccess({
          response: transfer.response,
        }),
      );

      this.hasLoadedComments.set(true);
      return;
    }

    this.hasLoadedComments.set(true);
    this.loadList();
  }

  // ==========================================================
  // LOAD LIST
  // ==========================================================

  loadList(): void {
    this.store.dispatch(
      CommentActions.loadComments({
        query: this.buildQuery(),
      }),
    );
  }

  // ==========================================================
  // TAB - FULL PAGE RELOAD
  // ==========================================================

  setTab(tab: TabKey): void {
    if (
      !this.isBrowser ||
      tab === this.tabFilter()
    ) {
      return;
    }

    this.navigateToPage({
      page: 1,
      tab,
      search: this.search(),
    });
  }

  // ==========================================================
  // SEARCH - FULL PAGE RELOAD
  // ==========================================================

  setSearch(value: string): void {
    this.search.set(value);
  }

  applySearch(): void {
    if (!this.isBrowser) {
      return;
    }

    this.navigateToPage({
      page: 1,
      tab: this.tabFilter(),
      search: this.search(),
    });
  }

  clearSearch(): void {
    if (!this.isBrowser) {
      return;
    }

    this.navigateToPage({
      page: 1,
      tab: this.tabFilter(),
      search: '',
    });
  }

  // ==========================================================
  // PAGINATION - FULL PAGE RELOAD
  // ==========================================================

  changePage(page: number): void {
    if (
      !this.isBrowser ||
      page < 1 ||
      page > this.totalPages() ||
      page === this.currentPage()
    ) {
      return;
    }

    this.navigateToPage({
      page,
      tab: this.tabFilter(),
      search: this.search(),
    });
  }

  // ==========================================================
  // TAB COUNT
  // ==========================================================

  tabCount(key: TabKey): number {
    switch (key) {
      case 'all':
        return this.countAll();

      case 'pending':
        return this.countPending();

      case 'approved':
        return this.countApproved();

      case 'spam':
        return this.countSpam();

      default:
        return 0;
    }
  }

  // ==========================================================
  // APPROVE / REJECT
  // ==========================================================

  mark(
    comment: CommentData,
    status: 'approved' | 'spam',
  ): void {
    if (
      !this.isBrowser ||
      !this.canCheck() ||
      this.submitting() ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    // Không đóng modal ở đây.
    // Nếu API thất bại, modal vẫn được giữ nguyên.

    if (status === 'approved') {
      this.store.dispatch(
        CommentActions.approveComment({
          id: comment.comment_id,
        }),
      );

      return;
    }

    this.store.dispatch(
      CommentActions.rejectComment({
        id: comment.comment_id,
      }),
    );
  }

  // ==========================================================
  // DELETE
  // ==========================================================

  askDelete(comment: CommentData): void {
    if (!this.canDelete()) {
      return;
    }

    this.deleteItem.set(comment);
  }

  confirmDelete(): void {
    const comment = this.deleteItem();

    if (!this.canDelete() || !comment) {
      return;
    }

    this.store.dispatch(
      CommentActions.deleteComment({
        id: comment.comment_id,
      }),
    );

    this.deleteItem.set(null);
  }

  closeDelete(): void {
    this.deleteItem.set(null);
  }

  // ==========================================================
  // COMMENT DETAIL
  // ==========================================================

  openComment(comment: CommentData): void {
    this.viewItem.set(comment);
  }

  closeComment(): void {
    this.viewItem.set(null);
  }

  // ==========================================================
  // USER INFORMATION
  // ==========================================================

  getUsername(comment: CommentData): string {
    return (
      comment.user?.username ??
      'Người dùng không xác định'
    );
  }

  getUserEmail(comment: CommentData): string {
    return comment.user?.email ?? '—';
  }

  // ==========================================================
  // NEWS INFORMATION
  // ==========================================================

  getNewsTitle(comment: CommentData): string {
    return (
      comment.news?.title ??
      'Bài viết không tồn tại'
    );
  }

  openArticle(newsId: string | number): void {
    const id = String(newsId);

    this.viewArticleId.set(id);

    this.store.dispatch(
      NewsActions.loadNewsById({
        id,
      }),
    );
  }

  closeArticle(): void {
    this.viewArticleId.set(null);
  }

  getArticle(
    newsId: string | number,
  ): NewsData | null {
    const id = String(newsId);
    const selected = this.selectedNews();

    if (
      selected &&
      String(selected.news_id) === id
    ) {
      return selected;
    }

    return (
      this.newsItems().find(
        (news) => String(news.news_id) === id,
      ) ?? null
    );
  }


  setHoveredTab(key: TabKey | null): void {
  this.hoveredTab = key;
}

isTabHovered(key: TabKey): boolean {
  return this.hoveredTab === key;
}
  getArticleBlocks(
    newsId: string | number,
  ): NewsContentBlock[] {
    const article = this.getArticle(newsId);

    return [...(article?.content_blocks ?? [])].sort(
      (a, b) => a.position - b.position,
    );
  }

  getArticleAuthorName(
    author: NewsData['author'],
  ): string {
    if (!author) {
      return 'A';
    }

    if (typeof author === 'string') {
      return author;
    }

    return author.username ?? 'A';
  }

  // ==========================================================
  // PARENT COMMENT
  // ==========================================================

  getParentComment(
    comment: CommentData,
  ): CommentParent | null {
    return comment.parent ?? null;
  }

  getParentUsername(
    parent: CommentParent | null,
  ): string {
    return (
      parent?.username ??
      'Người dùng không xác định'
    );
  }

  // ==========================================================
  // STATUS
  // ==========================================================

  statusClass(status: string): string {
    switch (status) {
      case 'pending':
        return 'status-pending';

      case 'approved':
        return 'status-approved';

      case 'spam':
        return 'status-spam';

      default:
        return '';
    }
  }

  // ==========================================================
  // IMAGE URL
  // ==========================================================

  private readonly API_URL = 'http://localhost:3002';

  getThumbnailUrl(
    thumbnail: string | null | undefined,
  ): string {
    if (!thumbnail?.trim()) {
      return '';
    }

    const path = thumbnail.trim();

    if (/^https?:\/\//i.test(path)) {
      return path;
    }

    return `${this.API_URL}/${path.replace(/^\/+/, '')}`;
  }

  // ==========================================================
  // ERROR MODAL
  // ==========================================================

  closeForbiddenError(): void {
    this.store.dispatch(
      CommentActions.clearCommentMessages(),
    );
  }

  clearError(): void {
    this.store.dispatch(
      CommentActions.clearCommentMessages(),
    );
  }

  // ==========================================================
  // LIFECYCLE
  // ==========================================================

  constructor() {
    this.initializeActionTracking();

  
    if (this.isBrowser) {
      afterNextRender(() => {
        this.restoreSuccessMessageAfterRender();
      });
    }

    // Dọn timer khi component bị hủy.
    this.destroyRef.onDestroy(() => {
      if (
        this.isBrowser &&
        this.successMessageTimeout !== null
      ) {
        window.clearTimeout(
          this.successMessageTimeout,
        );

        this.successMessageTimeout = null;
      }
    });

    // --------------------------------------------------------
    // APPROVE SUCCESS -> FULL DOCUMENT RELOAD
    // --------------------------------------------------------

    this.actions$
      .pipe(
        ofType(
          CommentActions.approveCommentSuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.startMutationRefresh(
          'Bình luận đã được đánh dấu hợp lệ.',
        );
      });

    // --------------------------------------------------------
    // REJECT SUCCESS -> FULL DOCUMENT RELOAD
    // --------------------------------------------------------

    this.actions$
      .pipe(
        ofType(
          CommentActions.rejectCommentSuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.startMutationRefresh(
          'Bình luận đã được đánh dấu không hợp lệ.',
        );
      });

    // --------------------------------------------------------
    // DELETE SUCCESS -> KEEP NG-RX LIST RELOAD
    // --------------------------------------------------------

    this.actions$
      .pipe(
        ofType(
          CommentActions.deleteCommentSuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        if (
          this.page() > 1 &&
          this.items().length === 1
        ) {
          this.page.update(
            (page) => Math.max(1, page - 1),
          );
        }

        this.loadList();
      });
  }

  ngOnInit(): void {
    this.initializeQueryFromUrl();

    if (this.isBrowser) {
      this.initializeBrowser();
      return;
    }

    this.initializeServer();
  }
}