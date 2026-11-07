
import {
  Component,
  OnInit,
  computed,
  inject,
  signal,
  PLATFORM_ID,
  DestroyRef,
} from '@angular/core';

import {
  CommonModule,
  isPlatformBrowser,
} from '@angular/common';

import {
  ActivatedRoute,
  RouterLink,
} from '@angular/router';

import { Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

// API ERROR
import {
  ApiPageError,
  toApiPageError,
} from '../../shared/utils/api-error.util';

// NEWS MODEL
import {
  PublicNewsListItem,
  PublicNewsQuery,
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
  selectTrendingNews,
  selectTrendingNewsLoading,
} from '../../store/news-public/store/news-public.selectors';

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
    RouterLink,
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

  // ============================================================
  // BROWSER / SSR
  // ============================================================

  private get isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
  }

  private dispatchBrowser(action: any): void {
    if (!this.isBrowser) {
      return;
    }

    this.store.dispatch(action);
  }

  // ============================================================
  // ROUTE STATE
  // ============================================================

  /**
   * Chỉ render nội dung sau khi đã xác định pageType từ route.
   *
   * Không mặc định PC để tránh nháy giao diện PC/Console
   * khi F5 tại các trang Mobile, Esports, Reviews...
   */
  readonly routeReady = signal(false);

  // ============================================================
  // PAGE REQUESTS
  // ============================================================

  private readonly completedRequests = signal<Set<string>>(
    new Set(),
  );

  private readonly requiredRequests = 2;

  /**
   * Cả listing và trending đã hoàn thành.
   */
  readonly hasLoadedPage = computed(
    () =>
      this.completedRequests().size >=
      this.requiredRequests,
  );

  /**
   * Loading toàn trang.
   *
   * SSR:
   * - Không render nội dung trang mặc định.
   * - Hiển thị loading shell.
   *
   * Browser:
   * - Chờ route.
   * - Chờ listing.
   * - Chờ trending.
   */
  readonly pageLoading = computed(() => {
    return (
      !this.isBrowser ||
      !this.routeReady() ||
      !this.hasLoadedPage() ||
      this.loading() ||
      this.trendingLoading()
    );
  });

  /**
   * Lỗi toàn trang.
   */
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

  /**
   * Đánh dấu request hoàn thành.
   */
  private markRequestCompleted(name: string): void {
    this.completedRequests.update(current => {
      const next = new Set(current);

      next.add(name);

      return next;
    });
  }

  /**
   * Reset trạng thái request.
   */
  private resetCompletedRequests(): void {
    this.completedRequests.set(new Set());
  }

  // ============================================================
  // PAGE DATA
  // ============================================================

  /**
   * Không khởi tạo PC mặc định.
   * Giá trị được lấy từ route.data.
   */
  pageType = '';

  page = 1;

  readonly PER_PAGE = 9;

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

  private readonly API_URL = 'http://localhost:3001';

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
        'PC',
        'Console',
        'PC & Console',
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
  // Chỉ đăng ký trên Browser.
  // ============================================================

  private initializeSubscriptions(): void {

    // LISTING

    this.actions$
      .pipe(
        ofType(
          loadPublicListingSuccess,
          loadPublicListingFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.markRequestCompleted('listing');
      });

    // TRENDING

    this.actions$
      .pipe(
        ofType(
          loadTrendingNewsSuccess,
          loadTrendingNewsFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.markRequestCompleted('trending');
      });

  }

  // ============================================================
  // INIT
  // ============================================================

  ngOnInit(): void {

    /**
     * Browser:
     * Đăng ký subscriptions trước khi dispatch API.
     *
     * SSR:
     * Không đăng ký subscriptions.
     */
    if (this.isBrowser) {
      this.initializeSubscriptions();
    }

    /**
     * Đọc route.data trên cả SSR và Browser.
     *
     * Quan trọng:
     * Không return trước khi đọc pageType.
     */
    this.route.data
      .pipe(
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(data => {

        const routePageType = data['pageType'];

        /**
         * Xác định loại trang từ route.
         */
        if (
          typeof routePageType === 'string' &&
          routePageType.trim()
        ) {
          this.pageType = routePageType;
        } else {
          /**
           * Không sử dụng PC làm fallback khi chưa xác định route.
           */
          this.pageType = '';
        }

        /**
         * Route đã được xác định.
         */
        this.routeReady.set(true);

        /**
         * SSR chỉ xác định pageType.
         * Không gọi API trên server.
         */
        if (!this.isBrowser) {
          return;
        }

        /**
         * Khởi tạo trạng thái trang.
         */
        this.initializePage();

        /**
         * Tải dữ liệu trên Browser.
         */
        this.loadData();

      });

  }

  // ============================================================
  // INITIALIZE PAGE
  // ============================================================

  initializePage(): void {
    this.page = 1;
    this.scoreFilter = 'Tất cả';
  }

  // ============================================================
  // LOAD DATA
  // ============================================================

  private loadData(): void {

    if (!this.isBrowser) {
      return;
    }

    /**
     * Reset trạng thái hoàn thành của hai request.
     */
    this.resetCompletedRequests();

    /**
     * Query listing.
     */
    const query: PublicNewsQuery = {
      page: 1,
      limit: this.PER_PAGE,
    };

    // LISTING

    this.dispatchBrowser(
      loadPublicListing({ query }),
    );

    // TRENDING

    this.dispatchBrowser(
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

    const item = article as any;

    const rawScore =
      item.review_score ??
      item.reviewScore;

    if (
      rawScore === null ||
      rawScore === undefined ||
      rawScore === ''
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

    if (this.isReviews) {
      return articles.filter(
        article =>
          this.getReviewScore(article) !== null,
      );
    }

    const allowedCategories = (
      this.meta.categories ?? [this.pageType]
    ).map(category => this.normalize(category));

    return articles.filter(article => {

      const category = this.normalize(
        article.category?.name,
      );

      return allowedCategories.includes(category);

    });

  }

  get filteredArticles(): PublicNewsListItem[] {

    if (
      !this.isReviews ||
      this.scoreFilter === 'Tất cả'
    ) {
      return this.allArticles;
    }

    return this.allArticles.filter(article => {

      const score = this.getReviewScore(article);

      if (score === null) {
        return false;
      }

      switch (this.scoreFilter) {

        case '9+ Kiệt Tác':
          return score >= 9;

        case '8+ Rất Tốt':
          return score >= 8;

        case '7+ Tốt':
          return score >= 7;

        default:
          return true;

      }

    });

  }

  // ============================================================
  // PAGINATION
  // ============================================================

  get totalItems(): number {
    return this.filteredArticles.length;
  }

  get totalPages(): number {
    return Math.ceil(
      this.totalItems / this.PER_PAGE,
    );
  }

  get paginatedArticles(): PublicNewsListItem[] {

    const start =
      (this.page - 1) * this.PER_PAGE;

    return this.filteredArticles.slice(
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

  changeFilter(filter: string): void {
    this.scoreFilter = filter;
    this.page = 1;
  }

  goTo(page: number): void {

    const total = this.totalPages;

    if (
      total === 0 ||
      page < 1 ||
      page > total ||
      page === this.page
    ) {
      return;
    }

    this.page = page;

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
