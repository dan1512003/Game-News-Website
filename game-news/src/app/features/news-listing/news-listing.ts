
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

import {
  ActivatedRoute,
} from '@angular/router';

import { Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { take } from 'rxjs';

// API ERROR
import {
  ApiPageError,
  toApiPageError,
} from '../../shared/utils/api-error.util';

import { ApiErrorResponse } from '../../shared/models/auth/auth.model';

// NEWS MODEL
import {
  PublicNewsListItem,
  PublicNewsQuery,
  PublicNewsListResponse,
} from '../../store/news-public/models/news-public.model';

// NEWS ACTIONS
import {
  loadPublicListing,
  loadPublicListingSuccess,
  loadPublicListingFailure,
  loadTrendingNews,
  loadTrendingNewsSuccess,
  loadTrendingNewsFailure,
} from '../../store/news-public/store/news-public.actions';

// NEWS SELECTORS
import {
  selectNewsPublicError,
  selectPublicListingLoading,
  selectPublicNewsItems,
  selectPublicListingPagination,
  selectTrendingNews,
  selectTrendingNewsLoading,
} from '../../store/news-public/store/news-public.selectors';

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

interface NewsListingTransferData {
  listing: ListingTransferResult;
  trending: TrendingTransferResult;
}

const NEWS_LISTING_SSR_KEY =
  makeStateKey<NewsListingTransferData | null>(
    'NEWS_LISTING_SSR_DATA',
  );

// ============================================================
// PAGE META
// ============================================================

interface PageMeta {
  label: string;
  description: string;
  accent: string;
  icon: string;
  categories?: string[];
  type?: 'category' | 'esports' | 'reviews';
}

interface TrendingViewItem {
  id: string;
  title: string;
  category: string;
  views: string;
  image: string;
  rank: number;
}

@Component({
  selector: 'app-news-listing',
  standalone: true,
  imports: [
    CommonModule,
  ],
  templateUrl: './news-listing.html',
  styleUrl: './news-listing.css',
})
export class NewsListing implements OnInit {

  // ============================================================
  // INJECTIONS
  // ============================================================

  private readonly route = inject(ActivatedRoute);
  private readonly store = inject(Store);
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
  // SSR STATE
  // ============================================================

  readonly routeReady = signal(false);

  readonly ssrReady = signal(false);

  private readonly completedRequests = signal<Set<string>>(
    new Set(),
  );

  private readonly requiredRequests = [
    'listing',
    'trending',
  ];

  private listingTransferResult: ListingTransferResult | null = null;

  private trendingTransferResult: TrendingTransferResult | null = null;

  private transferSaved = false;

  readonly hasLoadedPage = computed(() => {
    const completed = this.completedRequests();

    return this.requiredRequests.every(
      request => completed.has(request),
    );
  });

  // ============================================================
  // PAGE LOADING
  // ============================================================

  readonly pageLoading = computed(() => {
    return (
      !this.routeReady() ||
      !this.ssrReady() ||
      !this.hasLoadedPage() ||
      this.loading() ||
      this.trendingLoading()
    );
  });

  // ============================================================
  // NATIVE ARTICLE URL
  // ============================================================

  getArticleUrl(newsId: number | string): string {
    return `/bai-viet/${encodeURIComponent(String(newsId))}`;
  }

  // ============================================================
  // PAGE ERROR
  // ============================================================

  readonly pageError = computed<ApiPageError | null>(() => {
    if (
      !this.routeReady() ||
      !this.hasLoadedPage()
    ) {
      return null;
    }

    const error = this.error();

    return error
      ? toApiPageError(error)
      : null;
  });

  // ============================================================
  // REQUEST COMPLETION
  // ============================================================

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

    this.listingTransferResult = null;
    this.trendingTransferResult = null;

    this.transferSaved = false;
    this.ssrReady.set(false);
  }

  // ============================================================
  // PAGE DATA
  // ============================================================

  pageType = '';

  page = 1;

  readonly PER_PAGE = 1;

  scoreFilter = 'Tất cả';

  readonly SCORE_FILTERS = [
    'Tất cả',
    '9+ Kiệt Tác',
    '8+ Rất Tốt',
    '7+ Tốt',
  ];

  // ============================================================
  // STORE SELECTORS
  // ============================================================

  readonly articles = this.store.selectSignal(
    selectPublicNewsItems,
  );

  readonly listingPagination = this.store.selectSignal(
    selectPublicListingPagination,
  );

  readonly loading = this.store.selectSignal(
    selectPublicListingLoading,
  );

  readonly error = this.store.selectSignal(
    selectNewsPublicError,
  );

  readonly trendingNews = this.store.selectSignal(
    selectTrendingNews,
  );

  readonly trendingLoading = this.store.selectSignal(
    selectTrendingNewsLoading,
  );

  // ============================================================
  // API
  // ============================================================

  private readonly API_URL = 'http://localhost:3002';

  // ============================================================
  // PAGE META
  // ============================================================

  readonly PAGE_META: Record<string, PageMeta> = {

    PC: {
      label: 'PC & Console',
      description:
        'Tin tức, đánh giá và xu hướng mới nhất về PC Gaming và Console — từ phần cứng cao cấp đến PlayStation, Xbox, Nintendo.',
      accent: '#3b82f6',
      icon: '🖥️',
      categories: [
        'PC & Console',
        'PC',
        'Console',
        'PC/Console',
      ],
    },

    Mobile: {
      label: 'Mobile Gaming',
      description:
        'Thế giới game di động không ngừng phát triển. Khám phá những tựa game mobile hot nhất hiện nay.',
      accent: '#16a34a',
      icon: '📱',
      categories: [
        'Mobile',
        'Mobile Gaming',
      ],
    },

    'Gaming Gear': {
      label: 'Gaming Gear',
      description:
        'Thiết bị gaming cao cấp — chuột, bàn phím, tai nghe, màn hình và PC build mới nhất cho game thủ.',
      accent: '#7c3aed',
      icon: '🖱️',
      categories: [
        'Gaming Gear',
      ],
    },

    Giftcode: {
      label: 'Giftcode',
      description:
        'Tổng hợp giftcode game mới nhất mỗi ngày. Nhận ngay trước khi mã hết hạn!',
      accent: '#f59e0b',
      icon: '🎁',
      categories: [
        'Giftcode',
        'Gift Code',
      ],
    },

    Esports: {
      label: 'Esports',
      description:
        'Tin tức, phân tích và cập nhật mới nhất từ làng thể thao điện tử thế giới.',
      accent: '#ff5c00',
      icon: '🏆',
      categories: [
        'Esports',
      ],
      type: 'esports',
    },

    Reviews: {
      label: 'Đánh giá',
      description:
        'Review độc lập, khách quan từ đội ngũ chuyên nghiệp. Khám phá các bài đánh giá game và điểm số chi tiết.',
      accent: '#eab308',
      icon: '★',
      categories: [
        'Đánh giá',
        'Review',
        'Reviews',
      ],
      type: 'reviews',
    },

  };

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

    this.route.data
      .pipe(
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(data => {

        const routePageType = data['pageType'];

        if (
          typeof routePageType === 'string' &&
          routePageType.trim()
        ) {
          this.pageType = routePageType;
        } else {
          this.pageType = '';
        }

        this.routeReady.set(true);

        this.initializePage();

        if (this.isServer) {
          this.initializeServer();
          return;
        }

        if (this.isBrowser) {
          this.initializeBrowser();
        }

      });

  }

  // ============================================================
  // INITIALIZE PAGE
  // ============================================================

  initializePage(): void {

    const queryPage = Number(
      this.route.snapshot.queryParamMap.get('page'),
    );

    this.page =
      Number.isInteger(queryPage) && queryPage > 0
        ? queryPage
        : 1;

    const score = this.route.snapshot.queryParamMap.get('minScore');

    switch (score) {
      case '9':
        this.scoreFilter = '9+ Kiệt Tác';
        break;

      case '8':
        this.scoreFilter = '8+ Rất Tốt';
        break;

      case '7':
        this.scoreFilter = '7+ Tốt';
        break;

      default:
        this.scoreFilter = 'Tất cả';
        break;
    }

  }

  // ============================================================
  // SSR
  // ============================================================

  private initializeServer(): void {
    this.resetCompletedRequests();

    this.loadData();
  }

  // ============================================================
  // BROWSER
  // ============================================================

  private initializeBrowser(): void {

    const transferredData = this.transferState.get(
      NEWS_LISTING_SSR_KEY,
      null,
    );

    if (transferredData) {

      this.restoreTransferredData(transferredData);

      this.transferState.remove(NEWS_LISTING_SSR_KEY);

      return;
    }

    this.resetCompletedRequests();

    this.loadData();

  }

  // ============================================================
  // RESTORE TRANSFER STATE
  // ============================================================

  private restoreTransferredData(
    transferredData: NewsListingTransferData,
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
      new Set([
        'listing',
        'trending',
      ]),
    );

    this.ssrReady.set(true);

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
      NEWS_LISTING_SSR_KEY,
      {
        listing: this.listingTransferResult,
        trending: this.trendingTransferResult,
      },
    );

    this.transferSaved = true;

  }

  // ============================================================
  // LOAD DATA
  // ============================================================

  private loadData(): void {

    this.resetCompletedRequests();

    const minScore = this.getMinScore();

    const query: PublicNewsQuery = {
      page: this.page,
      limit: this.PER_PAGE,
      category: this.meta.categories?.join('|'),
      ...(this.isReviews && minScore !== undefined
        ? { minScore }
        : {}),
    };

    console.log('[NEWS LISTING] pageType:', this.pageType);
    console.log('[NEWS LISTING] meta:', this.meta);
    console.log('[NEWS LISTING] page:', this.page);
    console.log('[NEWS LISTING] scoreFilter:', this.scoreFilter);
    console.log('[NEWS LISTING] minScore:', query.minScore);
    console.log('[NEWS LISTING] category:', query.category);
    console.log('[NEWS LISTING] query:', query);

    this.store.dispatch(
      loadPublicListing({ query }),
    );

    this.store.dispatch(
      loadTrendingNews({ limit: 5 }),
    );

  }

  // ============================================================
  // PAGE META
  // ============================================================

  get meta(): PageMeta {
    return (
      this.PAGE_META[this.pageType] ??
      this.PAGE_META['PC']
    );
  }

  get isReviews(): boolean {
    return this.pageType === 'Reviews';
  }

  private getMinScore(): number | undefined {

    if (!this.isReviews) {
      return undefined;
    }

    switch (this.scoreFilter) {
      case '9+ Kiệt Tác':
        return 9;

      case '8+ Rất Tốt':
        return 8;

      case '7+ Tốt':
        return 7;

      default:
        return undefined;
    }

  }

  // ============================================================
  // CATEGORY
  // ============================================================

  private normalize(
    value: string | null | undefined,
  ): string {

    return (value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '');

  }

  getCategory(article: PublicNewsListItem): string {
    return article.category?.name ?? 'Chưa phân loại';
  }

  // ============================================================
  // REVIEW SCORE
  // ============================================================

  getReviewScore(
    article: PublicNewsListItem,
  ): number | null {

    const rawScore = article.reviewScore;

    if (
      rawScore === null ||
      rawScore === undefined ||
      rawScore === ('' as any)
    ) {
      return null;
    }

    const score = Number(rawScore);

    return Number.isFinite(score)
      ? score
      : null;

  }

  // ============================================================
  // FILTER ARTICLES
  // ============================================================

  get allArticles(): PublicNewsListItem[] {
    const articles = this.articles() ?? [];

    console.log('========== ALL ARTICLES ==========');
    console.log('[PAGE TYPE]', this.pageType);
    console.log('[IS REVIEWS]', this.isReviews);
    console.log('[STORE ARTICLES]', articles);
    console.log('[STORE COUNT]', articles.length);

    return articles;
  }

  get filteredArticles(): PublicNewsListItem[] {
    // Backend đã lọc Review, frontend không lọc lại.
    return this.allArticles;
  }

  // ============================================================
  // PAGINATION
  // ============================================================

  get totalItems(): number {
    return this.listingPagination()?.total ?? 0;
  }

  get totalPages(): number {
    return this.listingPagination()?.totalPages ?? 0;
  }

  get paginatedArticles(): PublicNewsListItem[] {
    // Backend đã phân trang.
    return this.filteredArticles;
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

    const pages: (number | string)[] = [1];

    if (current > 3) {
      pages.push('...');
    }

    for (
      let i = Math.max(2, current - 1);
      i <= Math.min(total - 1, current + 1);
      i++
    ) {
      pages.push(i);
    }

    if (current < total - 2) {
      pages.push('...');
    }

    pages.push(total);

    return pages;

  }

  // ============================================================
  // CHANGE REVIEW FILTER
  // ============================================================

  changeFilter(filter: string): void {

    if (
      !this.isReviews ||
      !this.SCORE_FILTERS.includes(filter) ||
      this.scoreFilter === filter
    ) {
      return;
    }

    this.scoreFilter = filter;
    this.page = 1;

    if (!this.isBrowser) {
      return;
    }

    const url = new URL(window.location.href);

    url.searchParams.delete('page');
    url.searchParams.delete('minScore');

    const minScore = this.getMinScore();

    if (minScore !== undefined) {
      url.searchParams.set('minScore', String(minScore));
    }

    window.location.assign(url.toString());

  }

  // ============================================================
  // GO TO PAGE
  // ============================================================

  goTo(page: number): void {

    const total = this.totalPages;

    if (
      !this.isBrowser ||
      total === 0 ||
      page < 1 ||
      page > total ||
      page === this.page
    ) {
      return;
    }

    const url = new URL(window.location.href);

    url.searchParams.set('page', String(page));

    window.location.assign(url.toString());

  }

  // ============================================================
  // IMAGES
  // ============================================================

  getHeroImage(): string {

    const firstArticle = this.filteredArticles[0];

    return this.getThumbnailUrl(
      firstArticle?.thumbnail,
    );

  }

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
  // DATE / VIEWS / AUTHOR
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

  getViews(
    views: number | string | null | undefined,
  ): string {

    const count = Number(views ?? 0);

    if (
      !Number.isFinite(count) ||
      count < 0
    ) {
      return '0';
    }

    if (count >= 1_000_000) {
      return `${(count / 1_000_000).toFixed(1)}M`;
    }

    if (count >= 1_000) {
      return `${(count / 1_000).toFixed(1)}K`;
    }

    return String(count);

  }

  getAuthor(article: PublicNewsListItem): string {
    return article.author?.username ?? '';
  }

  // ============================================================
  // REVIEW LABEL
  // ============================================================

  scoreColor(score: number): string {

    if (score >= 9) return '#ff5c00';
    if (score >= 8) return '#f59e0b';
    if (score >= 7) return '#22c55e';

    return '#6b7280';

  }

  scoreLabel(score: number): string {

    if (score >= 9.5) return 'Kiệt Tác';
    if (score >= 9) return 'Xuất Sắc';
    if (score >= 8) return 'Rất Tốt';
    if (score >= 7) return 'Tốt';

    return 'Trung Bình';

  }

  // ============================================================
  // TRENDING
  // ============================================================

  get trendingItems(): TrendingViewItem[] {

    return (this.trendingNews() ?? [])
      .slice(0, 5)
      .map((article, index) => ({

        id: article.newsId,
        title: article.title,
        category: this.getCategory(article),
        views: this.getViews(article.views),
        image: this.getThumbnailUrl(
          article.thumbnail,
        ),
        rank: index + 1,

      }));

  }

  // ============================================================
  // TRACK BY
  // ============================================================

  trackByNews(
    index: number,
    article: PublicNewsListItem,
  ): string {
    return article.newsId;
  }

  trackByPage(
    index: number,
    page: number | string,
  ): number | string {
    return page;
  }

}
