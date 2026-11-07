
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
  Inject,
  OnInit,
  PLATFORM_ID,
  signal,
  computed,
  ViewChild,
} from '@angular/core';

import { Action, Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

// API ERROR
import {
  ApiPageError,
  toApiPageError,
} from '../../../shared/utils/api-error.util';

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

  @Inject(PLATFORM_ID)
  private readonly platformId = inject(PLATFORM_ID);

  private readonly cdr = inject(ChangeDetectorRef);

  @ViewChild('chartContainer')
  chartContainer!: ElementRef<HTMLDivElement>;

  readonly currentDate = new Date();

  // ============================================================
  // BROWSER / SSR
  // ============================================================

  private get isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
  }

  private dispatchBrowser(action: Action): void {
    if (!this.isBrowser) {
      return;
    }

    this.store.dispatch(action);
  }

  // ============================================================
  // PAGE LOADING / PAGE ERROR
  // ============================================================

  private readonly completedRequests = signal<Set<string>>(
    new Set(),
  );

  private readonly requiredRequests = 6;

  readonly hasLoadedDashboard = computed(
    () => this.completedRequests().size >= this.requiredRequests,
  );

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

  readonly pageError = computed<ApiPageError | null>(() => {
    const error = this.activitiesError();

    return error ? toApiPageError(error) : null;
  });

  private markRequestCompleted(name: string): void {
    this.completedRequests.update(current => {
      const next = new Set(current);
      next.add(name);
      return next;
    });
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
  // DAILY VIEWS - NGRX STORE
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
  // CHART DATA - NGRX STORE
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

  private readonly API_URL = 'http://localhost:3001';

  // ============================================================
  // CONSTRUCTOR
  // ============================================================

  constructor() {
    // ========================================================
    // KHỞI TẠO CHART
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
        this.markRequestCompleted('news');

        if (
          action.type ===
          NewsActions.loadNewsDashboardStatsSuccess.type
        ) {
          console.log(
            '✅ [DASHBOARD] News stats thành công:',
            action,
          );
        }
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
        this.markRequestCompleted('comment');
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
        this.markRequestCompleted('user');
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
        this.markRequestCompleted('category');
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
        this.markRequestCompleted('tag');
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
        this.markRequestCompleted('dailyViews');
      });

    // ========================================================
    // NOTIFICATION ACTION LOG
    // ========================================================

    this.actions$
      .pipe(
        ofType(
          NotificationActions.loadDailyViewsSuccess,
          NotificationActions.updateDailyViews,
          NotificationActions.loadDailyViewsFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(action => {
        console.log(
          '[DASHBOARD] Notification action:',
          action,
        );
      });

    // ========================================================
    // DESTROY
    // ========================================================

    this.destroyRef.onDestroy(() => {
      console.log('[DASHBOARD] Component destroyed');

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
    console.log('[DASHBOARD] Bắt đầu khởi tạo Dashboard');

    if (!this.isBrowser) {
      console.log(
        '[DASHBOARD] SSR detected - bỏ qua dispatch',
      );

      return;
    }

    this.completedRequests.set(new Set());

    // ========================================================
    // NEWS
    // ========================================================

    this.dispatchBrowser(
      NewsActions.loadNewsDashboardStats(),
    );

    // ========================================================
    // COMMENT
    // ========================================================

    this.dispatchBrowser(
      CommentActions.loadCommentDashboardStats(),
    );

    // ========================================================
    // USER
    // ========================================================

    this.dispatchBrowser(
      UserActions.loadUserDashboardStats(),
    );

    // ========================================================
    // CATEGORY
    // ========================================================

    this.dispatchBrowser(
      CategoryActions.loadCategoryDashboardStats(),
    );

    // ========================================================
    // TAG
    // ========================================================

    this.dispatchBrowser(
      TagActions.loadTagDashboardStats(),
    );

    // ========================================================
    // NOTIFICATION
    // ========================================================

    this.dispatchBrowser(
      NotificationActions.loadActivities(),
    );

    this.dispatchBrowser(
      NotificationActions.loadDailyViews(),
    );

    this.dispatchBrowser(
      NotificationActions.connectNotifications(),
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

    // URL đầy đủ thì giữ nguyên
    if (/^https?:\/\//i.test(path)) {
      return path;
    }

    // Ghép URL backend với đường dẫn ảnh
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

    this.padLeft = parseFloat(style.paddingLeft) || 0;
    this.padRight = parseFloat(style.paddingRight) || 0;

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
        (index / (data.length - 1)) * drawWidth;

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
