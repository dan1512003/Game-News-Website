
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  PLATFORM_ID,
  TransferState,
  makeStateKey,
  PendingTasks,
} from '@angular/core';

import {
  isPlatformBrowser,
  isPlatformServer,
  CommonModule,
} from '@angular/common';

import { FormsModule } from '@angular/forms';
import { Store } from '@ngrx/store';

import {
  BlockType,
  EditorBlock,
  NewsEditor,
} from '../../../shared/components/news-editor/news-editor';

import type {
  NewsData,
  NewsFilter,
  NewsRole,
  NewsQuery,
  NewsNoteDto,
  ScheduleNewsDto,
  NewsContentBlock,
} from '../../../store/news/models/news.model';

import * as NewsActions from '../../../store/news/news.actions';
import * as NewsSelectors from '../../../store/news/news.selectors';

import * as AuthSelectors from '../../../store/auth/auth.selectors';

import * as CategoryActions from '../../../store/category/category.actions';
import * as CategorySelectors from '../../../store/category/category.selectors';

import {
  Actions,
  ofType,
} from '@ngrx/effects';

import {
  takeUntilDestroyed,
} from '@angular/core/rxjs-interop';

import {
  filter,
} from 'rxjs';

// =====================================================
// API ERROR UTILITY
// =====================================================

import {
  ApiPageError,
  getApiErrorMessage,
  getApiErrorStatus,
  getApiErrorStatusName,
  isApiForbiddenError,
  toApiPageError,
} from '../../../shared/utils/api-error.util';

// =====================================================
// TRANSFER STATE TYPES
// =====================================================

type NewsSuccessAction =
  ReturnType<typeof NewsActions.loadNewsSuccess>;

type NewsFailureAction =
  ReturnType<typeof NewsActions.loadNewsFailure>;

type CategorySuccessAction =
  ReturnType<typeof CategoryActions.loadCategoryOptionsSuccess>;

type CategoryFailureAction =
  ReturnType<typeof CategoryActions.loadCategoryOptionsFailure>;

type NewsTransferResult =
  | {
      status: 'success';
      response: NewsSuccessAction['response'];
    }
  | {
      status: 'failure';
      error: NewsFailureAction['error'];
    }
  | {
      status: 'empty';
    };

type CategoryTransferResult =
  | {
      status: 'success';
      options: CategorySuccessAction['options'];
    }
  | {
      status: 'failure';
      error: CategoryFailureAction['error'];
    };

interface NewsPageTransfer {
  news: NewsTransferResult;
  categories: CategoryTransferResult;
}

// Dùng chung key giữa SSR và Browser.
const NEWS_PAGE_TRANSFER_KEY =
  makeStateKey<NewsPageTransfer>('NEWS_PAGE_TRANSFER');

// =====================================================
// INTERFACES
// =====================================================

interface TabDef {
  key: NewsFilter;
  label: string;
  icon: string;
}

type NewsAction =
  | 'view'
  | 'apply'
  | 'submitted'
  | 'unsubmitted'
  | 'require'
  | 'unrequire'
  | 'edit'
  | 'unpublish'
  | 'publish'
  | 'unschedule'
  | 'schedule'
  | 'return'
  | 'delete';

// =====================================================
// COMPONENT
// =====================================================

@Component({
  selector: 'app-news',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    NewsEditor,
  ],
  templateUrl: './news.html',
  styleUrl: './news.css',
})
export class News {
  private readonly store = inject(Store);

  private readonly actions$ = inject(Actions);

  private readonly destroyRef = inject(DestroyRef);

  private readonly transferState = inject(TransferState);

  private readonly pendingTasks = inject(PendingTasks);

  // =====================================================
  // PLATFORM
  // =====================================================

  private readonly platformId = inject(PLATFORM_ID);

  private readonly isBrowser = isPlatformBrowser(
    this.platformId,
  );

  private readonly isServer = isPlatformServer(
    this.platformId,
  );

  readonly PER_PAGE = 3;

  private readonly API_URL = 'http://localhost:3002';

  // =====================================================
  // SSR / TRANSFER STATE
  // =====================================================

  /**
   * Chỉ true khi các request ban đầu đã hoàn tất
   * và dữ liệu cần thiết đã được khôi phục hoặc lưu.
   */
  readonly ssrReady = signal(false);

  /**
   * Theo dõi các request đã hoàn tất.
   */
  private readonly completedRequests = signal<Set<string>>(
    new Set(),
  );

  /**
   * Các request cần hoàn tất trước khi hiển thị trang.
   */
  private readonly requiredRequests = signal<string[]>([
    'news',
    'categories',
  ]);

  /**
   * Kết quả News dùng để ghi TransferState.
   */
  private newsTransferResult: NewsTransferResult | null = null;

  /**
   * Kết quả Category dùng để ghi TransferState.
   */
  private categoryTransferResult: CategoryTransferResult | null = null;

  /**
   * Đảm bảo chỉ lưu TransferState một lần.
   */
  private transferSaved = false;

  /**
   * Đảm bảo chỉ chạy tải dữ liệu ban đầu một lần.
   */
  private initialLoadStarted = false;

  /**
   * Browser đã có dữ liệu SSR thì không fetch News lại.
   */
  private skipInitialFetch = false;

  /**
   * Angular SSR sẽ chờ PendingTask này hoàn tất.
   */
  private removePendingTask: (() => void) | null = null;

  /**
   * Tránh giải phóng PendingTask nhiều lần.
   */
  private pendingTaskCompleted = false;

 
  readonly hasLoadedPage = computed(() => {
    const completed = this.completedRequests();

    return this.requiredRequests().every(
      request => completed.has(request),
    );
  });

  readonly forbiddenErrorDismissed = this.store.selectSignal(
  NewsSelectors.selectForbiddenErrorDismissed,
);
  // =====================================================
  // AUTH
  // =====================================================

  readonly authUser = this.store.selectSignal(
    AuthSelectors.selectAuthUser,
  );

  readonly authInitialized = this.store.selectSignal(
    AuthSelectors.selectAuthInitialized,
  );

  readonly currentUser = computed(() => {
    const user = this.authUser();

    console.log('[AUTH] user thực tế:', user);
    console.log('[AUTH] userId:', user?.userId);
    console.log('[AUTH] id:', (user as any)?.id);
    console.log('[AUTH] user_id:', (user as any)?.user_id);

    if (!user) {
      return null;
    }

    return {
      id: user.userId,
      name: user.username,
      role: user.role as NewsRole,
    };
  });

  readonly currentUserRole = computed(
    () => this.currentUser()?.role ?? null,
  );

  readonly currentUserName = computed(
    () => this.currentUser()?.name ?? '',
  );

  // =====================================================
  // NEWS STORE
  // =====================================================

  readonly news = this.store.selectSignal(
    NewsSelectors.selectNewsItems,
  );

  readonly pagination = this.store.selectSignal(
    NewsSelectors.selectNewsPagination,
  );

  readonly query = this.store.selectSignal(
    NewsSelectors.selectNewsQuery,
  );

  /**
   * Giữ nguyên trạng thái loading thực tế của NgRx.
   * Không gán false và không thay đổi reducer.
   */
  readonly loading = this.store.selectSignal(
    NewsSelectors.selectNewsLoading,
  );

  readonly saving = this.store.selectSignal(
    NewsSelectors.selectNewsSaving,
  );

  readonly deleting = this.store.selectSignal(
    NewsSelectors.selectNewsDeleting,
  );

  readonly error = this.store.selectSignal(
    NewsSelectors.selectNewsError,
  );

  readonly successMessage = this.store.selectSignal(
    NewsSelectors.selectNewsSuccessMessage,
  );

  readonly countsByFilter = this.store.selectSignal(
    NewsSelectors.selectNewsCountsByFilter,
  );

  readonly total = computed(
    () => this.pagination().total,
  );

  readonly totalPages = computed(
    () => this.pagination().totalPages,
  );

  readonly currentPage = computed(
    () => this.pagination().page,
  );

  // =====================================================
  // CATEGORY STORE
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
  // NG-RX ACTION TRACKING
  // =====================================================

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

        console.error(
          'Action thất bại:',
          action.type,
        );

        console.error(
          'Action payload:',
          action,
        );

        console.error(
          'Error:',
          error,
        );

        console.error(
          'HTTP Status:',
          status,
        );

        console.error(
          'HTTP Status Name:',
          statusName,
        );

        console.error(
          'Error Message:',
          message,
        );

        console.groupEnd();
      });
  }

  private initializeActionTracking(): void {
    this.trackAllActions();
    this.trackFailedActions();
  }
// =====================================================
// WORKFLOW LISTENER
// =====================================================

private initializeWorkflowListeners(): void {
  this.actions$
    .pipe(
      ofType(NewsActions.newsWorkflowSuccess),
      takeUntilDestroyed(this.destroyRef),
    )
    .subscribe(({ news, message }) => {
      console.log('[WORKFLOW SUCCESS]', {
        newsId: news.news_id,
        status: news.status,
        message,
      });

      // Tải lại danh sách theo tab và trang hiện tại.
      this.fetchPage(this.currentPage() || 1);
    });
}
  // =====================================================
  // PAGE LOADING
  // =====================================================

  /**
   * Chỉ kiểm tra dữ liệu tải ban đầu.
  
   */
  readonly pageLoading = computed(() => {
    return (
      !this.ssrReady() ||
      !this.hasLoadedPage()
    );
  });

  /**
   * Điều khiển spinner toàn trang.
   * SSR sẽ chờ PendingTask hoàn tất trước khi render.
   */
  readonly showPageLoading = computed(() => {
    return this.pageLoading();
  });

  /**
   * Không hiển thị spinner trong bảng khi tải dữ liệu mới.
   *
   * loading() vẫn hoạt động bình thường trong NgRx.
   */
  readonly showTableLoading = computed(() => {
    return false;
  });

  // =====================================================
  // PAGE ERROR
  // =====================================================

  private readonly currentPageError = computed(() => {
    return (
      this.error() ??
      this.categoriesError() ??
      null
    );
  });

  // =====================================================
  // FORBIDDEN ERROR
  // =====================================================

readonly forbiddenError = computed(() => {
  return (
    !this.forbiddenErrorDismissed() &&
    isApiForbiddenError(this.currentPageError())
  );
});

  // =====================================================
  // NORMAL API ERROR
  // =====================================================

  readonly pageError = computed<ApiPageError | null>(() => {
    const error = this.currentPageError();

    if (!error) {
      return null;
    }

    if (isApiForbiddenError(error)) {
      return null;
    }

    return toApiPageError(error);
  });

  // =====================================================
  // TABS
  // =====================================================

  readonly adminTabs: TabDef[] = [
    {
      key: 'published',
      label: 'Tất cả bài đã đăng',
      icon: '✅',
    },
    {
      key: 'mine',
      label: 'Bài của tôi',
      icon: '👤',
    },
    {
      key: 'submitted',
      label: 'Chờ duyệt',
      icon: '⏳',
    },
    {
      key: 'processing',
      label: 'Bài xử lý',
      icon: '⚙️',
    },
    {
      key: 'scheduled',
      label: 'Lên lịch',
      icon: '📅',
    },
    {
      key: 'draft',
      label: 'Nháp',
      icon: '📝',
    },
    {
      key: 'returned',
      label: 'Trả về',
      icon: '↩',
    },
    {
      key: 'required',
      label: 'Yêu cầu',
      icon: '⚠️',
    },
  ];

  readonly editorTabs: TabDef[] = [
    ...this.adminTabs,
  ];

  readonly authorTabs: TabDef[] = [
    {
      key: 'published',
      label: 'Tất cả bài đã đăng',
      icon: '✅',
    },
    {
      key: 'mine',
      label: 'Bài của tôi',
      icon: '👤',
    },
    {
      key: 'draft',
      label: 'Nháp',
      icon: '📝',
    },
    {
      key: 'returned',
      label: 'Trả về',
      icon: '↩',
    },
  ];

  readonly currentTabs = computed(() => {
    switch (this.currentUserRole()) {
      case 'super_admin':
      case 'admin':
        return this.adminTabs;

      case 'editor':
        return this.editorTabs;

      default:
        return this.authorTabs;
    }
  });

  // =====================================================
  // FILTERS
  // =====================================================

  readonly search = signal('');

  readonly catFilter = signal('');

  readonly roleFilter = signal<NewsFilter>('published');

  readonly pagedNews = computed<NewsData[]>(() => {
    const items = this.news();

    console.group(
      '%c[PAGED NEWS] COMPUTED',
      'color: #2196f3; font-weight: bold;',
    );

    console.log('Tổng số bài:', items.length);
    console.log('Danh sách bài viết:', items);

    console.table(
      items.map((item) => ({
        news_id: item.news_id,
        title: item.title,
        status: item.status,
        editor_note: item.editor_note,
        requirement_note: item.requirement_note,
      })),
    );

    console.groupEnd();

    return items;
  });

  readonly recordStart = computed(() => {
    if (this.total() === 0) {
      return 0;
    }

    return (
      (this.currentPage() - 1) * this.pagination().limit + 1
    );
  });

  readonly recordEnd = computed(() =>
    Math.min(
      this.currentPage() * this.pagination().limit,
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

  // =====================================================
  // EDITOR / MODALS
  // =====================================================

  editorOpen = false;

  editorViewOnly = false;

  editingNews: NewsData | null = null;

  returnItem: NewsData | null = null;

  returnNote = '';

  requiredItem: NewsData | null = null;

  requiredNote = '';

  removeItem: NewsData | null = null;

  scheduleItem: NewsData | null = null;

  scheduleDate = '';

  scheduleTime = '08:00';

  // =====================================================
  // INIT
  // =====================================================

  constructor() {
    // 1. Đăng ký tracking action.
    this.initializeActionTracking();

      // 2. Lắng nghe kết quả workflow.
  this.initializeWorkflowListeners();
    // 2. Đăng ký listener trước khi dispatch.
    this.initializeTransferListeners();

    // 3. Browser khôi phục TransferState nếu có.
    const hasTransferData = this.restoreTransferState();

    // 4. Khởi tạo theo platform.
    if (this.isServer) {
      this.initializeServer();
    } else if (this.isBrowser) {
      this.initializeBrowser(hasTransferData);
    }

    // 5. Chờ Auth hoàn tất trước khi tải News.
    effect(() => {
      const initialized = this.authInitialized();

      if (!initialized) {
        return;
      }

      const user = this.authUser();

   
      if (this.skipInitialFetch) {
        this.skipInitialFetch = false;
        this.initialLoadStarted = true;

        console.log(
          '[NEWS] Bỏ qua fetch ban đầu vì đã có TransferState.',
        );

        return;
      }

    
      if (this.initialLoadStarted) {
        return;
      }

      this.initialLoadStarted = true;

      if (!user || !user.role) {
        console.log(
          '[NEWS] Auth đã hoàn tất nhưng không có user.',
        );

        this.newsTransferResult = {
          status: 'empty',
        };

        this.markRequestCompleted('news');

        return;
      }

   
      this.fetchNews();
    });
  }

  // =====================================================
  // SERVER INITIALIZATION
  // =====================================================

  private initializeServer(): void {
    this.resetCompletedRequests();


    this.pendingTaskCompleted = false;

    this.removePendingTask = this.pendingTasks.add();

    console.log(
      '[NEWS SSR] Bắt đầu chờ các request.',
    );

    
    this.store.dispatch(
      CategoryActions.loadCategoryOptions(),
    );

   
  }

  // =====================================================
  // BROWSER INITIALIZATION
  // =====================================================

  private initializeBrowser(
    hasTransferData: boolean,
  ): void {
    if (hasTransferData) {
      // Đã khôi phục dữ liệu SSR.
      // Không gọi lại API ban đầu.
      this.skipInitialFetch = true;
      this.initialLoadStarted = false;

      console.log(
        '[NEWS] Browser sử dụng dữ liệu TransferState.',
      );

      return;
    }

   
    this.resetCompletedRequests();

    this.store.dispatch(
      CategoryActions.loadCategoryOptions(),
    );

    console.log(
      '[NEWS] Không có TransferState, Browser tự tải dữ liệu.',
    );
  }

  // =====================================================
  // RESET REQUEST STATE
  // =====================================================

  private resetCompletedRequests(): void {
    this.completedRequests.set(new Set());

    this.requiredRequests.set([
      'news',
      'categories',
    ]);

    this.newsTransferResult = null;

    this.categoryTransferResult = null;

    this.transferSaved = false;

    this.ssrReady.set(false);
  }

  // =====================================================
  // MARK REQUEST COMPLETED
  // =====================================================

  private markRequestCompleted(name: string): void {
    this.completedRequests.update((current) => {
      if (current.has(name)) {
        return current;
      }

      const next = new Set(current);

      next.add(name);

      return next;
    });

    console.log(
      '[NEWS SSR] Request completed:',
      name,
      {
        completed: [...this.completedRequests()],
        required: this.requiredRequests(),
      },
    );

    if (this.hasLoadedPage()) {
      this.onAllRequestsCompleted();
    }
  }

  // =====================================================
  // TRANSFER STATE LISTENERS
  // =====================================================

  private initializeTransferListeners(): void {
    // ---------------------------------------------------
    // NEWS SUCCESS
    // ---------------------------------------------------

    this.actions$
      .pipe(
        ofType(NewsActions.loadNewsSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((action) => {
        this.newsTransferResult = {
          status: 'success',
          response: action.response,
        };

        this.markRequestCompleted('news');
      });

    // ---------------------------------------------------
    // NEWS FAILURE
    // ---------------------------------------------------

    this.actions$
      .pipe(
        ofType(NewsActions.loadNewsFailure),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((action) => {
        this.newsTransferResult = {
          status: 'failure',
          error: action.error,
        };

        this.markRequestCompleted('news');
      });

    // ---------------------------------------------------
    // CATEGORY SUCCESS
    // ---------------------------------------------------

    this.actions$
      .pipe(
        ofType(CategoryActions.loadCategoryOptionsSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((action) => {
        this.categoryTransferResult = {
          status: 'success',
          options: action.options,
        };

        this.markRequestCompleted('categories');
      });

    // ---------------------------------------------------
    // CATEGORY FAILURE
    // ---------------------------------------------------

    this.actions$
      .pipe(
        ofType(CategoryActions.loadCategoryOptionsFailure),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((action) => {
        this.categoryTransferResult = {
          status: 'failure',
          error: action.error,
        };

        this.markRequestCompleted('categories');
      });
  }

  // =====================================================
  // ALL REQUESTS COMPLETED
  // =====================================================

  private onAllRequestsCompleted(): void {
    if (!this.hasLoadedPage()) {
      return;
    }

    // Cần có đủ kết quả của cả hai request.
    if (
      !this.newsTransferResult ||
      !this.categoryTransferResult
    ) {
      return;
    }

    // ---------------------------------------------------
    // SAVE TRANSFER STATE ON SERVER
    // ---------------------------------------------------

    if (this.isServer && !this.transferSaved) {
      const transferData: NewsPageTransfer = {
        news: this.newsTransferResult,
        categories: this.categoryTransferResult,
      };

      this.transferState.set(
        NEWS_PAGE_TRANSFER_KEY,
        transferData,
      );

      this.transferSaved = true;

      console.log(
        '[NEWS TRANSFER STATE] Đã lưu dữ liệu SSR:',
        transferData,
      );
    }

    // ---------------------------------------------------
    // MARK PAGE READY
    // ---------------------------------------------------

    this.ssrReady.set(true);

    console.log(
      '[NEWS SSR] Tất cả request đã hoàn tất.',
      {
        completed: [...this.completedRequests()],
        required: this.requiredRequests(),
        ssrReady: this.ssrReady(),
      },
    );

    // ---------------------------------------------------
    // RELEASE SSR PENDING TASK
    // ---------------------------------------------------

    if (
      this.isServer &&
      !this.pendingTaskCompleted
    ) {
      this.pendingTaskCompleted = true;

      this.removePendingTask?.();

      this.removePendingTask = null;

      console.log(
        '[NEWS SSR] Đã giải phóng PendingTask.',
      );
    }
  }

  // =====================================================
  // RESTORE TRANSFER STATE - BROWSER
  // =====================================================

  private restoreTransferState(): boolean {
    if (!this.isBrowser) {
      return false;
    }

    if (
      !this.transferState.hasKey(
        NEWS_PAGE_TRANSFER_KEY,
      )
    ) {
      console.log(
        '[NEWS TRANSFER STATE] Không tìm thấy dữ liệu SSR.',
      );

      return false;
    }

    const transfer = this.transferState.get(
      NEWS_PAGE_TRANSFER_KEY,
      null as unknown as NewsPageTransfer,
    );

    if (!transfer) {
      return false;
    }

    // Đánh dấu trước khi dispatch để tránh fetch trùng.
    this.skipInitialFetch = true;

    // Xóa key sau khi đã lấy dữ liệu.
    this.transferState.remove(
      NEWS_PAGE_TRANSFER_KEY,
    );

    console.log(
      '[NEWS TRANSFER STATE] Khôi phục dữ liệu SSR:',
      transfer,
    );

    // ---------------------------------------------------
    // RESTORE NEWS
    // ---------------------------------------------------

    if (transfer.news.status === 'success') {
      this.store.dispatch(
        NewsActions.loadNewsSuccess({
          response: transfer.news.response,
        }),
      );
    } else if (transfer.news.status === 'failure') {
      this.store.dispatch(
        NewsActions.loadNewsFailure({
          error: transfer.news.error,
        }),
      );
    } else {
      this.newsTransferResult = {
        status: 'empty',
      };

      this.markRequestCompleted('news');
    }

    // ---------------------------------------------------
    // RESTORE CATEGORY
    // ---------------------------------------------------

    if (transfer.categories.status === 'success') {
      this.store.dispatch(
        CategoryActions.loadCategoryOptionsSuccess({
          options: transfer.categories.options,
        }),
      );
    } else {
      this.store.dispatch(
        CategoryActions.loadCategoryOptionsFailure({
          error: transfer.categories.error,
        }),
      );
    }

    console.log(
      '[NEWS TRANSFER STATE] Đã khôi phục dữ liệu vào NgRx.',
    );

    return true;
  }

  // =====================================================
  // BUILD NEWS QUERY
  // =====================================================

  private buildQuery(page = 1): NewsQuery {
    const query: NewsQuery = {
      page,
      limit: this.PER_PAGE,
      filter: this.roleFilter(),
    };

    const keyword = this.search().trim();

    if (keyword) {
      query.search = keyword;
    }

    const categoryId = this.catFilter();

    if (categoryId) {
      query.categoryId = categoryId;
    }

    return query;
  }

  // =====================================================
  // LOAD NEWS
  // =====================================================

  fetchNews(): void {
    console.log('========== FETCH NEWS ==========');

    console.log(
      '[FETCH NEWS] currentUser:',
      this.currentUser(),
    );

    console.log(
      '[FETCH NEWS] authUser:',
      this.authUser(),
    );

    console.log(
      '[FETCH NEWS] currentUserRole:',
      this.currentUserRole(),
    );

    if (!this.currentUser()) {
      console.warn(
        '[FETCH NEWS] Chưa có người dùng đăng nhập.',
      );

      return;
    }

    if (this.forbiddenError()) {
      return;
    }

    console.log(
      '[FETCH NEWS] currentPage:',
      this.currentPage(),
    );

    this.fetchPage(this.currentPage() || 1);
  }

  private fetchPage(page: number): void {
    console.log('========== FETCH PAGE ==========');

    console.log(
      '[FETCH PAGE] currentUser:',
      this.currentUser(),
    );

    console.log(
      '[FETCH PAGE] page:',
      page,
    );

    console.log(
      '[FETCH PAGE] query:',
      this.buildQuery(page),
    );

    if (!this.currentUser()) {
      console.warn(
        '[FETCH PAGE] Không tải tin vì currentUser rỗng.',
      );

      return;
    }

    if (this.forbiddenError()) {
      return;
    }

    this.store.dispatch(
      NewsActions.loadNews({
        query: this.buildQuery(page),
      }),
    );

    console.log(
      '[FETCH PAGE] Đã dispatch:',
      NewsActions.loadNews.type,
    );
  }

  // =====================================================
  // FILTERS / PAGINATION
  // =====================================================

  switchRoleFilter(key: NewsFilter): void {
    this.roleFilter.set(key);
    this.fetchPage(1);
  }

  onSearch(value: string): void {
    this.search.set(value);
    this.fetchPage(1);
  }

  changeCategory(categoryId: string): void {
    this.catFilter.set(categoryId || '');
    this.fetchPage(1);
  }

  changePage(page: number): void {
    if (
      page < 1 ||
      page > this.totalPages()
    ) {
      return;
    }

    this.fetchPage(page);
  }

  // =====================================================
  // DISPLAY HELPERS
  // =====================================================

  getUserName(
    userId: number | string | null | undefined,
  ): string {
    if (userId == null) {
      return '—';
    }

    const user = this.news()
      .flatMap((item) => [
        item.author,
        item.reviewer,
      ])
      .find(
        (candidate) =>
          String(candidate?.user_id) === String(userId),
      );

    if (user?.username) {
      return user.username;
    }

    const currentUser = this.currentUser();

    if (
      currentUser &&
      String(currentUser.id) === String(userId)
    ) {
      return currentUser.name;
    }

    return 'Người dùng';
  }

  getCategoryName(item: NewsData): string {
    return item.category?.name ?? 'Chưa phân loại';
  }

  getTagNames(item: NewsData): string[] {
    return (item.news_tags ?? [])
      .map((relation) => relation.tag?.name)
      .filter(
        (name): name is string => !!name,
      );
  }

  formatViews(value: number | string): string {
    const views = Number(value) || 0;

    if (views >= 1000) {
      return `${Math.round(views / 1000)}K`;
    }

    return views > 0 ? String(views) : '—';
  }

  formatDate(
    value: Date | string | null,
  ): string {
    if (!value) {
      return '—';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return String(value);
    }

    return date.toLocaleString('vi-VN');
  }

  tabCount(tab: TabDef): number {
    return this.countsByFilter()[tab.key] ?? 0;
  }

  categoryCount(categoryId: string): number {
    return this.news().filter(
      (item) =>
        String(item.category_id) === String(categoryId),
    ).length;
  }

  categoryTotalCount(): number {
    return this.news().length;
  }

  // =====================================================
  // ACTIONS BY STATUS / ROLE
  // =====================================================

  getActions(row: NewsData): NewsAction[] {
    const actions: NewsAction[] = [];

    const role = this.currentUserRole();

    const userId = this.currentUser()?.id;

    if (!role || userId == null) {
      return ['view'];
    }

    const isAdmin =
      role === 'admin' ||
      role === 'super_admin';

    const isEditor = role === 'editor';

    const isAuthor =
      String(row.author_id) === String(userId);

    const isReviewer =
      row.reviewer_id != null &&
      String(row.reviewer_id) === String(userId);

    const hasRequirement =
      !!row.requirement_note?.trim();

    if (row.status === 'published') {
      actions.push('view');

      if (isAdmin || isEditor) {
        actions.push('unpublish');
      }

      if (role === 'author' && isAuthor) {
        actions.push(
          hasRequirement ? 'unrequire' : 'require',
        );
      }
    }

    else if (row.status === 'submitted') {
      actions.push('view');

      if (isAdmin || isEditor) {
        actions.push('apply');
      }

      if (role === 'author' && isAuthor) {
        actions.push('unsubmitted');
      }
    }

    else if (row.status === 'processing') {
  actions.push('view');

  const isStaff =
    isAdmin ||
    isEditor 
   

  // REVIEWER: Admin / Editor / Super Admin
  if (isStaff && isReviewer) {
    actions.push(
      'edit',
      'publish',
      'schedule',
    );

    // Chỉ trả bài nếu reviewer không đồng thời là tác giả
    if (!isAuthor) {
      actions.push('return');
    }
  }

  // AUTHOR: Admin / Editor / Super Admin
  // Là tác giả nhưng không phải reviewer
  if (isStaff && isAuthor && !isReviewer) {
    actions.push(
      hasRequirement ? 'unrequire' : 'require',
    );
  }
}

    else if (row.status === 'scheduled') {
      actions.push('view');

      if (isAdmin || isEditor) {
        actions.push(
          'publish',
          'unschedule',
        );
      }

      if (role === 'author' && isAuthor) {
        actions.push(
          hasRequirement ? 'unrequire' : 'require',
        );
      }
    }

    else if (row.status === 'draft') {
      actions.push('view');

      if (role === 'author' && isAuthor) {
        actions.push(
          'edit',
          'submitted',
          'delete',
        );
      }

      if (isAdmin || isEditor) {
        actions.push(
          'edit',
          'publish',
          'schedule',
        );
      }

      actions.push('delete');
    }

    else if (row.status === 'returned') {
      actions.push('view');

      if (isAuthor && hasRequirement) {
        actions.push('unrequire');
      }

      if (role === 'author' && isAuthor) {
        actions.push(
          'edit',
          'submitted',
          'delete',
        );
      }

      if (isAdmin || isEditor) {
        actions.push(
          'edit',
          'publish',
          'schedule',
        );
      }
    }

    return [...new Set(actions)];
  }

  // =====================================================
  // WORKFLOW
  // =====================================================

  applyNews(row: NewsData): void {
    this.store.dispatch(
      NewsActions.applyNews({
        id: String(row.news_id),
      }),
    );
  }

  publishNews(row: NewsData): void {
    this.store.dispatch(
      NewsActions.publishNews({
        id: String(row.news_id),
      }),
    );
  }

  unPublishNews(row: NewsData): void {
    this.store.dispatch(
      NewsActions.unpublishNews({
        id: String(row.news_id),
      }),
    );
  }

  submitNews(row: NewsData): void {
    this.store.dispatch(
      NewsActions.submitNews({
        id: String(row.news_id),
      }),
    );
  }

  unsubmitNews(row: NewsData): void {
    this.store.dispatch(
      NewsActions.unsubmitNews({
        id: String(row.news_id),
      }),
    );
  }

  // =====================================================
  // RETURN NEWS
  // =====================================================

  confirmReturn(): void {
    const item = this.returnItem;

    const note = this.returnNote.trim();

    if (!item || !note) {
      return;
    }

    const dto: NewsNoteDto = { note };

    this.store.dispatch(
      NewsActions.returnNewsToAuthor({
        id: String(item.news_id),
        dto,
      }),
    );

    this.returnItem = null;
    this.returnNote = '';
  }

  // =====================================================
  // REQUIRE NEWS EDIT
  // =====================================================

  requireNews(row: NewsData): void {
    this.requiredItem = row;
    this.requiredNote = '';
  }

  confirmRequire(): void {
    const item = this.requiredItem;

    const note = this.requiredNote.trim();

    if (!item || !note) {
      return;
    }

    const dto: NewsNoteDto = { note };

    this.store.dispatch(
      NewsActions.requireNewsEdit({
        id: String(item.news_id),
        dto,
      }),
    );

    this.requiredItem = null;
    this.requiredNote = '';
  }

  unrequireNews(row: NewsData): void {
    this.store.dispatch(
      NewsActions.unrequireNewsEdit({
        id: String(row.news_id),
      }),
    );
  }

  // =====================================================
  // DELETE
  // =====================================================

  deleteNews(row: NewsData): void {
    this.store.dispatch(
      NewsActions.deleteNews({
        id: String(row.news_id),
      }),
    );
  }

  // =====================================================
  // SCHEDULE
  // =====================================================

  openSchedule(row: NewsData): void {
    this.scheduleItem = row;

    const tomorrow = new Date();

    tomorrow.setDate(
      tomorrow.getDate() + 1,
    );

    const year = tomorrow.getFullYear();

    const month = String(
      tomorrow.getMonth() + 1,
    ).padStart(2, '0');

    const day = String(
      tomorrow.getDate(),
    ).padStart(2, '0');

    this.scheduleDate = `${year}-${month}-${day}`;

    this.scheduleTime = '08:00';
  }

  confirmSchedule(): void {
    const item = this.scheduleItem;

    if (
      !item ||
      !this.scheduleDate ||
      !this.scheduleTime
    ) {
      return;
    }

    const scheduledAt = new Date(
      `${this.scheduleDate}T${this.scheduleTime}`,
    );

    if (Number.isNaN(scheduledAt.getTime())) {
      return;
    }

    const dto: ScheduleNewsDto = {
      scheduledAt: scheduledAt.toISOString(),
    };

    this.store.dispatch(
      NewsActions.scheduleNews({
        id: String(item.news_id),
        dto,
      }),
    );

    this.scheduleItem = null;
  }

  unschedule(row: NewsData): void {
    this.store.dispatch(
      NewsActions.unscheduleNews({
        id: String(row.news_id),
      }),
    );
  }

  // =====================================================
  // EDITOR
  // =====================================================

  openViewer(row: NewsData): void {
    this.editorViewOnly = true;
    this.editingNews = row;
    this.editorOpen = true;
  }

  openEditor(row?: NewsData): void {
    this.editorViewOnly = false;
    this.editingNews = row ?? null;
    this.editorOpen = true;
  }

  closeEditor(): void {
    this.editorOpen = false;
    this.editingNews = null;

    this.store.dispatch(
      NewsActions.clearSelectedNews(),
    );

    this.fetchNews();
  }

  // =====================================================
  // HELPERS
  // =====================================================

  sameId(
    first: number | string | null | undefined,
    second: number | string | null | undefined,
  ): boolean {
    if (first == null || second == null) {
      return first == null && second == null;
    }

    return String(first) === String(second);
  }

  getThumbnailUrl(
    thumbnail: string | null | undefined,
  ): string {
    if (!thumbnail) {
      return '';
    }

    if (/^https?:\/\//i.test(thumbnail)) {
      return thumbnail;
    }

    return `${this.API_URL}/${thumbnail.replace(/^\/+/, '')}`;
  }

  onImageError(
    event: Event,
    thumbnail: string | null | undefined,
  ): void {
    console.error(
      'Không tải được ảnh:',
      thumbnail,
    );

    console.error(
      'URL ảnh:',
      (event.target as HTMLImageElement).src,
    );
  }

toEditorBlocks(
  blocks: NewsContentBlock[] | null | undefined,
): EditorBlock[] {
  return (blocks ?? []).map((block, index) => ({
    id: Number(block.block_id ?? index + 1),
    position: Number(block.position),
    type: block.type as BlockType,
    content: block.content ?? '',
    imageFile: null,
  }));
}

  toInitialTagIds(
    newsTags: NewsData['news_tags'] | null | undefined,
  ): Array<number | string> {
    return (newsTags ?? []).map(
      (item) => item.tag_id,
    );
  }

  closeForbiddenError(): void {
  this.store.dispatch(
    NewsActions.dismissForbiddenError(),
  );
}
}
