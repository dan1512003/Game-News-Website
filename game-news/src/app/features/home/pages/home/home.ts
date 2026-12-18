
import {
  Component,
  OnInit,
  HostListener,
  computed,
  inject,
  signal,
  PLATFORM_ID,
  DestroyRef,
  TransferState,
  makeStateKey,
  REQUEST,
} from '@angular/core';

import {
  isPlatformBrowser,
  isPlatformServer,
} from '@angular/common';

import { Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  ApiPageError,
  toApiPageError,
} from '../../../../shared/utils/api-error.util';

import { ApiErrorResponse } from '../../../../shared/models/auth/auth.model';

import {
  PublicNewsListItem,
  PublicNewsQuery,
  PublicNewsListResponse,
} from '../../../../store/news-public/models/news-public.model';

import {
  loadPublicListing,
  loadPublicListingSuccess,
  loadPublicListingFailure,
  loadTrendingNews,
  loadTrendingNewsSuccess,
  loadTrendingNewsFailure,
} from '../../../../store/news-public/store/news-public.actions';

import {
  selectNewsPublicError,
  selectPublicListingLoading,
  selectPublicNewsItems,
  selectTrendingNews,
  selectTrendingNewsLoading,
} from '../../../../store/news-public/store/news-public.selectors';

import { AppState } from '../../../../app.state';

// ============================================================
// SSR TRANSFER STATE
// ============================================================

type ListingTransferResult =
  | {
      status: 'success';
      response: PublicNewsListResponse<PublicNewsListItem>;
    }
  | {
      status: 'failure';
      error: ApiErrorResponse;
    };

type TrendingTransferResult =
  | {
      status: 'success';
      items: PublicNewsListItem[];
    }
  | {
      status: 'failure';
      error: ApiErrorResponse;
    };

interface HomeTransferData {
  listing: ListingTransferResult;
  trending: TrendingTransferResult;
}

const HOME_SSR_DATA_KEY = makeStateKey<HomeTransferData | null>(
  'HOME_SSR_DATA',
);

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home implements OnInit {
  private readonly store = inject(Store<AppState>);

  private readonly actions$ = inject(Actions);

  private readonly destroyRef = inject(DestroyRef);

  private readonly platformId = inject(PLATFORM_ID);

  private readonly transferState = inject(TransferState);

  private readonly request = inject(REQUEST, {
    optional: true,
  });

  // ============================================================
  // PLATFORM
  // ============================================================

  private get isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
  }

  private get isServer(): boolean {
    return isPlatformServer(this.platformId);
  }

  // ============================================================
  // SSR STATE
  // ============================================================

  readonly ssrReady = signal(false);

  private readonly completedRequests = signal<Set<string>>(
    new Set(),
  );

  private readonly requiredRequests = signal<string[]>([
    'listing',
    'trending',
  ]);

  private listingTransferResult: ListingTransferResult | null =
    null;

  private trendingTransferResult: TrendingTransferResult | null =
    null;

  private transferSaved = false;

  readonly hasLoadedPage = computed(() => {
    const completed = this.completedRequests();

    return this.requiredRequests().every(
      request => completed.has(request),
    );
  });

  readonly pageLoading = computed(() => {
    return (
      !this.ssrReady() ||
      !this.hasLoadedPage() ||
      this.listingLoading() ||
      this.trendingLoading()
    );
  });

  readonly pageError = computed<ApiPageError | null>(() => {
    if (!this.hasLoadedPage()) {
      return null;
    }

    const error = this.error();

    return error ? toApiPageError(error) : null;
  });

  private markRequestCompleted(name: string): void {
    this.completedRequests.update(current => {
      const next = new Set(current);

      next.add(name);

      return next;
    });

    if (this.hasLoadedPage()) {
      this.onAllRequestsCompleted();
    }
  }

  private resetCompletedRequests(): void {
    this.completedRequests.set(new Set());

    this.requiredRequests.set([
      'listing',
      'trending',
    ]);

    this.listingTransferResult = null;

    this.trendingTransferResult = null;

    this.transferSaved = false;

    this.ssrReady.set(false);
  }

  // ============================================================
  // NGRX SELECTORS
  // ============================================================

  readonly newsItems = this.store.selectSignal(
    selectPublicNewsItems,
  );

  readonly trending = this.store.selectSignal(
    selectTrendingNews,
  );

  readonly listingLoading = this.store.selectSignal(
    selectPublicListingLoading,
  );

  readonly trendingLoading = this.store.selectSignal(
    selectTrendingNewsLoading,
  );

  readonly error = this.store.selectSignal(
    selectNewsPublicError,
  );

  // ============================================================
  // FEATURED NEWS
  // ============================================================

  // Bài viết thứ nhất trong newsItems.

  readonly heroArticle = computed(() => {
    return this.newsItems()[0] ?? null;
  });

  // Bài viết thứ hai và thứ ba trong newsItems.

  readonly secondaryFeatured = computed(() => {
    return this.newsItems().slice(1, 3);
  });

  // ============================================================
  // LATEST NEWS
  // ============================================================

  // Mỗi trang hiển thị 1 bài viết.

  readonly PER_PAGE = 1;

  // Dùng signal để computed tự động cập nhật
  // khi người dùng chuyển trang.

  readonly page = signal(1);

  // Tổng số bài Tin Mới Nhất.
  // Không tính 3 bài Featured đầu tiên.

  get total(): number {
    return Math.max(
      0,
      this.newsItems().length - 3,
    );
  }

  // Tổng số trang Tin Mới Nhất.

  get totalPages(): number {
    return Math.ceil(
      this.total / this.PER_PAGE,
    );
  }

  // Trang hiện tại.

  get currentPage(): number {
    if (this.totalPages <= 0) {
      return 1;
    }

    return Math.min(
      Math.max(1, this.page()),
      this.totalPages,
    );
  }

  // Danh sách Tin Mới Nhất.
  //
  // newsItems[0] = Featured chính
  // newsItems[1] = Featured phụ 1
  // newsItems[2] = Featured phụ 2
  // newsItems[3] = Latest trang 1
  // newsItems[4] = Latest trang 2
  // newsItems[5] = Latest trang 3

  readonly news = computed(() => {
    const start =
      3 + (this.currentPage - 1) * this.PER_PAGE;

    const end = start + this.PER_PAGE;

    return this.newsItems().slice(start, end);
  });

  // ============================================================
  // ACTION SUBSCRIPTIONS
  // ============================================================

  private initializeSubscriptions(): void {
    this.actions$
      .pipe(
        ofType(loadPublicListingSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ response }) => {
        this.listingTransferResult = {
          status: 'success',
          response,
        };

        this.markRequestCompleted('listing');
      });

    this.actions$
      .pipe(
        ofType(loadPublicListingFailure),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {
        this.listingTransferResult = {
          status: 'failure',
          error,
        };

        this.markRequestCompleted('listing');
      });

    this.actions$
      .pipe(
        ofType(loadTrendingNewsSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ items }) => {
        this.trendingTransferResult = {
          status: 'success',
          items,
        };

        this.markRequestCompleted('trending');
      });

    this.actions$
      .pipe(
        ofType(loadTrendingNewsFailure),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {
        this.trendingTransferResult = {
          status: 'failure',
          error,
        };

        this.markRequestCompleted('trending');
      });
  }

  // ============================================================
  // INIT
  // ============================================================

  ngOnInit(): void {
    this.initializeSubscriptions();

    if (this.isServer) {
      this.initializeServer();

      return;
    }

    if (this.isBrowser) {
      this.initializeBrowser();
    }
  }

  // ============================================================
  // SSR
  // ============================================================

  private initializeServer(): void {
    this.resetCompletedRequests();

    this.loadInitialData();
  }

  // ============================================================
  // BROWSER
  // ============================================================

  private initializeBrowser(): void {
    const transferredData = this.transferState.get(
      HOME_SSR_DATA_KEY,
      null,
    );

    if (transferredData) {
      this.restoreTransferredData(transferredData);

      this.transferState.remove(HOME_SSR_DATA_KEY);

      return;
    }

    this.resetCompletedRequests();

    this.loadInitialData();
  }

  // ============================================================
  // RESTORE TRANSFER STATE
  // ============================================================

  private restoreTransferredData(
    transferredData: HomeTransferData,
  ): void {
    if (transferredData.listing.status === 'success') {
      this.store.dispatch(
        loadPublicListingSuccess({
          response: transferredData.listing.response,
        }),
      );
    } else {
      this.store.dispatch(
        loadPublicListingFailure({
          error: transferredData.listing.error,
        }),
      );
    }

    if (transferredData.trending.status === 'success') {
      this.store.dispatch(
        loadTrendingNewsSuccess({
          items: transferredData.trending.items,
        }),
      );
    } else {
      this.store.dispatch(
        loadTrendingNewsFailure({
          error: transferredData.trending.error,
        }),
      );
    }

    this.completedRequests.set(
      new Set(['listing', 'trending']),
    );

    this.ssrReady.set(true);

    // Đồng bộ trang từ URL sau khi khôi phục SSR.

    this.page.set(this.getInitialPage());
  }

  // ============================================================
  // ALL REQUESTS COMPLETED
  // ============================================================

  private onAllRequestsCompleted(): void {
    this.ssrReady.set(true);

    if (!this.isServer || this.transferSaved) {
      return;
    }

    if (
      !this.listingTransferResult ||
      !this.trendingTransferResult
    ) {
      return;
    }

    this.transferState.set(
      HOME_SSR_DATA_KEY,
      {
        listing: this.listingTransferResult,
        trending: this.trendingTransferResult,
      },
    );

    this.transferSaved = true;
  }

  // ============================================================
  // INITIAL PAGE
  // ============================================================

  private getInitialPage(): number {
    let pageParam: string | null = null;

    if (this.isBrowser) {
      const url = new URL(window.location.href);

      pageParam = url.searchParams.get('page');
    } else if (this.isServer && this.request?.url) {
      const url = new URL(
        this.request.url,
        'http://localhost',
      );

      pageParam = url.searchParams.get('page');
    }

    const page = Number(pageParam);

    return Number.isSafeInteger(page) && page > 0
      ? page
      : 1;
  }

  // ============================================================
  // INITIAL DATA
  // ============================================================

  private loadInitialData(): void {
    // Lấy trang hiện tại từ URL.

    this.page.set(this.getInitialPage());

    // Chỉ gọi Listing một lần để lấy toàn bộ bài viết.

    this.loadPage();

    // Trending vẫn là dữ liệu riêng.

    this.store.dispatch(
      loadTrendingNews({ limit: 5 }),
    );
  }

  // ============================================================
  // LOAD LISTING
  // ============================================================

  private loadPage(): void {
    const query: PublicNewsQuery = {
      page: 1,
      limit: this.PER_PAGE,
    };

    this.store.dispatch(
      loadPublicListing({ query }),
    );
  }

  // ============================================================
  // NATIVE ARTICLE URL
  // ============================================================

  getArticleUrl(newsId: number | string): string {
    return `/bai-viet/${encodeURIComponent(String(newsId))}`;
  }

  // ============================================================
  // PAGINATION
  // ============================================================

  get paginationItems(): (number | 'dots')[] {
    const total = this.total;

    const current = this.currentPage;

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

  // ============================================================
  // PAGINATION ACTIONS
  // ============================================================

  goTo(page: number): void {
    if (
      !this.isBrowser ||
      !Number.isInteger(page) ||
      page < 1 ||
      page > this.totalPages ||
      page === this.currentPage
    ) {
      return;
    }

    // Cập nhật signal để computed news tự chạy lại.

    this.page.set(page);

    // Cập nhật URL nhưng không reload trang.

    const url = new URL(window.location.href);

    url.searchParams.set('page', String(page));

    window.history.pushState(
      {},
      '',
      url.toString(),
    );
  }

  previousPage(): void {
    if (this.currentPage > 1) {
      this.goTo(this.currentPage - 1);
    }
  }

  nextPage(): void {
    if (this.currentPage < this.totalPages) {
      this.goTo(this.currentPage + 1);
    }
  }

  // ============================================================
  // BROWSER BACK / FORWARD
  // ============================================================

  @HostListener('window:popstate')
  onPopState(): void {
    if (!this.isBrowser) {
      return;
    }

    const page = this.getInitialPage();

    const validPage = Math.min(
      Math.max(1, page),
      Math.max(1, this.totalPages),
    );

    this.page.set(validPage);
  }

  // ============================================================
  // CATEGORY / AUTHOR
  // ============================================================

  getCategory(article: PublicNewsListItem): string {
    return article.category?.name ?? 'Gaming';
  }

  getAuthor(article: PublicNewsListItem): string {
    return article.author?.username ?? 'GameZone';
  }

  // ============================================================
  // DATE
  // ============================================================

  getDate(value: Date | string | null): string {
    if (!value) {
      return 'Chưa cập nhật';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return 'Chưa cập nhật';
    }

    return date.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  getToday(): string {
    return new Date().toLocaleDateString('vi-VN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  // ============================================================
  // VIEWS
  // ============================================================

  getViews(value: number | string): string {
    const views = Number(value);

    if (!Number.isFinite(views)) {
      return String(value ?? 0);
    }

    if (views >= 1_000_000) {
      return `${(views / 1_000_000)
        .toFixed(1)
        .replace(/\.0$/, '')}M`;
    }

    if (views >= 1_000) {
      return `${(views / 1_000)
        .toFixed(1)
        .replace(/\.0$/, '')}K`;
    }

    return String(views);
  }

  // ============================================================
  // CATEGORY URL
  // ============================================================

  getCategoryUrl(category: string): string {
    switch (category.toLowerCase()) {
      case 'pc & console':
      case 'pc/console':
        return '/pc-console';

      case 'mobile':
        return '/mobile';

      case 'esports':
        return '/esports';

      default:
        return '/';
    }
  }

  // ============================================================
  // THUMBNAIL URL
  // ============================================================

  private readonly API_URL = 'http://localhost:3002';

  getThumbnailUrl(
    thumbnail: string | null | undefined,
  ): string {
    if (!thumbnail?.trim()) {
      return 'assets/images/news-placeholder.jpg';
    }

    const path = thumbnail.trim();

    if (/^https?:\/\//i.test(path)) {
      return path;
    }

    return `${this.API_URL}/${path.replace(/^\/+/, '')}`;
  }
}
