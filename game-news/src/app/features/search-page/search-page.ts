
import {
  Component,
  OnInit,
  computed,
  inject,
  signal,
  PLATFORM_ID,
  DestroyRef,
  TransferState,
  makeStateKey,
} from '@angular/core';

import {
  CommonModule,
  isPlatformBrowser,
  isPlatformServer,
} from '@angular/common';

import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import { Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  ApiPageError,
  toApiPageError,
} from '../../shared/utils/api-error.util';

import { ApiErrorResponse } from '../../shared/models/auth/auth.model';

import {
  PublicNewsListItem,
  PublicNewsQuery,
  PublicNewsListResponse,
} from '../../store/news-public/models/news-public.model';

import {
  loadPublicListing,
  loadPublicListingSuccess,
  loadPublicListingFailure,
  loadTrendingNews,
  loadTrendingNewsSuccess,
  loadTrendingNewsFailure,
} from '../../store/news-public/store/news-public.actions';

import {
  selectPublicNewsItems,
  selectPublicListingLoading,
  selectTrendingNews,
  selectTrendingNewsLoading,
} from '../../store/news-public/store/news-public.selectors';

import { AppState } from '../../app.state';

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

interface SearchTransferData {
  listing: ListingTransferResult;
  trending: TrendingTransferResult;
}

const SEARCH_SSR_DATA_KEY =
  makeStateKey<SearchTransferData | null>('SEARCH_SSR_DATA');

// ============================================================
// ARTICLE MODEL
// ============================================================

interface Article {
  id: string;
  title: string;
  category: string;
  excerpt: string;
  author: string;
  date: string;
  readTime: string;
  image: string;
  hot?: boolean;
  content?: string[];
}

@Component({
  selector: 'app-search',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
  ],
  templateUrl: './search-page.html',
  styleUrl: './search-page.css',
})
export class Search implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly store = inject(Store<AppState>);
  private readonly actions$ = inject(Actions);

  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly transferState = inject(TransferState);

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
  // CONFIG
  // ============================================================

  readonly PER_PAGE = 1;

  readonly API_URL = 'http://localhost:3002';

  // ============================================================
  // NGRX SELECTORS
  // ============================================================

  readonly newsItems = this.store.selectSignal(
    selectPublicNewsItems,
  );

  readonly trendingNews = this.store.selectSignal(
    selectTrendingNews,
  );

  readonly loading = this.store.selectSignal(
    selectPublicListingLoading,
  );

  readonly trendingLoading = this.store.selectSignal(
    selectTrendingNewsLoading,
  );

  // ============================================================
  // SSR STATE
  // ============================================================

  readonly ssrReady = signal(false);

  readonly listingCompleted = signal(false);

  readonly trendingCompleted = signal(false);

  private listingTransferResult: ListingTransferResult | null = null;

  private trendingTransferResult: TrendingTransferResult | null = null;

  private transferSaved = false;

  private readonly listingError = signal<ApiErrorResponse | null>(null);

  private readonly trendingError = signal<ApiErrorResponse | null>(null);

  /**
   * Chỉ hiển thị nội dung khi:
   * - SSR đã hoàn tất.
   * - Request danh sách bài viết đã hoàn tất.
   * - Request tin thịnh hành đã hoàn tất.
   * - Store không còn request đang loading.
   */
  readonly pageLoading = computed(() => {
    return (
      !this.ssrReady() ||
      !this.listingCompleted() ||
      !this.trendingCompleted() ||
      this.loading() ||
      this.trendingLoading()
    );
  });

  /**
   * Lỗi toàn trang.
   * Ưu tiên lỗi danh sách bài viết.
   */
  readonly pageError = computed<ApiPageError | null>(() => {
    if (
      !this.listingCompleted() ||
      !this.trendingCompleted()
    ) {
      return null;
    }

    const error =
      this.listingError() ??
      this.trendingError();

    return error ? toApiPageError(error) : null;
  });

  // ============================================================
  // SEARCH STATE
  // ============================================================

  query = '';

  draft = '';

  category = 'Tất cả';

  page = 1;

  // ============================================================
  // INIT
  // ============================================================

  ngOnInit(): void {
    this.initializeSubscriptions();

    // Đọc tham số URL trước khi tải dữ liệu.
    this.initializeQueryParams();

    if (this.isServer) {
      this.initializeServer();
      return;
    }

    if (this.isBrowser) {
      this.initializeBrowser();
    }
  }

  // ============================================================
  // QUERY PARAMS
  // ============================================================

  private initializeQueryParams(): void {
    const params = this.route.snapshot.queryParamMap;

    this.query = params.get('q')?.trim() ?? '';

    this.draft = this.query;

    this.category =
      params.get('category')?.trim() || 'Tất cả';

    const requestedPage = Number(params.get('page'));

    this.page =
      Number.isSafeInteger(requestedPage) && requestedPage > 0
        ? requestedPage
        : 1;
  }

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

        this.listingError.set(null);
        this.listingCompleted.set(true);

        this.clampCurrentPage();
        this.onAllRequestsCompleted();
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

        this.listingError.set(error);
        this.listingCompleted.set(true);

        this.onAllRequestsCompleted();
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

        this.trendingError.set(null);
        this.trendingCompleted.set(true);

        this.onAllRequestsCompleted();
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

        this.trendingError.set(error);
        this.trendingCompleted.set(true);

        this.onAllRequestsCompleted();
      });
  }

  // ============================================================
  // SSR
  // ============================================================

  private initializeServer(): void {
    this.resetPageState();
    this.loadInitialData();
  }

  // ============================================================
  // BROWSER
  // ============================================================

  private initializeBrowser(): void {
    const transferredData = this.transferState.get(
      SEARCH_SSR_DATA_KEY,
      null,
    );

    if (transferredData) {
      this.restoreTransferredData(transferredData);

      this.transferState.remove(SEARCH_SSR_DATA_KEY);

      return;
    }

    // Không có dữ liệu SSR thì tải lại phía trình duyệt.
    this.resetPageState();
    this.loadInitialData();
  }

  // ============================================================
  // RESET STATE
  // ============================================================

  private resetPageState(): void {
    this.listingCompleted.set(false);
    this.trendingCompleted.set(false);
    this.ssrReady.set(false);

    this.listingError.set(null);
    this.trendingError.set(null);

    this.listingTransferResult = null;
    this.trendingTransferResult = null;

    this.transferSaved = false;
  }

  // ============================================================
  // RESTORE TRANSFER STATE
  // ============================================================

  private restoreTransferredData(
    transferredData: SearchTransferData,
  ): void {
    if (transferredData.listing.status === 'success') {
      this.store.dispatch(
        loadPublicListingSuccess({
          response: transferredData.listing.response,
        }),
      );

      this.listingError.set(null);
    } else {
      this.store.dispatch(
        loadPublicListingFailure({
          error: transferredData.listing.error,
        }),
      );

      this.listingError.set(
        transferredData.listing.error,
      );
    }

    if (transferredData.trending.status === 'success') {
      this.store.dispatch(
        loadTrendingNewsSuccess({
          items: transferredData.trending.items,
        }),
      );

      this.trendingError.set(null);
    } else {
      this.store.dispatch(
        loadTrendingNewsFailure({
          error: transferredData.trending.error,
        }),
      );

      this.trendingError.set(
        transferredData.trending.error,
      );
    }

    this.listingCompleted.set(true);
    this.trendingCompleted.set(true);
    this.ssrReady.set(true);

    this.clampCurrentPage();
  }

  // ============================================================
  // ALL REQUESTS COMPLETED
  // ============================================================

  private onAllRequestsCompleted(): void {
    if (
      !this.listingCompleted() ||
      !this.trendingCompleted()
    ) {
      return;
    }

    this.ssrReady.set(true);

    // Chỉ lưu dữ liệu trong quá trình SSR.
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
      SEARCH_SSR_DATA_KEY,
      {
        listing: this.listingTransferResult,
        trending: this.trendingTransferResult,
      },
    );

    this.transferSaved = true;
  }

  // ============================================================
  // INITIAL DATA
  // ============================================================

  private loadInitialData(): void {
    const query: PublicNewsQuery = {
      page: 1,
      limit: 9,
    };

    this.store.dispatch(
      loadPublicListing({ query }),
    );

    this.store.dispatch(
      loadTrendingNews({ limit: 5 }),
    );
  }

  // ============================================================
  // NORMALIZE SEARCH
  // ============================================================

  normalize(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .trim();
  }

  // ============================================================
  // THUMBNAIL URL
  // ============================================================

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

  // ============================================================
  // DATE
  // ============================================================

  getDate(
    date: string | Date | null | undefined,
  ): string {
    if (!date) {
      return '';
    }

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return '';
    }

    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(parsedDate);
  }

  // ============================================================
  // MAP ARTICLE
  // ============================================================

  private mapArticle(
    item: PublicNewsListItem,
  ): Article {
    const article = item as any;

    const summary = article.summary ?? '';

    const tags: string[] = Array.isArray(article.tags)
      ? article.tags.map((tag: any) =>
          typeof tag === 'string'
            ? tag
            : tag.name ?? '',
        )
      : [];

    return {
      id: String(item.newsId),
      title: item.title ?? '',
      category: item.category?.name ?? 'Chưa phân loại',
      excerpt: summary,
      author: item.author?.username ?? '',
      date: this.getDate(item.publishedAt),
      readTime: '3 phút đọc',
      image: this.getThumbnailUrl(item.thumbnail),
      hot: Boolean(article.isTrending ?? article.hot),
      content: tags,
    };
  }

  // ============================================================
  // ARTICLES
  // ============================================================

  get allArticles(): Article[] {
    return (this.newsItems() ?? []).map(item =>
      this.mapArticle(item),
    );
  }

  get trending(): Article[] {
    return (this.trendingNews() ?? [])
      .slice(0, 5)
      .map(item => this.mapArticle(item));
  }

  // ============================================================
  // SEARCH FILTER
  // ============================================================

  get matchingArticles(): Article[] {
    if (!this.query) {
      return [];
    }

    const keyword = this.normalize(this.query);

    return this.allArticles.filter(article => {
      const searchable = [
        article.title,
        article.category,
        article.excerpt,
        article.author,
        ...(article.content ?? []),
      ]
        .filter(Boolean)
        .join(' ');

      return this.normalize(searchable).includes(keyword);
    });
  }

  // ============================================================
  // CATEGORIES
  // ============================================================

  get categories(): string[] {
    return [
      'Tất cả',
      ...new Set(
        this.matchingArticles.map(
          article => article.category,
        ),
      ),
    ];
  }

  // ============================================================
  // FILTERED RESULTS
  // ============================================================

  get results(): Article[] {
    if (this.category === 'Tất cả') {
      return this.matchingArticles;
    }

    return this.matchingArticles.filter(
      article => article.category === this.category,
    );
  }

  // ============================================================
  // PAGINATION
  // ============================================================

  get totalPages(): number {
    return Math.ceil(
      this.results.length / this.PER_PAGE,
    );
  }

  get paginatedArticles(): Article[] {
    const start = (this.page - 1) * this.PER_PAGE;

    return this.results.slice(
      start,
      start + this.PER_PAGE,
    );
  }

  get paginationPages(): (number | string)[] {
    const total = this.totalPages;
    const current = this.page;

    if (total === 0) {
      return [];
    }

    if (total <= 7) {
      return Array.from(
        { length: total },
        (_, index) => index + 1,
      );
    }

    if (current <= 4) {
      return [1, 2, 3, 4, 5, '...', total];
    }

    if (current >= total - 3) {
      return [
        1,
        '...',
        total - 4,
        total - 3,
        total - 2,
        total - 1,
        total,
      ];
    }

    return [
      1,
      '...',
      current - 1,
      current,
      current + 1,
      '...',
      total,
    ];
  }

  private clampCurrentPage(): void {
    const maxPage = Math.max(1, this.totalPages);

    if (this.page > maxPage) {
      this.page = maxPage;
    }
  }

  // ============================================================
  // SEARCH ACTION
  // ============================================================

  search(): void {
    const keyword = this.draft.trim();

    if (!keyword) {
      return;
    }

    this.router.navigate(['/search'], {
      queryParams: {
        q: keyword,
        page: null,
        category: null,
      },
    });
  }

  // ============================================================
  // CATEGORY ACTION
  // ============================================================

  selectCategory(nextCategory: string): void {
    this.category = nextCategory;
    this.page = 1;
  }

  // ============================================================
  // PAGINATION URL
  // ============================================================

  /**
   * Tạo URL phân trang.
   * Dùng href native để trình duyệt tải lại toàn bộ document.
   * Giữ nguyên từ khóa và danh mục đang lọc.
   */
  pageUrl(nextPage: number): string {
    return this.router.serializeUrl(
      this.router.createUrlTree(
        ['/search'],
        {
          queryParams: {
            q: this.query || null,
            category:
              this.category !== 'Tất cả'
                ? this.category
                : null,
            page: nextPage,
          },
        },
      ),
    );
  }

  isFirstPage(): boolean {
    return this.page <= 1;
  }

  isLastPage(): boolean {
    return (
      this.totalPages === 0 ||
      this.page >= this.totalPages
    );
  }

  // ============================================================
  // ARTICLE URL
  // ============================================================


  articleUrl(article: Article): string {
    return `/bai-viet/${encodeURIComponent(article.id)}`;
  }

  // ============================================================
  // TRACK
  // ============================================================

  trackArticle(
    index: number,
    article: Article,
  ): string {
    return article.id;
  }

  trackCategory(
    index: number,
    category: string,
  ): string {
    return category;
  }
}
