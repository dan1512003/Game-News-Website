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
  isPlatformBrowser,
} from '@angular/common';

import { RouterLink } from '@angular/router';

import { Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

// API ERROR
import {
  ApiPageError,
  toApiPageError,
} from '../../../../shared/utils/api-error.util';

// NEWS MODEL
import {
  PublicNewsListItem,
  PublicNewsQuery,
} from '../../../../store/news-public/models/news-public.model';

// NEWS ACTIONS
import {
  loadPublicListing,
  loadPublicListingSuccess,
  loadPublicListingFailure,
  loadTrendingNews,
  loadTrendingNewsSuccess,
  loadTrendingNewsFailure,
} from '../../../../store/news-public/store/news-public.actions';

// NEWS SELECTORS
import {
  selectNewsPublicError,
  selectPublicListingLoading,
  selectPublicNewsItems,
  selectPublicListingPagination,
  selectTrendingNews,
  selectTrendingNewsLoading,
} from '../../../../store/news-public/store/news-public.selectors';

import { AppState } from '../../../../app.state';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home implements OnInit {
  private readonly store = inject(Store<AppState>);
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
  // PAGE REQUESTS
  // ============================================================

  private readonly completedRequests = signal<Set<string>>(
    new Set(),
  );

  private readonly requiredRequests = signal<string[]>([
    'listing',
    'trending',
  ]);

  readonly hasLoadedPage = computed(() => {
    const completed = this.completedRequests();

    return this.requiredRequests().every(
      request => completed.has(request),
    );
  });

  readonly pageLoading = computed(() => {
    const required = this.requiredRequests();

    return (
      !this.hasLoadedPage() ||
      this.listingLoading() ||
      (
        required.includes('trending') &&
        this.trendingLoading()
      )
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
  }

  private resetCompletedRequests(
    required: string[],
  ): void {
    this.completedRequests.set(new Set());
    this.requiredRequests.set(required);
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

  readonly listingPagination = this.store.selectSignal(
    selectPublicListingPagination,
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
  // PAGE DATA
  // ============================================================

  readonly heroArticle = computed(
    () => this.newsItems()[0] ?? null,
  );

  readonly secondaryFeatured = computed(
    () => this.newsItems().slice(1, 3),
  );

  readonly news = computed(
    () => this.newsItems().slice(3),
  );

  readonly PER_PAGE = 9;

  page = 1;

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
    // SSR: Không đăng ký subscription và không dispatch API.
    if (!this.isBrowser) {
      return;
    }

    // Browser: Đăng ký subscription trước khi dispatch API.
    this.initializeSubscriptions();

    this.loadInitialData();
  }

  // ============================================================
  // INITIAL DATA
  // ============================================================

  private loadInitialData(): void {
    if (!this.isBrowser) {
      return;
    }

    this.resetCompletedRequests([
      'listing',
      'trending',
    ]);

    this.loadPage(1);

    this.dispatchBrowser(
      loadTrendingNews({ limit: 5 }),
    );
  }

  // ============================================================
  // LOAD PAGE
  // ============================================================

  private loadPage(page: number): void {
    if (!this.isBrowser) {
      return;
    }

    this.page = page;

    const query: PublicNewsQuery = {
      page,
      limit: this.PER_PAGE,
    };

    this.dispatchBrowser(
      loadPublicListing({ query }),
    );
  }

  // ============================================================
  // PAGINATION DATA
  // ============================================================

  get total(): number {
    return this.listingPagination()?.total ?? 0;
  }

  get totalPages(): number {
    return this.listingPagination()?.totalPages ?? 0;
  }

  get currentPage(): number {
    return this.listingPagination()?.page ?? this.page;
  }

  get paginationItems(): (number | 'dots')[] {
    const total = this.totalPages;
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
      return [1, 2, 3, 4, 'dots', total - 1, total];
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
      page < 1 ||
      page > this.totalPages ||
      page === this.currentPage ||
      this.listingLoading()
    ) {
      return;
    }

    // Chuyển trang chỉ cần chờ listing.
    // Không cần tải lại trending.
    this.resetCompletedRequests([
      'listing',
    ]);

    this.loadPage(page);

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  }

  previousPage(): void {
    this.goTo(this.currentPage - 1);
  }

  nextPage(): void {
    this.goTo(this.currentPage + 1);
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

  private readonly API_URL = 'http://localhost:3001';

  getThumbnailUrl(
    thumbnail: string | null | undefined,
  ): string {
    if (!thumbnail?.trim()) {
      return 'assets/images/news-placeholder.jpg';
    }

    const path = thumbnail.trim();

    // Backend trả về URL đầy đủ.
    if (/^https?:\/\//i.test(path)) {
      return path;
    }

    // Backend trả về đường dẫn tương đối.
    return `${this.API_URL}/${path.replace(/^\/+/, '')}`;
  }
}