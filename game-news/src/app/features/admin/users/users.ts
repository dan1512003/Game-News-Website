
import {
  CommonModule,
  isPlatformBrowser,
} from '@angular/common';

import {
  afterNextRender,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  makeStateKey,
  PendingTasks,
  PLATFORM_ID,
  signal,
  TransferState,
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

import type { AppState } from '../../../app.state';

import {
  User,
  UserDetail,
  UserStatus,
  UpdateUserDto,
  UserQuery,
  UserListResponse,
} from '../../../store/users/models/users.model';

import * as UserActions
  from '../../../store/users/users.actions';

import * as UserSelectors
  from '../../../store/users/users.selectors';

import {
  ApiPageError,
  getApiErrorMessage,
  getApiErrorStatus,
  getApiErrorStatusName,
  isApiForbiddenError,
  toApiPageError,
} from '../../../shared/utils/api-error.util';

// ==========================================================
// SSR TRANSFER STATE
// ==========================================================

type UserLoadError =
  ReturnType<
    typeof UserActions.loadUsersFailure
  >['error'];

interface UserPageTransfer {
  response: UserListResponse | null;
  error: UserLoadError | null;
  loaded: boolean;
}

const USER_PAGE_TRANSFER_KEY =
  makeStateKey<UserPageTransfer>(
    'GAMEZONE_USER_PAGE_TRANSFER',
  );

// ==========================================================
// COMPONENT
// ==========================================================

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
  ],
  styleUrl: './users.css',
  templateUrl: './users.html',
})
export class Users implements OnInit {

  // ========================================================
  // INJECT
  // ========================================================

  private readonly store = inject(Store<AppState>);

  private readonly actions$ = inject(Actions);

  private readonly destroyRef = inject(DestroyRef);

  private readonly platformId = inject(PLATFORM_ID);

  private readonly transferState = inject(TransferState);

  private readonly pendingTasks = inject(PendingTasks);

  private readonly route = inject(ActivatedRoute);

  private readonly isBrowser = isPlatformBrowser(
    this.platformId,
  );

  // ========================================================
  // CONFIG
  // ========================================================

  readonly PER_PAGE = 3;

  private releasePendingTask: (() => void) | null = null;

  private initialRequestCompleted = false;

  // ========================================================
  // SUCCESS FLASH MESSAGE
  // ========================================================

  private readonly SUCCESS_MESSAGE_STORAGE_KEY =
    'GAMEZONE_USERS_SUCCESS_MESSAGE';

  readonly refreshingAfterMutation = signal(false);

  readonly pendingSuccessMessage = signal<string | null>(
    null,
  );

  readonly visibleSuccessMessage = computed(() => {
    if (this.refreshingAfterMutation()) {
      return null;
    }

    return this.pendingSuccessMessage();
  });

  private successMessageTimeout: number | null = null;

  // ========================================================
  // STORE SIGNALS
  // ========================================================

  private readonly usersSignal = this.store.selectSignal(
    UserSelectors.selectAllUsers,
  );

  private readonly selectedUserSignal = this.store.selectSignal(
    UserSelectors.selectSelectedUser,
  );

  private readonly metaSignal = this.store.selectSignal(
    UserSelectors.selectUserMeta,
  );

  private readonly countsSignal = this.store.selectSignal(
    UserSelectors.selectUserCounts,
  );

  private readonly usersLoadingSignal = this.store.selectSignal(
    UserSelectors.selectUsersLoading,
  );

  private readonly loadingSignal = this.store.selectSignal(
    UserSelectors.selectUserLoading,
  );

  private readonly submittingSignal = this.store.selectSignal(
    UserSelectors.selectUserSubmitting,
  );

  private readonly deletingSignal = this.store.selectSignal(
    UserSelectors.selectUserDeleting,
  );

  private readonly errorSignal = this.store.selectSignal(
    UserSelectors.selectUserError,
  );

  private readonly successMessageSignal = this.store.selectSignal(
    UserSelectors.selectUserSuccessMessage,
  );

  // ========================================================
  // CONFIG ROLE
  // ========================================================

  readonly roleFilterTabs: {
    key: 'all' | User['role'];
    label: string;
  }[] = [
    { key: 'all', label: 'Tất cả người dùng' },
    { key: 'admin', label: 'Admin' },
    { key: 'editor', label: 'Editor' },
    { key: 'author', label: 'Author' },
    { key: 'user', label: 'User' },
  ];

  readonly roleOptions: User['role'][] = [
    'admin',
    'editor',
    'author',
    'user',
  ];

  readonly statusOptions: UserStatus[] = [
    'pending_verification',
    'active',
    'banned',
  ];

  readonly roleStyles: Record<string, string> = {
    admin: 'role-admin',
    editor: 'role-editor',
    author: 'role-author',
    user: 'role-user',
    super_admin: 'role-admin',
  };

  readonly statusStyles: Record<string, string> = {
    pending_verification: 'status-pending',
    active: 'status-active',
    banned: 'status-banned',
  };

  readonly roleColors: Record<string, string> = {
    all: '#6b6560',
    admin: '#ff5c00',
    editor: '#3b82f6',
    author: '#a78bfa',
    user: '#6b7280',
    super_admin: '#ff5c00',
  };

  readonly statusFilterTabs: {
    key: 'all' | UserStatus;
    label: string;
  }[] = [
    { key: 'all', label: 'Tất cả trạng thái' },
    { key: 'pending_verification', label: 'Chờ xác minh' },
    { key: 'active', label: 'Hoạt động' },
    { key: 'banned', label: 'Không hoạt động' },
  ];

  readonly statusColors: Record<string, string> = {
    all: '#6b6560',
    pending_verification: '#f59e0b',
    active: '#22c55e',
    banned: '#ef4444',
  };

  // ========================================================
  // STATE
  // ========================================================

  get items(): User[] {
    return this.usersSignal();
  }

  get selectedUser(): UserDetail | null {
    return this.selectedUserSignal();
  }

  get loading(): boolean {
    return this.usersLoadingSignal();
  }

  get detailLoading(): boolean {
    return this.loadingSignal();
  }

  get submitting(): boolean {
    return this.submittingSignal();
  }

  get deleting(): boolean {
    return this.deletingSignal();
  }

  get error(): string | null {
    return this.errorSignal()?.message ?? null;
  }

  get successMessage(): string | null {
    return this.successMessageSignal();
  }

  get counts() {
    return this.countsSignal();
  }

  // ========================================================
  // PAGE LOADING
  // ========================================================

  readonly hasLoadedUsers = signal(false);

  readonly pageLoading = computed(
    () =>  
  
 this.loading 
   
   ,
  );

  readonly showTableLoading = computed(
    () => this.loading && this.usersSignal().length===0,
  );

  // ========================================================
  // PAGE ERROR
  // ========================================================

  private readonly currentPageError = computed(
    () => this.errorSignal() ?? null,
  );

  readonly forbiddenError = computed(() =>
    isApiForbiddenError(this.currentPageError()),
  );

  readonly pageError = computed<ApiPageError | null>(() => {
    const error = this.currentPageError();

    if (!error || isApiForbiddenError(error)) {
      return null;
    }

    return toApiPageError(error);
  });

  // ========================================================
  // NG-RX ACTION TRACKING
  // ========================================================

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

  // ========================================================
  // PAGINATION
  // ========================================================

  currentPage = 1;

  pageLimit = this.PER_PAGE;

  get total(): number {
    return this.metaSignal().total;
  }

  get totalPages(): number {
    return this.metaSignal().totalPages;
  }

  get recordStart(): number {
    return this.total === 0
      ? 0
      : (this.currentPage - 1) * this.pageLimit + 1;
  }

  get recordEnd(): number {
    return Math.min(
      this.currentPage * this.pageLimit,
      this.total,
    );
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

  // ========================================================
  // SEARCH & FILTER
  // ========================================================

  search = '';

  roleFilter: 'all' | User['role'] = 'all';

  statusFilter: UserStatus | '' = '';

  // ========================================================
  // MODALS
  // ========================================================

  deleteItem: User | null = null;

  viewItem: User | UserDetail | null = null;

  editItem: User | null = null;

  editRole: User['role'] = 'user';

  editStatus: UserStatus = 'active';

  private deletingLastItemOnPage = false;

  // ========================================================
  // QUERY FROM URL
  // ========================================================

  private initializeQueryFromUrl(): void {
    const params = this.route.snapshot.queryParamMap;

    const page = Number(
      params.get('page') ?? 1,
    );

    this.currentPage =
      Number.isInteger(page) && page > 0
        ? page
        : 1;

    this.search =
      params.get('search')?.trim() ?? '';

    const role = params.get('role');

    const validRole = this.roleFilterTabs.find(
      (item) => item.key === role,
    );

    this.roleFilter = validRole
      ? validRole.key as 'all' | User['role']
      : 'all';

    const status = params.get('status');

    const validStatus = this.statusFilterTabs.find(
      (item) => item.key === status,
    );

    this.statusFilter =
      validStatus && validStatus.key !== 'all'
        ? validStatus.key
        : '';
  }

  // ========================================================
  // QUERY
  // ========================================================

  private buildQuery(): UserQuery {
    return {
      page: this.currentPage,
      limit: this.pageLimit,

      ...(this.search.trim()
        ? { search: this.search.trim() }
        : {}),

      ...(this.roleFilter !== 'all'
        ? { role: this.roleFilter }
        : {}),

      ...(this.statusFilter
        ? { status: this.statusFilter }
        : {}),
    };
  }

  // ========================================================
  // FULL DOCUMENT NAVIGATION
  // ========================================================

  private navigateToPage(params?: {
    page?: number;
    search?: string;
    role?: 'all' | User['role'];
    status?: UserStatus | '';
  }): void {
    if (!this.isBrowser) {
      return;
    }

    const query = this.buildQuery();

    const page = params?.page ?? query.page ?? 1;

    const search = params?.search ?? this.search;

    const role = params?.role ?? this.roleFilter;

    const status = params?.status ?? this.statusFilter;

    const url = new URL(window.location.href);

    url.search = '';

    url.searchParams.set(
      'page',
      String(page),
    );

    if (search.trim()) {
      url.searchParams.set(
        'search',
        search.trim(),
      );
    }

    if (role !== 'all') {
      url.searchParams.set(
        'role',
        role,
      );
    }

    if (status) {
      url.searchParams.set(
        'status',
        status,
      );
    }

    window.location.href = url.toString();
  }

  // ========================================================
  // SSR INITIALIZE
  // ========================================================

  private initializeServer(): void {
    this.releasePendingTask =
      this.pendingTasks.add();

    this.destroyRef.onDestroy(() => {
      this.releasePendingTask?.();

      this.releasePendingTask = null;
    });

    this.actions$
      .pipe(
        ofType(
          UserActions.loadUsersSuccess,
          UserActions.loadUsersFailure,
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
          UserActions.loadUsersSuccess.type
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
      UserActions.loadUsers({
        query: this.buildQuery(),
      }),
    );
  }

  // ========================================================
  // COMPLETE SERVER REQUEST
  // ========================================================

  private finishServerRequest(
    transfer: UserPageTransfer,
  ): void {
    if (!this.initialRequestCompleted) {
      return;
    }

    this.transferState.set(
      USER_PAGE_TRANSFER_KEY,
      transfer,
    );

    this.hasLoadedUsers.set(true);

    this.releasePendingTask?.();

    this.releasePendingTask = null;
  }

  // ========================================================
  // BROWSER INITIALIZE
  // ========================================================

  private initializeBrowser(): void {
    if (
      this.transferState.hasKey(
        USER_PAGE_TRANSFER_KEY,
      )
    ) {
      this.restoreTransferState();

      return;
    }

    this.loadUsers();
  }

  // ========================================================
  // RESTORE TRANSFER STATE
  // ========================================================

  private restoreTransferState(): void {
    const transfer = this.transferState.get(
      USER_PAGE_TRANSFER_KEY,
      {
        response: null,
        error: null,
        loaded: false,
      },
    );

    this.transferState.remove(
      USER_PAGE_TRANSFER_KEY,
    );

    if (transfer.error) {
      this.store.dispatch(
        UserActions.loadUsersFailure({
          error: transfer.error,
        }),
      );

      this.hasLoadedUsers.set(true);

      return;
    }

    if (transfer.response) {
      this.store.dispatch(
        UserActions.loadUsersSuccess({
          response: transfer.response,
        }),
      );

      this.hasLoadedUsers.set(true);

      return;
    }

    this.loadUsers();
  }

  // ========================================================
  // SUCCESS FLASH MESSAGE
  // ========================================================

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

    this.clearSuccessMessageTimeout();

    this.successMessageTimeout = window.setTimeout(
      () => {
        this.pendingSuccessMessage.set(null);

        this.successMessageTimeout = null;
      },
      5000,
    );
  }

  private clearSuccessMessageTimeout(): void {
    if (
      !this.isBrowser ||
      this.successMessageTimeout === null
    ) {
      return;
    }

    window.clearTimeout(
      this.successMessageTimeout,
    );

    this.successMessageTimeout = null;
  }

  // ========================================================
  // START MUTATION REFRESH
  // ========================================================

  private startMutationRefresh(
    fallbackMessage: string,
  ): void {
    if (
      !this.isBrowser ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    const message =
      this.successMessageSignal()?.trim() ||
      fallbackMessage;

    this.refreshingAfterMutation.set(true);

    try {
      sessionStorage.setItem(
        this.SUCCESS_MESSAGE_STORAGE_KEY,
        message,
      );
    } catch {
      // Tiếp tục reload nếu sessionStorage lỗi.
    }

    if (
      this.deletingLastItemOnPage &&
      this.currentPage > 1
    ) {
      this.currentPage = Math.max(
        1,
        this.currentPage - 1,
      );
    }

    this.navigateToPage({
      page: this.currentPage,
      search: this.search,
      role: this.roleFilter,
      status: this.statusFilter,
    });
  }

  // ========================================================
  // LOAD USERS
  // ========================================================

  loadUsers(): void {
    if (
      !this.isBrowser ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    if (this.forbiddenError()) {
      return;
    }

    this.store.dispatch(
      UserActions.loadUsers({
        query: this.buildQuery(),
      }),
    );
  }

  // ========================================================
  // USER DATA
  // ========================================================

  get filteredUsers(): User[] {
    return this.items;
  }

  get pagedUsers(): User[] {
    return this.items;
  }

  // ========================================================
  // CHANGE PAGE
  // ========================================================

  changePage(page: number): void {
    if (
      !this.isBrowser ||
      page < 1 ||
      page > this.totalPages ||
      page === this.currentPage ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.navigateToPage({
      page,
    });
  }

  // ========================================================
  // SEARCH
  // ========================================================

  onSearch(): void {
    if (
      !this.isBrowser ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.navigateToPage({
      page: 1,
      search: this.search,
    });
  }

  clearSearch(): void {
    if (
      !this.isBrowser ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.search = '';

    this.navigateToPage({
      page: 1,
      search: '',
    });
  }

  // ========================================================
  // FILTER ROLE
  // ========================================================

  selectRoleFilter(
    role: 'all' | User['role'],
  ): void {
    if (
      !this.isBrowser ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.navigateToPage({
      page: 1,
      role,
    });
  }

  getRoleCount(
    role: 'all' | User['role'],
  ): number {
    if (role === 'all') {
      return this.counts.byRole
        ? this.counts.all
        : 0;
    }

    return this.counts.byRole[role] ?? 0;
  }

  // ========================================================
  // FILTER STATUS
  // ========================================================

  selectStatusFilter(
    status: UserStatus | '',
  ): void {
    if (
      !this.isBrowser ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.navigateToPage({
      page: 1,
      status,
    });
  }

  getStatusCount(
    status: 'all' | UserStatus,
  ): number {
    if (status === 'all') {
      return this.counts.all;
    }

    return this.counts.byStatus[status] ?? 0;
  }

  // ========================================================
  // VIEW DETAIL
  // ========================================================

  openView(user: User): void {
    if (
      !this.isBrowser ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.viewItem = user;

    this.store.dispatch(
      UserActions.loadUserById({
        id: user.user_id,
      }),
    );
  }

  closeView(): void {
    this.viewItem = null;
  }

  // ========================================================
  // EDIT USER
  // ========================================================

  openEdit(user: User): void {
    if (
      !this.isBrowser ||
      this.submitting ||
      this.deleting ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.editItem = {
      ...user,
    };

    this.editRole = user.role;

    this.editStatus = user.status;
  }

  closeEdit(): void {
    if (
      this.submitting ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.editItem = null;
  }

  confirmEdit(): void {
    if (
      !this.isBrowser ||
      !this.editItem ||
      this.submitting ||
      this.deleting ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    const dto: UpdateUserDto = {
      role: this.editRole,
      status: this.editStatus,
    };

    this.store.dispatch(
      UserActions.updateUser({
        id: this.editItem.user_id,
        dto,
      }),
    );
  }

  // ========================================================
  // DELETE USER
  // ========================================================

  openDelete(user: User): void {
    if (
      !this.isBrowser ||
      this.deleting ||
      this.submitting ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.deleteItem = user;

    this.deletingLastItemOnPage =
      this.items.length === 1 &&
      this.currentPage > 1;
  }

  closeDelete(): void {
    if (
      this.deleting ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.deleteItem = null;

    this.deletingLastItemOnPage = false;
  }

  confirmDelete(): void {
    if (
      !this.isBrowser ||
      !this.deleteItem ||
      this.deleting ||
      this.submitting ||
      this.refreshingAfterMutation()
    ) {
      return;
    }

    this.deletingLastItemOnPage =
      this.items.length === 1 &&
      this.currentPage > 1;

    this.store.dispatch(
      UserActions.deleteUser({
        id: this.deleteItem.user_id,
      }),
    );
  }

  // ========================================================
  // COMMENTS
  // ========================================================

  getUserComments(
    user: User | UserDetail,
  ): UserDetail['comments'] {
    return this.getDetail(user)?.comments ?? [];
  }

  getCommentTotal(
    user: User | UserDetail,
  ): number {
    return this.getDetail(user)?.comment_total ?? 0;
  }

  getCommentApproved(
    user: User | UserDetail,
  ): number {
    return this.getUserComments(user)
      .filter(
        (item) => item.status === 'approved',
      )
      .length;
  }

  getCommentPending(
    user: User | UserDetail,
  ): number {
    return this.getUserComments(user)
      .filter(
        (item) => item.status === 'pending',
      )
      .length;
  }

  getCommentSpam(
    user: User | UserDetail,
  ): number {
    return this.getUserComments(user)
      .filter(
        (item) => item.status === 'spam',
      )
      .length;
  }

  // ========================================================
  // AUTHOR NEWS
  // ========================================================

  isWriter(user: User): boolean {
    return (
      user.role === 'admin' ||
      user.role === 'editor' ||
      user.role === 'author'
    );
  }

  normalizeName(value: string): string {
    return value
      .toLowerCase()
      .replace(/\s/g, '');
  }

  getAuthorNews(
    user: User | UserDetail,
  ): UserDetail['authored_news'] {
    return this.getDetail(user)?.authored_news ?? [];
  }

  getNewsByStatus(
    user: User | UserDetail,
    status: string,
  ): number {
    return this.getAuthorNews(user)
      .filter(
        (news) => news.status === status,
      )
      .length;
  }

  getPublishedCount(
    user: User | UserDetail,
  ): number {
    return this.getNewsByStatus(
      user,
      'published',
    );
  }

  getDraftCount(
    user: User | UserDetail,
  ): number {
    return this.getNewsByStatus(
      user,
      'draft',
    );
  }

  getReturnedCount(
    user: User | UserDetail,
  ): number {
    return this.getNewsByStatus(
      user,
      'returned',
    );
  }

  getApplyCount(
    user: User | UserDetail,
  ): number {
    return this.getNewsByStatus(
      user,
      'submitted',
    );
  }

  getRemovedCount(
    user: User | UserDetail,
  ): number {
    return this.getNewsByStatus(
      user,
      'removed',
    );
  }

  getTotalViews(
    _user: User | UserDetail,
  ): number {
    return 0;
  }

  getLikeCount(
    _user: User | UserDetail,
  ): number {
    return 0;
  }

  // ========================================================
  // DETAIL HELPER
  // ========================================================

  private getDetail(
    user: User | UserDetail,
  ): UserDetail | null {
    if (
      'comments' in user &&
      'authored_news' in user
    ) {
      return user;
    }

    const detail = this.selectedUser;

    if (detail?.user_id === user.user_id) {
      return detail;
    }

    return null;
  }

  // ========================================================
  // FORMATTERS
  // ========================================================

  formatNumber(value: number): string {
    return value.toLocaleString('vi-VN');
  }

  getRoleClass(role: string): string {
    return (
      this.roleStyles[role] ??
      this.roleStyles['user']
    );
  }

  getStatusClass(status: string): string {
    return this.statusStyles[status] ?? '';
  }

  getRoleColor(role: string): string {
    return this.roleColors[role] ?? '#6b6565';
  }

  formatStatus(status: string): string {
    const labels: Record<string, string> = {
      pending_verification: 'Chờ xác minh',
      active: 'Hoạt động',
      banned: 'Không hoạt động',
    };

    return labels[status] ?? status;
  }

  getStatusColor(status: string): string {
    return this.statusColors[status] ?? '#6b6560';
  }

  // ========================================================
  // FORBIDDEN ERROR
  // ========================================================

  closeForbiddenError(): void {
    if (!this.isBrowser) {
      return;
    }

    this.store.dispatch(
      UserActions.clearUserMessages(),
    );
  }

  // ========================================================
  // HANDLE MUTATION FAILURE
  // ========================================================

  /**
   * API cập nhật hoặc xóa thất bại:
   * - Đóng modal ngay.
   * - Không reload document.
   * - Không xóa error trong Store.
   * - pageError() lấy lỗi từ Store để HTML hiển thị.
   */
  private handleMutationFailure(
    action: {
      type: string;
    },
  ): void {
    if (!this.isBrowser) {
      return;
    }

    this.refreshingAfterMutation.set(false);

    if (
      action.type ===
      UserActions.updateUserFailure.type
    ) {
      this.editItem = null;
    }

    if (
      action.type ===
      UserActions.deleteUserFailure.type
    ) {
      this.deleteItem = null;

      this.deletingLastItemOnPage = false;
    }
  }

  // ========================================================
  // CONSTRUCTOR
  // ========================================================

  constructor() {

    if (this.isBrowser) {
      afterNextRender(() => {
        this.restoreSuccessMessageAfterRender();
      });

      this.destroyRef.onDestroy(() => {
        this.clearSuccessMessageTimeout();
      });
    }

    // ======================================================
    // UPDATE SUCCESS
    // ======================================================

    this.actions$
      .pipe(
        ofType(UserActions.updateUserSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        if (!this.isBrowser) {
          return;
        }

        this.startMutationRefresh(
          'Cập nhật người dùng thành công.',
        );
      });

    // ======================================================
    // DELETE SUCCESS
    // ======================================================

    this.actions$
      .pipe(
        ofType(UserActions.deleteUserSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        if (!this.isBrowser) {
          return;
        }

        this.startMutationRefresh(
          'Xóa người dùng thành công.',
        );
      });

    // ======================================================
    // UPDATE / DELETE FAILURE
    // ======================================================

    this.actions$
      .pipe(
        ofType(
          UserActions.updateUserFailure,
          UserActions.deleteUserFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((action) => {
        this.handleMutationFailure(action);
      });
  }

  // ========================================================
  // LIFECYCLE
  // ========================================================

  ngOnInit(): void {
    this.initializeQueryFromUrl();

    if (this.isBrowser) {
      this.initializeActionTracking();

      this.initializeBrowser();

      return;
    }

    this.initializeServer();
  }
}
