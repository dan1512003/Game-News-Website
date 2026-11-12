
import {
  Component,
  DestroyRef,
  OnInit,
  inject,
  computed,
  signal,
  PLATFORM_ID,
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

import { FormsModule } from '@angular/forms';

import { Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  distinctUntilChanged,
  map,
} from 'rxjs';

// API ERROR
import {
  ApiPageError,
  toApiPageError,
} from '../../shared/utils/api-error.util';

// AUTH
import type {
  ApiErrorResponse,
  UserLogin,
} from '../../shared/models/auth/auth.model';

import * as AuthSelectors from '../../store/auth/auth.selectors';

// NEWS
import type {
  PublicNewsDetail,
  PublicNewsContentBlock,
  PublicRelatedNewsItem,
  PublicNewsRelatedResponse,
} from '../../store/news-public/models/news-public.model';

import * as NewsPublicActions from '../../store/news-public/store/news-public.actions';

import * as NewsPublicSelectors from '../../store/news-public/store/news-public.selectors';

// COMMENT
import type {
  PublicComment,
} from '../../store/comments-public/models/comments-public.model';

import * as CommentsPublicActions from '../../store/comments-public/store/comments-public.actions';

import * as CommentsPublicSelectors from '../../store/comments-public/store/comments-public.selectors';

// ============================================================
// INTERFACES
// ============================================================

interface Article {
  id: string;
  title: string;
  category: string;
  author: string;
  authorId: string | null;
  date: string;
  readTime: string;
  views: string;
  image: string;
  score: number | null;
  excerpt: string;
  contentBlocks: PublicNewsContentBlock[];
  tags: Array<{
    id: string;
    name: string;
  }>;
}

interface CommentView {
  id: string;
  userId: string;
  name: string;
  content: string;
  time: string;
  likes: number;
  liked: boolean;
  avatarColor: string;
  parentId: string | null;
  rootId: string;
  role: string | null;
  raw: PublicComment;
}

// ============================================================
// SSR TRANSFER STATE
// ============================================================

interface NewsDetailTransfer {
  newsId: string;

  detail: PublicNewsDetail | null;

  related: PublicNewsRelatedResponse | null;

  comments: PublicComment[];

  detailError: ApiErrorResponse | null;

  relatedError: ApiErrorResponse | null;

  commentsError: ApiErrorResponse | null;

  detailLoaded: boolean;

  relatedLoaded: boolean;

  commentsLoaded: boolean;
}

function createNewsDetailTransferKey(newsId: string) {
  return makeStateKey<NewsDetailTransfer>(
    `NEWS_DETAIL_TRANSFER_${newsId}`,
  );
}

// ============================================================
// COMPONENT
// ============================================================

@Component({
  selector: 'app-news-detail',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
  ],
  templateUrl: './news-detail.html',
  styleUrl: './news-detail.css',
})
export class NewsDetail implements OnInit {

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

  private dispatch(action: any): void {
    this.store.dispatch(action);
  }

  // ============================================================
  // CONSTANTS
  // ============================================================

  readonly COMMENT_PREVIEW_LENGTH = 180;

  readonly COLLAPSED_THREAD_SIZE = 3;

  readonly AVATAR_COLORS = [
    '#ff5c00',
    '#3b82f6',
    '#16a34a',
    '#7c3aed',
    '#dc2626',
    '#f59e0b',
    '#0891b2',
  ];

  readonly relatedPageSize = 1;

  relatedCurrentPage = 1;

  // ============================================================
  // LOCAL STATE
  // ============================================================

  private readonly currentNewsIdState = signal<string | null>(
    null,
  );

  private readonly routeArticleError = signal<string | null>(
    null,
  );

  private readonly localCommentError = signal<string | null>(
    null,
  );

  private readonly localCommentSuccess = signal<string | null>(
    null,
  );

  readonly currentNewsId = this.currentNewsIdState;

  // ============================================================
  // PAGE REQUESTS
  // ============================================================

  private readonly completedRequests = signal<Set<string>>(
    new Set(),
  );

  private readonly requiredRequests = 3;

  readonly hasLoadedPage = computed(
    () => this.completedRequests().size >= this.requiredRequests,
  );

  readonly pageLoading = computed(() => {

    if (!this.currentNewsId()) {
      return false;
    }

    return (
      !this.hasLoadedPage() ||
      this.publicNewsDetailLoading() ||
      this.publicCommentsLoading()
    );
  });

  readonly pageError = computed<ApiPageError | null>(() => {

    if (!this.hasLoadedPage()) {
      return null;
    }

    const error =
      this.publicNewsError() ??
      this.publicCommentsError();

    return error
      ? toApiPageError(error)
      : null;
  });

  private markRequestCompleted(name: string): void {

    this.completedRequests.update(current => {

      const next = new Set(current);

      next.add(name);

      return next;
    });
  }

  private resetCompletedRequests(): void {
    this.completedRequests.set(new Set());
  }

  private markAllRequestsCompleted(): void {

    this.completedRequests.set(
      new Set([
        'detail',
        'related',
        'comments',
      ]),
    );
  }

  // ============================================================
  // SSR TRANSFER DATA
  // ============================================================

  private ssrTransferData: NewsDetailTransfer | null = null;

  private ssrRequestId: string | null = null;

  private initializeSsrTransferData(newsId: string): void {

    if (!this.isServer) {
      return;
    }

    this.ssrRequestId = newsId;

    this.ssrTransferData = {

      newsId,

      detail: null,

      related: null,

      comments: [],

      detailError: null,

      relatedError: null,

      commentsError: null,

      detailLoaded: false,

      relatedLoaded: false,

      commentsLoaded: false,
    };
  }

  // ============================================================
  // SAVE TRANSFER STATE
  // ============================================================

  private saveSsrTransferState(): void {

    if (
      !this.isServer ||
      !this.ssrTransferData ||
      !this.ssrRequestId
    ) {
      return;
    }

    const data = this.ssrTransferData;

    const allLoaded =
      data.detailLoaded &&
      data.relatedLoaded &&
      data.commentsLoaded;

    if (!allLoaded) {
      return;
    }

    const key = createNewsDetailTransferKey(
      this.ssrRequestId,
    );

    this.transferState.set(
      key,
      data,
    );
  }

  // ============================================================
  // BROWSER HYDRATION
  // ============================================================

  private restoreTransferState(newsId: string): boolean {

    if (!this.isBrowser) {
      return false;
    }

    const key = createNewsDetailTransferKey(newsId);

    if (!this.transferState.hasKey(key)) {
      return false;
    }

    const transfer = this.transferState.get(
      key,
      null as unknown as NewsDetailTransfer,
    );

    // Xóa TransferState sau khi đọc.
    this.transferState.remove(key);

    if (
      !transfer ||
      transfer.newsId !== newsId ||
      !transfer.detailLoaded ||
      !transfer.relatedLoaded ||
      !transfer.commentsLoaded
    ) {
      return false;
    }

    // ----------------------------------------------------------
    // HYDRATE NEWS DETAIL + RELATED
    // ----------------------------------------------------------

    this.dispatch(
      NewsPublicActions.hydratePublicNewsDetail({
        newsId: transfer.newsId,

        item: transfer.detail,

        related: transfer.related,

        detailError: transfer.detailError,

        relatedError: transfer.relatedError,
      }),
    );

    // ----------------------------------------------------------
    // HYDRATE COMMENTS
    // ----------------------------------------------------------

    this.dispatch(
      CommentsPublicActions.hydratePublicComments({
        newsId: transfer.newsId,

        comments: transfer.comments,

        error: transfer.commentsError,
      }),
    );

    // Đánh dấu tất cả request đã hoàn tất.
    this.markAllRequestsCompleted();

    return true;
  }

  // ============================================================
  // SSR ACTION SUBSCRIPTIONS
  // ============================================================

  private initializeSubscriptions(): void {

    // ==========================================================
    // NEWS DETAIL SUCCESS
    // ==========================================================

    this.actions$
      .pipe(
        ofType(
          NewsPublicActions.loadPublicNewsDetailSuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ item }) => {

        this.markRequestCompleted('detail');

        if (
          !this.isServer ||
          !this.ssrTransferData ||
          !this.ssrRequestId ||
          String(item.id) !== this.ssrRequestId
        ) {
          return;
        }

        this.ssrTransferData.detail = item;

        this.ssrTransferData.detailError = null;

        this.ssrTransferData.detailLoaded = true;

        this.saveSsrTransferState();
      });

    // ==========================================================
    // NEWS DETAIL FAILURE
    // ==========================================================

    this.actions$
      .pipe(
        ofType(
          NewsPublicActions.loadPublicNewsDetailFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {

        this.markRequestCompleted('detail');

        if (
          !this.isServer ||
          !this.ssrTransferData
        ) {
          return;
        }

        this.ssrTransferData.detail = null;

        this.ssrTransferData.detailError = error;

        this.ssrTransferData.detailLoaded = true;

        this.saveSsrTransferState();
      });

    // ==========================================================
    // RELATED NEWS SUCCESS
    // ==========================================================

    this.actions$
      .pipe(
        ofType(
          NewsPublicActions.loadRelatedNewsSuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ response }) => {

        this.markRequestCompleted('related');

        if (
          !this.isServer ||
          !this.ssrTransferData
        ) {
          return;
        }

        this.ssrTransferData.related = response;

        this.ssrTransferData.relatedError = null;

        this.ssrTransferData.relatedLoaded = true;

        this.saveSsrTransferState();
      });

    // ==========================================================
    // RELATED NEWS FAILURE
    // ==========================================================

    this.actions$
      .pipe(
        ofType(
          NewsPublicActions.loadRelatedNewsFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {

        this.markRequestCompleted('related');

        if (
          !this.isServer ||
          !this.ssrTransferData
        ) {
          return;
        }

        this.ssrTransferData.related = null;

        this.ssrTransferData.relatedError = error;

        this.ssrTransferData.relatedLoaded = true;

        this.saveSsrTransferState();
      });

    // ==========================================================
    // COMMENTS SUCCESS
    // ==========================================================

    this.actions$
      .pipe(
        ofType(
          CommentsPublicActions.loadCommentsSuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ newsId, comments }) => {

        if (
          this.isServer &&
          newsId !== this.ssrRequestId
        ) {
          return;
        }

        this.markRequestCompleted('comments');

        if (
          !this.isServer ||
          !this.ssrTransferData
        ) {
          return;
        }

        this.ssrTransferData.comments = comments;

        this.ssrTransferData.commentsError = null;

        this.ssrTransferData.commentsLoaded = true;

        this.saveSsrTransferState();
      });

    // ==========================================================
    // COMMENTS FAILURE
    // ==========================================================

    this.actions$
      .pipe(
        ofType(
          CommentsPublicActions.loadCommentsFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {

        this.markRequestCompleted('comments');

        if (
          !this.isServer ||
          !this.ssrTransferData
        ) {
          return;
        }

        this.ssrTransferData.comments = [];

        this.ssrTransferData.commentsError = error;

        this.ssrTransferData.commentsLoaded = true;

        this.saveSsrTransferState();
      });
  }

  // ============================================================
  // INIT
  // ============================================================

  ngOnInit(): void {

    // Đăng ký Actions trên cả SSR và Browser.
    this.initializeSubscriptions();

    // Theo dõi route ID trên cả SSR và Browser.
    this.route.paramMap
      .pipe(
        map(params => params.get('id')),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(id => {
        this.handleRouteChange(id);
      });
  }


getCommentDisplayName(comment: CommentView): string {
  if (!this.user) {
    return comment.name;
  }

  const currentUserId = this.normalizeId(
    this.getUserId(this.user),
  );

  const commentUserId = this.normalizeId(
    comment.userId,
  );

  return currentUserId &&
    commentUserId &&
    currentUserId === commentUserId
      ? 'Bạn'
      : comment.name;
}

  // ============================================================
  // HANDLE ROUTE CHANGE
  // ============================================================

  private handleRouteChange(id: string | null): void {

    this.currentNewsIdState.set(id);

    this.routeArticleError.set(null);

    this.localCommentError.set(null);

    this.localCommentSuccess.set(null);

    this.relatedCurrentPage = 1;

    this.visibleCommentCount = 2;

    this.expandedComments = {};

    this.expandedReplies = {};

    this.replyOpen = {};

    this.replyTexts = {};

    this.resetCompletedRequests();

    if (!id) {

      this.routeArticleError.set(
        'Không tìm thấy mã bài viết.',
      );

      this.markAllRequestsCompleted();

      return;
    }

    // ==========================================================
    // BROWSER: RESTORE TRANSFER STATE
    // ==========================================================

    if (this.isBrowser) {

      const restored = this.restoreTransferState(id);

      // Có dữ liệu SSR thì không gọi lại API.
      if (restored) {
        return;
      }

      // Không có TransferState thì tải dữ liệu mới.
      this.dispatch(
        NewsPublicActions.clearPublicNewsDetail(),
      );

      this.dispatch(
        CommentsPublicActions.clearComments(),
      );
    }

    // ==========================================================
    // SERVER: INITIALIZE TRANSFER DATA
    // ==========================================================

    if (this.isServer) {
      this.initializeSsrTransferData(id);
    }

    // ==========================================================
    // LOAD DATA
    // ==========================================================

    this.loadInitialData(id);
  }

  // ============================================================
  // LOAD INITIAL DATA
  // ============================================================

  private loadInitialData(id: string): void {

    // DETAIL
    this.dispatch(
      NewsPublicActions.loadPublicNewsDetail({
        id,
      }),
    );

    // RELATED NEWS
    this.dispatch(
      NewsPublicActions.loadRelatedNews({
        id,
        page: 1,
        limit: this.relatedPageSize,
      }),
    );

    // COMMENTS
    this.dispatch(
      CommentsPublicActions.loadComments({
        newsId: id,
        sortBy: this.sortBy,
      }),
    );
  }

  // ============================================================
  // NGRX SELECTORS
  // ============================================================

  readonly authUser = this.store.selectSignal(
    AuthSelectors.selectAuthUser,
  );

  readonly publicNewsDetail = this.store.selectSignal(
    NewsPublicSelectors.selectPublicNewsDetail,
  );

  readonly publicNewsDetailLoading = this.store.selectSignal(
    NewsPublicSelectors.selectPublicNewsDetailLoading,
  );

  readonly publicNewsError = this.store.selectSignal(
    NewsPublicSelectors.selectNewsPublicError,
  );

  readonly relatedNewsResponse = this.store.selectSignal(
    NewsPublicSelectors.selectRelatedNewsResponse,
  );

  readonly publicComments = this.store.selectSignal(
    CommentsPublicSelectors.selectPublicComments,
  );

  readonly publicCommentsLoading = this.store.selectSignal(
    CommentsPublicSelectors.selectPublicCommentsLoading,
  );

  readonly publicCommentSubmitting = this.store.selectSignal(
    CommentsPublicSelectors.selectPublicCommentSubmitting,
  );

  readonly publicCommentsError = this.store.selectSignal(
    CommentsPublicSelectors.selectCommentsPublicError,
  );

  readonly publicCommentsSuccessMessage = this.store.selectSignal(
    CommentsPublicSelectors.selectCommentsPublicSuccessMessage,
  );
readonly publicCommentsSorting = this.store.selectSignal(
  CommentsPublicSelectors.selectPublicCommentsSorting,
);
  // ============================================================
  // ARTICLE
  // ============================================================

  readonly article = computed<Article | null>(() => {

    const item = this.publicNewsDetail();

    const currentId = this.currentNewsId();

    if (
      !item ||
      !currentId ||
      String(item.id) !== currentId
    ) {
      return null;
    }

    return this.mapNewsToArticle(item);
  });

  get user(): UserLogin | null {
    return this.authUser();
  }

  get isArticleLoading(): boolean {

    return (
      Boolean(this.currentNewsId()) &&
      (
        this.pageLoading() ||
        (
          !this.article() &&
          !this.articleError
        )
      )
    );
  }

  get articleError(): string | null {

    return (
      this.routeArticleError() ??
      this.pageError()?.message ??
      null
    );
  }

  // ============================================================
  // COMMENT STATE
  // ============================================================

  get isCommentsLoading(): boolean {
    return this.publicCommentsLoading();
  }

  get isCommentSubmitting(): boolean {
    return this.publicCommentSubmitting();
  }

  get commentError(): string | null {

    return (
      this.localCommentError() ??
      this.publicCommentsError()?.message ??
      null
    );
  }

  get commentSuccessMessage(): string | null {

    return (
      this.localCommentSuccess() ??
      this.publicCommentsSuccessMessage() ??
      null
    );
  }

  // ============================================================
  // RELATED / COMMENTS DATA
  // ============================================================

  private get relatedItems(): PublicRelatedNewsItem[] {
    return this.relatedNewsResponse()?.items ?? [];
  }

  private get relatedTotalPageCount(): number {

    return Number(
      this.relatedNewsResponse()?.totalPages ?? 0,
    );
  }

  private get rawComments(): PublicComment[] {
    return this.publicComments() ?? [];
  }

  // ============================================================
  // COMMENT FORM STATE
  // ============================================================

  newComment = '';

  sortBy: 'newest' | 'popular' = 'newest';

  visibleCommentCount = 2;

  expandedComments: Record<string, boolean> = {};

  replyOpen: Record<string, boolean> = {};

  replyTexts: Record<string, string> = {};

  expandedReplies: Record<string, boolean> = {};

  // ============================================================
  // COMMENTS
  // ============================================================

  get comments(): CommentView[] {

    return this.rawComments.map(
      comment => this.mapComment(comment),
    );
  }

  get sortedComments(): CommentView[] {

    const roots = this.comments.filter(
      comment => comment.parentId === null,
    );

    return roots.sort((a, b) =>
      this.sortBy === 'popular'
        ? b.likes - a.likes
        : this.dateValue(b.raw.createdAt) -
          this.dateValue(a.raw.createdAt),
    );
  }

  get visibleComments(): CommentView[] {

    return this.sortedComments.slice(
      0,
      this.visibleCommentCount,
    );
  }

  // ============================================================
  // RELATED PAGINATION
  // ============================================================

  get relatedTotalPages(): number {
    return this.relatedTotalPageCount;
  }

  get paginatedRelatedArticles(): Article[] {

    return this.relatedItems.map(
      item => this.mapRelatedToArticle(item),
    );
  }

  get relatedPaginationItems(): Array<number | 'dots'> {

    const total = this.relatedTotalPages;

    const current = this.relatedCurrentPage;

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
  // AVATAR
  // ============================================================

  getAvatarLetter(
    name: string | undefined | null,
  ): string {

    return name?.trim()?.charAt(0)?.toUpperCase() || 'A';
  }

  getAvatarColor(value: string): string {

    let hash = 0;

    for (let i = 0; i < value.length; i++) {
      hash = (hash * 31 + value.charCodeAt(i)) | 0;
    }

    return (
      this.AVATAR_COLORS[
        Math.abs(hash) % this.AVATAR_COLORS.length
      ] ?? '#ff5c00'
    );
  }

  // ============================================================
  // AUTHOR ROLE
  // ============================================================

  get articleAuthorRole(): string {

    if (this.isCurrentUserAuthor()) {
      return 'Tác giả';
    }

    return 'Tác giả bài viết';
  }

  isCurrentUserAuthor(): boolean {

    if (!this.user || !this.article()?.authorId) {
      return false;
    }

    return (
      this.normalizeId(this.getUserId(this.user)) ===
      this.normalizeId(this.article()!.authorId)
    );
  }

  get currentUserRoleLabel(): string {

    const role = String(
      (this.user as any)?.role ?? '',
    ).toLowerCase();

    if (
      role === 'admin' ||
      role === 'super_admin'
    ) {
      return 'Quản trị viên';
    }

    if (this.isCurrentUserAuthor()) {
      return 'Tác giả';
    }

    return 'Thành viên';
  }

  getCommentRoleLabel(
    comment: CommentView,
  ): string | null {

    const role = String(
      comment.role ?? '',
    ).toLowerCase();

    if (
      role === 'admin' ||
      role === 'super_admin'
    ) {
      return 'Quản trị viên';
    }

    if (
      this.user &&
      this.normalizeId(comment.userId) ===
      this.normalizeId(this.getUserId(this.user))
    ) {

      const currentRole = String(
        (this.user as any)?.role ?? '',
      ).toLowerCase();

      if (
        currentRole === 'admin' ||
        currentRole === 'super_admin'
      ) {
        return 'Quản trị viên';
      }
    }

    if (
      this.article()?.authorId &&
      this.normalizeId(comment.userId) ===
      this.normalizeId(this.article()!.authorId)
    ) {
      return 'Tác giả';
    }

    return null;
  }

  // ============================================================
  // USER ID
  // ============================================================

  private getUserId(user: UserLogin | null): string {

    const value = user as any;

    return String(
      value?.userId ??
      value?.user_id ??
      value?.id ??
      '',
    );
  }

  private normalizeId(
    value: string | number | null | undefined,
  ): string {

    return String(value ?? '').trim();
  }

  // ============================================================
  // MAP NEWS TO ARTICLE
  // ============================================================

  private mapNewsToArticle(
    item: PublicNewsDetail,
  ): Article {

    const blocks = [
      ...(item.contentBlocks ?? []),
    ].sort(
      (a, b) =>
        Number(a.position ?? 0) -
        Number(b.position ?? 0),
    );

    const text = blocks
      .filter(
        block =>
          !['image', 'video'].includes(
            String(block.type).toLowerCase(),
          ),
      )
      .map(block =>
        String(block.content ?? '').replace(
          /<[^>]*>/g,
          ' ',
        ),
      )
      .join(' ');

    const words = text
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;

    const author = item.author;

    return {

      id: String(item.id),

      title: item.title ?? 'Bài viết',

      category: item.category?.name ?? 'Game',

      author: author?.username ?? 'GameZone',

      authorId:
        author?.id == null
          ? null
          : String(author.id),

      date: this.formatArticleDate(item.publishedAt),

      readTime: `${Math.max(1, Math.ceil(words / 200))} phút đọc`,

      views: String(item.views ?? 0),

      image: this.resolveImageUrl(
        item.thumbnail ?? '',
      ),

      score:
        item.reviewScore == null
          ? null
          : Number(item.reviewScore),

      excerpt: String(item.summary ?? ''),

      contentBlocks: blocks,

      tags: item.tags ?? [],
    };
  }

  // ============================================================
  // MAP RELATED NEWS
  // ============================================================

  private mapRelatedToArticle(
    item: PublicRelatedNewsItem,
  ): Article {

    return {

      id: String(item.id),

      title: item.title,

      category: item.category?.name ?? 'Game',

      author: item.author?.username ?? 'GameZone',

      authorId:
        item.author?.id == null
          ? null
          : String(item.author.id),

      date: this.formatArticleDate(item.publishedAt),

      readTime: '',

      views: '',

      image: this.resolveImageUrl(
        item.thumbnail ?? '',
      ),

      score: null,

      excerpt: String(item.summary ?? ''),

      contentBlocks: [],

      tags: item.tags ?? [],
    };
  }

  // ============================================================
  // MAP COMMENT
  // ============================================================

  private mapComment(
    comment: PublicComment,
  ): CommentView {

    const role =
      (comment.user as { role?: string } | null)?.role ??
      null;

    const parentId =
      comment.parentId == null
        ? null
        : String(comment.parentId);

    return {

      id: String(comment.id),

      userId: String(comment.userId),

      name: comment.user?.username ?? 'Người dùng',

      content: comment.content ?? '',

      time: this.formatRelativeDate(comment.createdAt),

      likes: Number(comment.likes ?? 0),

      liked: Boolean(comment.liked),

      avatarColor: this.getAvatarColor(
        String(comment.userId ?? comment.id),
      ),

      parentId,

      rootId: String(
        comment.rootId ??
        comment.parentId ??
        comment.id,
      ),

      role,

      raw: comment,
    };
  }

  // ============================================================
  // IMAGE URL
  // ============================================================

  resolveImageUrl(value: string): string {

    const url = String(value ?? '').trim();

    if (!url) {
      return '';
    }

    if (
      /^(https?:)?\/\//i.test(url) ||
      url.startsWith('data:')
    ) {
      return url;
    }

    const apiBase = 'http://localhost:3002';

    return `${apiBase}/${url.replace(/^\/+/, '')}`;
  }

  // ============================================================
  // DATE FORMAT
  // ============================================================

  private formatArticleDate(
    value: Date | string | null | undefined,
  ): string {

    if (!value) {
      return 'Chưa cập nhật';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return String(value);
    }

    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(date);
  }

  private formatRelativeDate(
    value: Date | string,
  ): string {

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return String(value ?? '');
    }

    const diff = Math.max(
      0,
      Date.now() - date.getTime(),
    );

    const minutes = Math.floor(diff / 60000);

    if (minutes < 1) {
      return 'Vừa xong';
    }

    if (minutes < 60) {
      return `${minutes} phút trước`;
    }

    const hours = Math.floor(minutes / 60);

    if (hours < 24) {
      return `${hours} giờ trước`;
    }

    const days = Math.floor(hours / 24);

    if (days < 7) {
      return `${days} ngày trước`;
    }

    return this.formatArticleDate(value);
  }

  private dateValue(
    value: Date | string,
  ): number {

    const date = new Date(value).getTime();

    return Number.isNaN(date) ? 0 : date;
  }

  // ============================================================
  // SHARE
  // ============================================================

  share(type: string): void {

    if (!this.isBrowser || !this.article()) {
      return;
    }

    const url = window.location.href;

    if (type === 'Copy') {

      navigator.clipboard?.writeText(url);

      return;
    }

    if (type === 'Twitter') {

      window.open(
        `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(this.article()!.title)}`,
        '_blank',
        'noopener,noreferrer',
      );

      return;
    }

    if (type === 'Facebook') {

      window.open(
        `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
        '_blank',
        'noopener,noreferrer',
      );
    }
  }

  // ============================================================
  // SORT COMMENTS
  // ============================================================

 setSortBy(value: 'newest' | 'popular'): void {
  if (!this.isBrowser || this.sortBy === value) {
    return;
  }

  this.sortBy = value;

  const newsId = this.currentNewsId();

  if (!newsId) {
    return;
  }

  this.dispatch(
    CommentsPublicActions.sortComments({
      newsId,
      sortBy: value,
    }),
  );
}
  // ============================================================
  // SHOW / COLLAPSE COMMENTS
  // ============================================================

  showMoreComments(): void {

    if (
      this.visibleCommentCount <
      this.sortedComments.length
    ) {
      this.visibleCommentCount++;
    }
  }

  collapseComments(): void {
    this.visibleCommentCount = 2;
  }

  // ============================================================
  // REPLIES
  // ============================================================

  getReplies(rootId: string): CommentView[] {

    return this.comments
      .filter(
        comment =>
          comment.rootId === rootId &&
          comment.parentId !== null,
      )
      .sort(
        (a, b) =>
          this.dateValue(a.raw.createdAt) -
          this.dateValue(b.raw.createdAt),
      );
  }

  getDirectReplies(
    parentId: string,
  ): CommentView[] {

    return this.comments
      .filter(
        comment => comment.parentId === parentId,
      )
      .sort(
        (a, b) =>
          this.dateValue(a.raw.createdAt) -
          this.dateValue(b.raw.createdAt),
      );
  }

  findComment(
    id: string,
  ): CommentView | undefined {

    return this.comments.find(
      comment => comment.id === id,
    );
  }

  // ============================================================
  // SUBMIT COMMENT
  // ============================================================

  submitComment(): void {

    if (!this.isBrowser) {
      return;
    }

    if (!this.user) {
      this.goToLogin();
      return;
    }

    const content = this.newComment.trim();

    const newsId = this.currentNewsId();

    if (
      !content ||
      !newsId ||
      this.isCommentSubmitting
    ) {
      return;
    }

    this.localCommentError.set(null);

    this.localCommentSuccess.set(null);

    this.dispatch(
      CommentsPublicActions.createComment({
        newsId,
        dto: {
          content,
        },
      }),
    );

    this.newComment = '';
  }

  // ============================================================
  // LIKE COMMENT
  // ============================================================

  likeComment(id: string): void {

    if (!this.isBrowser) {
      return;
    }

    if (!this.user) {
      this.goToLogin();
      return;
    }

    const newsId = this.currentNewsId();

    if (!newsId) {
      return;
    }

    this.dispatch(
      CommentsPublicActions.toggleCommentLike({
        newsId,
        commentId: id,
        sortBy: this.sortBy,
      }),
    );
  }

  // ============================================================
  // TOGGLE REPLY
  // ============================================================

  toggleReply(id: string): void {

    if (!this.isBrowser) {
      return;
    }

    if (!this.user) {
      this.goToLogin();
      return;
    }

    this.replyOpen[id] = !this.replyOpen[id];
  }

  // ============================================================
  // SUBMIT REPLY
  // ============================================================

  submitReply(parent: CommentView): void {

    if (!this.isBrowser) {
      return;
    }

    if (!this.user) {
      this.goToLogin();
      return;
    }

    const content = this.replyTexts[parent.id]?.trim();

    const newsId = this.currentNewsId();

    if (
      !content ||
      !newsId ||
      this.isCommentSubmitting
    ) {
      return;
    }

    this.localCommentError.set(null);

    this.localCommentSuccess.set(null);

    this.dispatch(
      CommentsPublicActions.createComment({
        newsId,
        dto: {
          content,
          parentId: parent.id,
        },
      }),
    );

    this.replyTexts[parent.id] = '';

    this.replyOpen[parent.id] = false;

    this.expandedReplies[parent.rootId] = true;
  }

  // ============================================================
  // LOGIN - NATIVE FULL PAGE NAVIGATION
  // ============================================================

  goToLogin(): void {

    if (!this.isBrowser) {
      return;
    }

    const returnUrl =
      window.location.pathname +
      window.location.search +
      window.location.hash;

    window.location.href =
      `/login?returnUrl=${encodeURIComponent(returnUrl)}`;
  }

  // ============================================================
  // REPLY MENTION
  // ============================================================

  shouldShowReplyMention(
    comment: CommentView,
  ): boolean {

    return (
      comment.parentId !== null &&
      comment.parentId !== comment.rootId
    );
  }

  getParentName(
    comment: CommentView,
  ): string {

    if (!comment.parentId) {
      return '';
    }

    return (
      this.findComment(comment.parentId)?.name ?? ''
    );
  }

  // ============================================================
  // COMMENT CONTENT
  // ============================================================

  isLongComment(
    comment: CommentView,
  ): boolean {

    return (
      comment.content.length >
      this.COMMENT_PREVIEW_LENGTH
    );
  }

  getVisibleCommentContent(
    comment: CommentView,
  ): string {

    if (
      !this.isLongComment(comment) ||
      this.expandedComments[comment.id]
    ) {
      return comment.content;
    }

    return `${comment.content
      .slice(0, this.COMMENT_PREVIEW_LENGTH)
      .trimEnd()}…`;
  }

  toggleCommentContent(id: string): void {

    this.expandedComments[id] =
      !this.expandedComments[id];
  }

  // ============================================================
  // COLLAPSE REPLIES
  // ============================================================

  countReplies(
    comment: CommentView,
  ): number {

    return this.comments.filter(
      item =>
        item.rootId === comment.rootId &&
        item.parentId !== null,
    ).length;
  }

  shouldCollapseReplies(
    comment: CommentView,
  ): boolean {

    return (
      this.countReplies(comment) >=
      this.COLLAPSED_THREAD_SIZE
    );
  }

  shouldShowReplies(
    comment: CommentView,
  ): boolean {

    return (
      !this.shouldCollapseReplies(comment) ||
      Boolean(this.expandedReplies[comment.rootId])
    );
  }

  toggleReplies(rootId: string): void {

    this.expandedReplies[rootId] =
      !this.expandedReplies[rootId];
  }

  // ============================================================
  // RELATED ARTICLES
  // ============================================================

  getRelatedArticles(): Article[] {
    return this.paginatedRelatedArticles;
  }

  goToRelatedPage(page: number): void {

    if (
      !this.isBrowser ||
      page < 1 ||
      page > this.relatedTotalPages ||
      page === this.relatedCurrentPage ||
      !this.currentNewsId()
    ) {
      return;
    }

    this.relatedCurrentPage = page;

    this.dispatch(
      NewsPublicActions.loadRelatedNews({
        id: this.currentNewsId()!,
        page,
        limit: this.relatedPageSize,
      }),
    );

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  }

  previousRelatedPage(): void {

    this.goToRelatedPage(
      this.relatedCurrentPage - 1,
    );
  }

  nextRelatedPage(): void {

    this.goToRelatedPage(
      this.relatedCurrentPage + 1,
    );
  }
}
