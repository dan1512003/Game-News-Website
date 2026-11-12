
import {
  DatePipe,
  DecimalPipe,
  isPlatformBrowser,
} from '@angular/common';

import {
  afterNextRender,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  HostListener,
  inject,
  OnInit,
  PLATFORM_ID,
  signal,
  computed,
  ViewChild,
  PendingTasks,
  TransferState,
  makeStateKey,
} from '@angular/core';

import { Action, Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

// API ERROR
import {
  ApiPageError,
  toApiPageError,
} from '../../../shared/utils/api-error.util';

import { ApiErrorResponse } from '../../../shared/models/auth/auth.model';

// NEWS
import * as NewsActions from '../../../store/news/news.actions';

import {
  selectNewsDashboardStats,
  selectNewsDashboardStatsLoading,
} from '../../../store/news/news.selectors';

// COMMENT
import * as CommentActions from '../../../store/comment/comment.actions';

import {
  selectCommentDashboardStats,
  selectCommentDashboardStatsLoading,
} from '../../../store/comment/comment.selectors';

// USER
import * as UserActions from '../../../store/users/users.actions';

import {
  selectUserDashboardStats,
  selectUserDashboardStatsLoading,
} from '../../../store/users/users.selectors';

// CATEGORY
import * as CategoryActions from '../../../store/category/category.actions';

import {
  selectCategoryDashboardStats,
  selectCategoryDashboardStatsLoading,
} from '../../../store/category/category.selectors';

// TAG
import * as TagActions from '../../../store/tag/tag.actions';

import {
  selectTagDashboardStats,
  selectTagDashboardStatsLoading,
} from '../../../store/tag/tag.selectors';

// NOTIFICATION
import * as NotificationActions from '../../../store/notifications/store/notification.actions';

import {
  selectActivities,
  selectNotificationLoading,
  selectNotificationError,
  selectDailyViews,
  selectTotalDailyViews,
} from '../../../store/notifications/store/notification.selectors';

// ============================================================
// DASHBOARD TRANSFER STATE
// ============================================================

type DashboardRequestName =
  | 'news'
  | 'comment'
  | 'user'
  | 'category'
  | 'tag'
  | 'activities'
  | 'dailyViews';

type DashboardRequestAction =
  | ReturnType<typeof NewsActions.loadNewsDashboardStatsSuccess>
  | ReturnType<typeof NewsActions.loadNewsDashboardStatsFailure>
  | ReturnType<typeof CommentActions.loadCommentDashboardStatsSuccess>
  | ReturnType<typeof CommentActions.loadCommentDashboardStatsFailure>
  | ReturnType<typeof UserActions.loadUserDashboardStatsSuccess>
  | ReturnType<typeof UserActions.loadUserDashboardStatsFailure>
  | ReturnType<typeof CategoryActions.loadCategoryDashboardStatsSuccess>
  | ReturnType<typeof CategoryActions.loadCategoryDashboardStatsFailure>
  | ReturnType<typeof TagActions.loadTagDashboardStatsSuccess>
  | ReturnType<typeof TagActions.loadTagDashboardStatsFailure>
  | ReturnType<typeof NotificationActions.loadActivitiesSuccess>
  | ReturnType<typeof NotificationActions.loadActivitiesFailure>
  | ReturnType<typeof NotificationActions.loadDailyViewsSuccess>
  | ReturnType<typeof NotificationActions.loadDailyViewsFailure>;

interface DashboardTransferPayload {
  results: Partial<
    Record<DashboardRequestName, DashboardRequestAction>
  >;
}

const DASHBOARD_TRANSFER_KEY =
  makeStateKey<DashboardTransferPayload>(
    'gamezone-dashboard-initial-data',
  );

const DASHBOARD_REQUESTS: DashboardRequestName[] = [
  'news',
  'comment',
  'user',
  'category',
  'tag',
  'activities',
  'dailyViews',
];

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [DatePipe, DecimalPipe],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class Dashboard implements OnInit {
  private readonly store = inject(Store);
  private readonly actions$ = inject(Actions);
  private readonly destroyRef = inject(DestroyRef);

  private readonly platformId = inject(PLATFORM_ID);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly transferState = inject(TransferState);
  private readonly pendingTasks = inject(PendingTasks);

  @ViewChild('chartContainer')
  chartContainer!: ElementRef<HTMLDivElement>;

  readonly currentDate = new Date();

  // ============================================================
  // BROWSER / SSR
  // ============================================================

  private get isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
  }

  private get isServer(): boolean {
    return !this.isBrowser;
  }

  private dispatchBrowser(action: Action): void {
    if (!this.isBrowser) {
      return;
    }

    this.store.dispatch(action);
  }

  // ============================================================
  // DEBUG HELPERS
  // ============================================================

  /**
   * Log kết quả từng request.
   *
   * ApiErrorResponse:
   * - statusCode
   * - message
   * - path
   * - timestamp
   */
  private logRequest(
    name: DashboardRequestName,
    action: DashboardRequestAction,
  ): void {
    const isFailure = action.type.endsWith('Failure');

    const error = isFailure
      ? (
          action as Action & {
            error?: ApiErrorResponse;
          }
        ).error
      : null;

    const details = {
      request: name,
      actionType: action.type,
      result: isFailure ? 'FAILURE' : 'SUCCESS',

      statusCode: error?.statusCode ?? null,
      message: error?.message ?? null,
      path: error?.path ?? null,
      timestamp: error?.timestamp ?? null,

      error,
      action,

      platform: this.isServer ? 'SSR' : 'BROWSER',
      time: new Date().toISOString(),
    };

    if (isFailure) {
      console.error(
        `[DASHBOARD][${name.toUpperCase()}] REQUEST FAILURE`,
        details,
      );
    } else {
      console.log(
        `[DASHBOARD][${name.toUpperCase()}] REQUEST SUCCESS`,
        details,
      );
    }
  }

  // ============================================================
  // INITIAL DASHBOARD REQUESTS
  // ============================================================

  private readonly completedRequests = signal<
    Set<DashboardRequestName>
  >(new Set());

  private readonly requiredRequests =
    DASHBOARD_REQUESTS.length;

  readonly hasLoadedDashboard = computed(
    () =>
      this.completedRequests().size >=
      this.requiredRequests,
  );

  private readonly requestErrors = signal<
    Partial<Record<DashboardRequestName, ApiErrorResponse>>
  >({});

  private readonly ssrResults: Partial<
    Record<DashboardRequestName, DashboardRequestAction>
  > = {};

  private pendingTaskCleanup: (() => void) | null = null;

  private ssrTransferCompleted = false;

  // ============================================================
  // PAGE LOADING
  // ============================================================

  readonly pageLoading = computed(() => {
    return (
      !this.hasLoadedDashboard() ||
      this.newsStatsLoading() ||
      this.commentStatsLoading() ||
      this.userStatsLoading() ||
      this.categoryStatsLoading() ||
      this.tagStatsLoading() ||
      this.activitiesLoading()
    );
  });

  // ============================================================
  // PAGE ERROR
  // ============================================================

  /**
   * ApiErrorResponse -> ApiPageError
   *
   * ApiErrorResponse:
   * statusCode, message, path, timestamp
   *
   * ApiPageError:
   * status, name, message
   */
  readonly pageError = computed<ApiPageError | null>(() => {
    const errors = this.requestErrors();

    const error =
      errors.news ??
      errors.comment ??
      errors.user ??
      errors.category ??
      errors.tag ??
      errors.activities ??
      errors.dailyViews ??
      null;

    const result = error
      ? toApiPageError(error)
      : null;

    console.log(
      '[DASHBOARD][PAGE ERROR COMPUTED]',
      {
        rawError: error,

        backendError: error
          ? {
              statusCode: error.statusCode,
              message: error.message,
              path: error.path,
              timestamp: error.timestamp,
            }
          : null,

        pageError: result
          ? {
              status: result.status,
              name: result.name,
              message: result.message,
            }
          : null,

        hasError: !!result,
      },
    );

    return result;
  });

  // ============================================================
  // DEBUG REQUEST ERRORS
  // ============================================================

  private logRequestErrors(): void {
    const errors = this.requestErrors();

    console.group(
      '[DASHBOARD DEBUG] REQUEST ERRORS',
    );

    for (const name of DASHBOARD_REQUESTS) {
      const error = errors[name];

      console.log(
        `[${name.toUpperCase()}]`,
        {
          hasError: !!error,
          statusCode: error?.statusCode ?? null,
          message: error?.message ?? null,
          path: error?.path ?? null,
          timestamp: error?.timestamp ?? null,
          error,
        },
      );
    }

    console.log(
      'Completed requests:',
      [...this.completedRequests()],
    );

    console.log(
      'Total completed:',
      this.completedRequests().size,
    );

    console.log(
      'Required requests:',
      this.requiredRequests,
    );

    console.groupEnd();
  }

  // ============================================================
  // MARK REQUEST COMPLETED
  // ============================================================

  private markRequestCompleted(
    name: DashboardRequestName,
    action: DashboardRequestAction,
  ): void {
    const completed = this.completedRequests();

    const alreadyCompleted = completed.has(name);

    const isFailure = action.type.endsWith('Failure');

    console.log(
      '[DASHBOARD][ACTION RECEIVED]',
      {
        request: name,
        actionType: action.type,
        alreadyCompleted,
        isFailure,
        platform: this.isServer ? 'SSR' : 'BROWSER',
        action,
      },
    );

    // Tránh xử lý lại request đã hoàn thành.
    if (alreadyCompleted) {
      console.warn(
        `[DASHBOARD][${name.toUpperCase()}] REQUEST ALREADY COMPLETED - BỎ QUA`,
        action,
      );

      return;
    }

    if (isFailure) {
      const error = (
        action as Action & {
          error: ApiErrorResponse;
        }
      ).error;

      this.logRequest(name, action);

      this.requestErrors.update(current => ({
        ...current,
        [name]: error,
      }));
    } else {
      this.logRequest(name, action);

      this.requestErrors.update(current => {
        const next = { ...current };

        delete next[name];

        return next;
      });
    }

    this.completedRequests.update(current => {
      const next = new Set(current);

      next.add(name);

      return next;
    });

    this.logRequestErrors();

    // Chỉ SSR lưu action vào TransferState.
    if (this.isServer) {
      this.ssrResults[name] = action;

      this.completeSsrTransferIfReady();
    }
  }

  // ============================================================
  // COMPLETE SSR TRANSFER
  // ============================================================

  private completeSsrTransferIfReady(): void {
    if (this.ssrTransferCompleted) {
      return;
    }

    if (!this.hasLoadedDashboard()) {
      return;
    }

    const hasAllResults = DASHBOARD_REQUESTS.every(
      name => !!this.ssrResults[name],
    );

    if (!hasAllResults) {
      console.error(
        '[DASHBOARD][SSR] Thiếu kết quả TransferState',
        {
          completed: [...this.completedRequests()],
          ssrResults: this.ssrResults,
        },
      );

      return;
    }

    this.transferState.set(
      DASHBOARD_TRANSFER_KEY,
      {
        results: { ...this.ssrResults },
      },
    );

    this.ssrTransferCompleted = true;

    console.log(
      '[DASHBOARD][SSR] Đã lưu đủ 7 kết quả vào TransferState',
      {
        requests: Object.keys(this.ssrResults),
        errors: this.requestErrors(),
      },
    );

    this.releasePendingTask();
  }

  // ============================================================
  // RELEASE PENDING TASK
  // ============================================================

  private releasePendingTask(): void {
    if (!this.pendingTaskCleanup) {
      return;
    }

    this.pendingTaskCleanup();

    this.pendingTaskCleanup = null;

    console.log(
      '[DASHBOARD][SSR] PendingTasks đã được giải phóng',
    );
  }

  // ============================================================
  // NEWS DASHBOARD SELECTORS
  // ============================================================

  readonly newsStats = this.store.selectSignal(
    selectNewsDashboardStats,
  );

  readonly newsStatsLoading = this.store.selectSignal(
    selectNewsDashboardStatsLoading,
  );

  // ============================================================
  // COMMENT DASHBOARD SELECTORS
  // ============================================================

  readonly commentStats = this.store.selectSignal(
    selectCommentDashboardStats,
  );

  readonly commentStatsLoading = this.store.selectSignal(
    selectCommentDashboardStatsLoading,
  );

  // ============================================================
  // USER DASHBOARD SELECTORS
  // ============================================================

  readonly userStats = this.store.selectSignal(
    selectUserDashboardStats,
  );

  readonly userStatsLoading = this.store.selectSignal(
    selectUserDashboardStatsLoading,
  );

  // ============================================================
  // CATEGORY DASHBOARD SELECTORS
  // ============================================================

  readonly categoryStats = this.store.selectSignal(
    selectCategoryDashboardStats,
  );

  readonly categoryStatsLoading = this.store.selectSignal(
    selectCategoryDashboardStatsLoading,
  );

  // ============================================================
  // TAG DASHBOARD SELECTORS
  // ============================================================

  readonly tagStats = this.store.selectSignal(
    selectTagDashboardStats,
  );

  readonly tagStatsLoading = this.store.selectSignal(
    selectTagDashboardStatsLoading,
  );

  // ============================================================
  // NOTIFICATION SELECTORS
  // ============================================================

  readonly activities = this.store.selectSignal(
    selectActivities,
  );

  readonly activitiesLoading = this.store.selectSignal(
    selectNotificationLoading,
  );

  readonly activitiesError = this.store.selectSignal(
    selectNotificationError,
  );

  // ============================================================
  // DAILY VIEWS
  // ============================================================

  readonly dailyViews = this.store.selectSignal(
    selectDailyViews,
  );

  readonly totalDailyViews = this.store.selectSignal(
    selectTotalDailyViews,
  );

  // ============================================================
  // TRENDING NEWS
  // ============================================================

  readonly trendingNews = () =>
    this.newsStats()?.topViewed ?? [];

  // ============================================================
  // ACTIVITY ICON
  // ============================================================

  getActivityIcon(type: string): string {
    switch (type) {
      case 'NEWS':
        return '📰';

      case 'USER':
        return '👤';

      case 'COMMENT':
        return '💬';

      default:
        return '🔔';
    }
  }

  // ============================================================
  // CHART DATA
  // ============================================================

  readonly viewData = () =>
    this.dailyViews().map(
      item => Number(item.totalViews) || 0,
    );

  readonly days = () =>
    this.dailyViews().map(
      item => new Date(`${item.date}T00:00:00`),
    );

  W = 0;

  readonly H = 80;

  padLeft = 0;

  padRight = 0;

  lineD = '';

  areaD = '';

  private readonly API_URL = 'http://localhost:3002';

  // ============================================================
  // CONSTRUCTOR
  // ============================================================

  constructor() {
    // ========================================================
    // INITIALIZE CHART
    // ========================================================

    afterNextRender(() => {
      if (!this.isBrowser) {
        return;
      }

      this.updateWidthAndChart();

      this.cdr.detectChanges();
    });

    effect(() => {
      const views = this.dailyViews();

      console.log(
        '[DASHBOARD] Daily views thay đổi:',
        views,
      );

      if (!this.isBrowser) {
        return;
      }

      this.updateWidthAndChart();
    });

    // ========================================================
    // DEBUG REQUEST ERRORS
    // ========================================================

    effect(() => {
      this.logRequestErrors();
    });

    // ========================================================
    // DEBUG PAGE ERROR
    // ========================================================

    effect(() => {
      const error = this.pageError();

      console.group(
        '[DASHBOARD DEBUG] PAGE ERROR',
      );

      console.log('pageError:', error);

      console.log(
        'status:',
        error?.status ?? null,
      );

      console.log(
        'name:',
        error?.name ?? null,
      );

      console.log(
        'message:',
        error?.message ?? null,
      );

      console.groupEnd();
    });

    // ========================================================
    // NEWS STATS
    // ========================================================

    this.actions$
      .pipe(
        ofType(
          NewsActions.loadNewsDashboardStatsSuccess,
          NewsActions.loadNewsDashboardStatsFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(action => {
        this.markRequestCompleted('news', action);
      });

    // ========================================================
    // COMMENT STATS
    // ========================================================

    this.actions$
      .pipe(
        ofType(
          CommentActions.loadCommentDashboardStatsSuccess,
          CommentActions.loadCommentDashboardStatsFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(action => {
        this.markRequestCompleted('comment', action);
      });

    // ========================================================
    // USER STATS
    // ========================================================

    this.actions$
      .pipe(
        ofType(
          UserActions.loadUserDashboardStatsSuccess,
          UserActions.loadUserDashboardStatsFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(action => {
        this.markRequestCompleted('user', action);
      });

    // ========================================================
    // CATEGORY STATS
    // ========================================================

    this.actions$
      .pipe(
        ofType(
          CategoryActions.loadCategoryDashboardStatsSuccess,
          CategoryActions.loadCategoryDashboardStatsFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(action => {
        this.markRequestCompleted('category', action);
      });

    // ========================================================
    // TAG STATS
    // ========================================================

    this.actions$
      .pipe(
        ofType(
          TagActions.loadTagDashboardStatsSuccess,
          TagActions.loadTagDashboardStatsFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(action => {
        this.markRequestCompleted('tag', action);
      });

    // ========================================================
    // ACTIVITIES
    // ========================================================

    this.actions$
      .pipe(
        ofType(
          NotificationActions.loadActivitiesSuccess,
          NotificationActions.loadActivitiesFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(action => {
        this.markRequestCompleted('activities', action);
      });

    // ========================================================
    // DAILY VIEWS
    // ========================================================

    this.actions$
      .pipe(
        ofType(
          NotificationActions.loadDailyViewsSuccess,
          NotificationActions.loadDailyViewsFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(action => {
        this.markRequestCompleted('dailyViews', action);
      });

    // ========================================================
    // WEBSOCKET ACTION LOG
    // ========================================================

    this.actions$
      .pipe(
        ofType(
          NotificationActions.updateDailyViews,
          NotificationActions.addActivity,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(action => {
        console.log(
          '[DASHBOARD] WebSocket notification:',
          action,
        );
      });

    // ========================================================
    // DESTROY
    // ========================================================

    this.destroyRef.onDestroy(() => {
      console.log(
        '[DASHBOARD] Component destroyed',
      );

      this.releasePendingTask();

      if (!this.isBrowser) {
        return;
      }

      this.dispatchBrowser(
        NotificationActions.disconnectNotifications(),
      );
    });
  }

  // ============================================================
  // INIT
  // ============================================================

  ngOnInit(): void {
    console.log(
      '[DASHBOARD] Bắt đầu khởi tạo Dashboard',
      {
        platform: this.isServer ? 'SSR' : 'BROWSER',
        hasTransferState: this.transferState.hasKey(
          DASHBOARD_TRANSFER_KEY,
        ),
      },
    );

    if (this.isServer) {
      this.initializeSsrDashboard();

      return;
    }

    this.initializeBrowserDashboard();
  }

  // ============================================================
  // SSR INITIAL LOAD
  // ============================================================

  private initializeSsrDashboard(): void {
    console.log(
      '[DASHBOARD][SSR] Bắt đầu tải 7 request',
    );

    this.completedRequests.set(new Set());

    this.requestErrors.set({});

    this.ssrTransferCompleted = false;

    this.pendingTaskCleanup =
      this.pendingTasks.add();

    this.dispatchInitialRequests();

    console.log(
      '[DASHBOARD][SSR] Đã dispatch các request ban đầu',
    );
  }

  // ============================================================
  // BROWSER INITIAL LOAD
  // ============================================================

  private initializeBrowserDashboard(): void {
    // ========================================================
    // TRANSFER STATE AVAILABLE
    // ========================================================

    if (
      this.transferState.hasKey(
        DASHBOARD_TRANSFER_KEY,
      )
    ) {
      console.log(
        '[DASHBOARD][BROWSER] Khôi phục dữ liệu từ SSR',
      );

      const payload = this.transferState.get(
        DASHBOARD_TRANSFER_KEY,
        { results: {} },
      );

      this.transferState.remove(
        DASHBOARD_TRANSFER_KEY,
      );

      this.completedRequests.set(new Set());

      this.requestErrors.set({});

      let restoredCount = 0;

      for (const name of DASHBOARD_REQUESTS) {
        const action = payload.results[name];

        if (!action) {
          console.error(
            `[DASHBOARD][BROWSER] Thiếu kết quả TransferState: ${name}`,
          );

          continue;
        }

        restoredCount++;

        console.log(
          `[DASHBOARD][BROWSER] Khôi phục ${name}`,
          action,
        );

        // Actions subscription sẽ tự nhận action,
        // cập nhật completedRequests và requestErrors.
        this.store.dispatch(action);
      }

      console.log(
        '[DASHBOARD][BROWSER] Hoàn tất khôi phục TransferState',
        {
          restoredCount,
          requiredRequests: this.requiredRequests,
        },
      );
    } else {
      // ======================================================
      // NO TRANSFER STATE
      // ======================================================

      console.warn(
        '[DASHBOARD][BROWSER] Không có TransferState - tải API',
      );

      this.completedRequests.set(new Set());

      this.requestErrors.set({});

      this.dispatchInitialRequests();
    }

    // WebSocket chỉ chạy trên Browser.
    this.dispatchBrowser(
      NotificationActions.connectNotifications(),
    );
  }

  // ============================================================
  // DISPATCH INITIAL REQUESTS
  // ============================================================

  private dispatchInitialRequests(): void {
    console.log(
      '[DASHBOARD] DISPATCH INITIAL REQUESTS',
      {
        requests: DASHBOARD_REQUESTS,
        platform: this.isServer ? 'SSR' : 'BROWSER',
      },
    );

    // NEWS
    this.store.dispatch(
      NewsActions.loadNewsDashboardStats(),
    );

    // COMMENT
    this.store.dispatch(
      CommentActions.loadCommentDashboardStats(),
    );

    // USER
    this.store.dispatch(
      UserActions.loadUserDashboardStats(),
    );

    // CATEGORY
    this.store.dispatch(
      CategoryActions.loadCategoryDashboardStats(),
    );

    // TAG
    this.store.dispatch(
      TagActions.loadTagDashboardStats(),
    );

    // ACTIVITIES
    this.store.dispatch(
      NotificationActions.loadActivities(),
    );

    // DAILY VIEWS
    this.store.dispatch(
      NotificationActions.loadDailyViews(),
    );
  }

  // ============================================================
  // THUMBNAIL URL
  // ============================================================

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

  // ============================================================
  // WINDOW RESIZE
  // ============================================================

  @HostListener('window:resize')
  onResize(): void {
    if (!this.isBrowser) {
      return;
    }

    this.updateWidthAndChart();
  }

  // ============================================================
  // UPDATE CHART WIDTH
  // ============================================================

  private updateWidthAndChart(): void {
    if (!this.isBrowser) {
      return;
    }

    const el = this.chartContainer?.nativeElement;

    if (!el) {
      return;
    }

    const style = window.getComputedStyle(el);

    this.padLeft =
      parseFloat(style.paddingLeft) || 0;

    this.padRight =
      parseFloat(style.paddingRight) || 0;

    const newWidth = el.clientWidth;

    if (newWidth <= 0) {
      return;
    }

    if (newWidth !== this.W) {
      this.W = newWidth;
    }

    this.calculateChart();
  }

  // ============================================================
  // CALCULATE CHART
  // ============================================================

  private calculateChart(): void {
    const data = this.viewData();

    if (data.length < 2 || this.W <= 0) {
      this.lineD = '';

      this.areaD = '';

      return;
    }

    const min = Math.min(...data);

    const max = Math.max(...data);

    const range = max - min || 1;

    const drawWidth = Math.max(
      0,
      this.W - this.padLeft - this.padRight,
    );

    const points = data.map((value, index) => {
      const x =
        this.padLeft +
        (index / (data.length - 1)) *
          drawWidth;

      const y =
        this.H -
        ((value - min) / range) * this.H;

      return `${x.toFixed(2)},${y.toFixed(2)}`;
    });

    const pathString = points.join(' L ');

    this.lineD = `M ${pathString}`;

    this.areaD =
      `M ${pathString} ` +
      `L ${this.W - this.padRight},${this.H} ` +
      `L ${this.padLeft},${this.H} Z`;
  }
}
