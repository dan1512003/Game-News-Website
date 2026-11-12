
import {
  Component,
  DestroyRef,
  OnInit,
  PLATFORM_ID,
  TransferState,
  makeStateKey,
  effect,
  inject,
  signal,
} from '@angular/core';

import {
  CommonModule,
  isPlatformBrowser,
  isPlatformServer,
} from '@angular/common';

import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import * as AuthActions from '../../../store/auth/auth.actions';

import {
  selectAuthUser,
  selectLoading,
} from '../../../store/auth/auth.selectors';

import {
  ApiErrorResponse,
  UserLogin,
} from '../../../shared/models/auth/auth.model';

import {
  ApiPageError,
  getApiErrorStatus,
  getApiErrorStatusName,
  getApiErrorMessage,
  isApiNetworkError,
  toApiPageError,
} from '../../../shared/utils/api-error.util';


// =====================================================
// PASSWORD FIELD
// =====================================================

type PasswordField =
  | 'current'
  | 'next'
  | 'confirm';


// =====================================================
// PROFILE TRANSFER STATE
// =====================================================

interface ProfileTransfer {
  user: UserLogin | null;
  error: ApiErrorResponse | null;
  loaded: boolean;
}

const PROFILE_TRANSFER_KEY =
  makeStateKey<ProfileTransfer>(
    'PROFILE_USER_TRANSFER',
  );


// =====================================================
// COMPONENT
// =====================================================

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
  ],
  templateUrl: './profile.html',
  styleUrl: './profile.css',
})
export class Profile implements OnInit {

  private readonly store = inject(Store);

  private readonly actions$ = inject(Actions);

  private readonly destroyRef = inject(DestroyRef);


  // =====================================================
  // PLATFORM
  // =====================================================

  private readonly platformId = inject(PLATFORM_ID);

  private readonly transferState = inject(TransferState);

  private readonly isBrowser = isPlatformBrowser(
    this.platformId,
  );

  private readonly isServer = isPlatformServer(
    this.platformId,
  );


  // =====================================================
  // NGRX SELECT SIGNALS
  // =====================================================

  readonly user = this.store.selectSignal(
    selectAuthUser,
  );

  readonly loading = this.store.selectSignal(
    selectLoading,
  );


  // =====================================================
  // PAGE LOADING
  // =====================================================

  readonly pageLoading = signal(true);


  // =====================================================
  // API ERROR STATE
  // =====================================================

  pageError: ApiPageError | null = null;

  fieldErrors: Record<string, string[]> = {};


  getFieldError(field: string): string {
    return this.fieldErrors[field]?.[0] ?? '';
  }


  clearFieldError(field: string): void {

    if (!this.fieldErrors[field]) {
      return;
    }

    const updated = { ...this.fieldErrors };

    delete updated[field];

    this.fieldErrors = updated;
  }


  clearApiErrors(): void {

    this.pageError = null;

    this.fieldErrors = {};

    this.nameError = '';

    this.store.dispatch(
      AuthActions.clearAuthError(),
    );
  }


  // =====================================================
  // CREATE PAGE ERROR
  // =====================================================

  private createPageError(
    error: ApiErrorResponse,
    message?: string,
  ): ApiPageError {

    const pageError = toApiPageError(error);

    const status = getApiErrorStatus(error);

    return {
      ...pageError,

      status: status ?? pageError.status,

      name: getApiErrorStatusName(
        error,
        status ?? undefined,
      ),

      message:
        message ||
        getApiErrorMessage(error) ||
        pageError.message,
    };
  }


  // =====================================================
  // HANDLE API ERROR
  // =====================================================

  private handleApiError(
    error: ApiErrorResponse,
  ): void {

    console.group(
      '%c[PROFILE USER - BACKEND ERROR]',
      'color: #ff5c00; font-weight: bold;',
    );

    console.log('Raw error:', error);

    console.log(
      'Status code:',
      getApiErrorStatus(error),
    );

    console.log(
      'Status name:',
      getApiErrorStatusName(error),
    );

    console.log(
      'Message:',
      getApiErrorMessage(error),
    );

    console.log(
      'Validation errors:',
      error.errors ?? [],
    );

    console.log('Path:', error.path);

    console.log('Timestamp:', error.timestamp);

    console.groupEnd();


    this.clearApiErrors();

    const status = getApiErrorStatus(error);


    // ===================================================
    // HTTP 400 / 409
    // ===================================================

    if (
      status === 400 ||
      status === 409
    ) {

      const errors = error.errors ?? [];

      const mappedErrors: Record<string, string[]> = {};

      const unsupportedFields: string[] = [];


      const supportedFields = new Set<string>([
        'username',
        'name',
        'currentPassword',
        'newPassword',
        'confirmPassword',
      ]);


      for (const item of errors) {

        const field = String(
          item.field ?? '',
        ).trim();


        const messages: string[] = Array.isArray(item.messages)
          ? item.messages.map(
              (message: string): string => String(message),
            )
          : [];


        if (
          !field ||
          !supportedFields.has(field)
        ) {

          unsupportedFields.push(
            field || '(field không xác định)',
          );

          continue;
        }


        if (messages.length > 0) {

          mappedErrors[field] = [
            ...(mappedErrors[field] ?? []),
            ...messages,
          ];
        }
      }


      // =================================================
      // USERNAME
      // =================================================

      this.nameError =
        mappedErrors['username']?.[0] ??
        mappedErrors['name']?.[0] ??
        '';


      // =================================================
      // PASSWORD
      // =================================================

      this.fieldErrors = {

        currentPassword:
          mappedErrors['currentPassword'] ?? [],

        newPassword:
          mappedErrors['newPassword'] ?? [],

        confirmPassword:
          mappedErrors['confirmPassword'] ?? [],
      };


      const hasSupportedFieldError =
        !!this.nameError ||
        this.fieldErrors['currentPassword'].length > 0 ||
        this.fieldErrors['newPassword'].length > 0 ||
        this.fieldErrors['confirmPassword'].length > 0;


      if (
        unsupportedFields.length > 0 ||
        !hasSupportedFieldError
      ) {

        this.pageError = this.createPageError(error);
      }

      return;
    }


    // ===================================================
    // NETWORK ERROR
    // ===================================================

    if (isApiNetworkError(error)) {

      this.pageError = toApiPageError(error);

      return;
    }


    // ===================================================
    // OTHER HTTP ERRORS
    // ===================================================

    this.pageError = this.createPageError(error);
  }


  // =====================================================
  // PROFILE FORM
  // =====================================================

  name = '';

  email = '';

  private formInitialized = false;

  nameError = '';

  profileMessage = '';


  pendingProfile = {
    userId: '',
    username: '',
    email: '',
  };


  // =====================================================
  // PASSWORD MODAL
  // =====================================================

  passwordModalOpen = false;

  passwords: Record<PasswordField, string> = {
    current: '',
    next: '',
    confirm: '',
  };

  showPasswords: Record<PasswordField, boolean> = {
    current: false,
    next: false,
    confirm: false,
  };

  passwordMessage = '';


  // =====================================================
  // SSR: SAVE TRANSFER STATE
  // =====================================================

  private saveProfileTransfer(
    user: UserLogin | null,
    error: ApiErrorResponse | null,
  ): void {

    if (!this.isServer) {
      return;
    }


    this.transferState.set(
      PROFILE_TRANSFER_KEY,
      {
        user,
        error,
        loaded: true,
      },
    );
  }


  // =====================================================
  // BROWSER: RESTORE TRANSFER STATE
  // =====================================================

  private restoreProfileTransfer(): boolean {

    if (
      !this.isBrowser ||
      !this.transferState.hasKey(PROFILE_TRANSFER_KEY)
    ) {
      return false;
    }


    const transfer = this.transferState.get(
      PROFILE_TRANSFER_KEY,
      null as unknown as ProfileTransfer,
    );


    // Xóa dữ liệu sau khi khôi phục.

    this.transferState.remove(
      PROFILE_TRANSFER_KEY,
    );


    if (
      !transfer ||
      !transfer.loaded
    ) {
      return false;
    }


    // ===================================================
    // RESTORE SUCCESS
    // ===================================================

    if (transfer.user) {

      this.store.dispatch(
        AuthActions.getMeSuccess({
          user: transfer.user,
        }),
      );

      return true;
    }


    // ===================================================
    // RESTORE FAILURE
    // ===================================================

    if (transfer.error) {

      this.store.dispatch(
        AuthActions.getMeFailure({
          error: transfer.error,
        }),
      );

      return true;
    }

    return false;
  }


  // =====================================================
  // CONSTRUCTOR
  // =====================================================

  constructor() {

    effect(() => {

      const currentUser = this.user();

      if (!currentUser) {
        return;
      }


      if (!this.formInitialized) {

        this.name = currentUser.username;

        this.email = currentUser.email;

        this.formInitialized = true;
      }
    });
  }


  // =====================================================
  // ON INIT
  // =====================================================

  ngOnInit(): void {

    // Đăng ký listener trên cả SSR và Browser.

    this.listenAuthActions();


    // ===================================================
    // SERVER-SIDE RENDERING
    // ===================================================

    if (this.isServer) {

      const currentUser = this.user();


      // AuthState đã có user từ trước.

      if (currentUser) {

        this.name = currentUser.username;

        this.email = currentUser.email;

        this.formInitialized = true;

        this.pageLoading.set(false);


        // Lưu user để Browser khôi phục.

        this.saveProfileTransfer(
          currentUser,
          null,
        );

        return;
      }


      // Chưa có user: lấy dữ liệu trên SSR.

      this.pageLoading.set(true);

      this.store.dispatch(
        AuthActions.getMe(),
      );

      return;
    }


    // ===================================================
    // BROWSER HYDRATION
    // ===================================================

    const restored = this.restoreProfileTransfer();


    if (restored) {

      // Đã có kết quả SSR.
      // Không gọi getMe() lần thứ hai.

      return;
    }


    // ===================================================
    // FALLBACK: STORE ĐÃ CÓ USER
    // ===================================================

    const currentUser = this.user();

    if (currentUser) {

      this.name = currentUser.username;

      this.email = currentUser.email;

      this.formInitialized = true;

      this.pageLoading.set(false);

      return;
    }


    // ===================================================
    // FALLBACK: KHÔNG CÓ TRANSFER STATE
    // ===================================================

    this.pageError = null;

    this.fieldErrors = {};

    this.nameError = '';

    this.pageLoading.set(true);


    this.store.dispatch(
      AuthActions.getMe(),
    );
  }


  // =====================================================
  // AUTH ACTION LISTENERS
  // =====================================================

  private listenAuthActions(): void {

    // ===================================================
    // GET ME SUCCESS
    // ===================================================

    this.actions$
      .pipe(
        ofType(
          AuthActions.getMeSuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ user }) => {

        console.log(
          '[ProfileUser] Get current user success:',
          user,
        );


        // Cập nhật dữ liệu từ Backend.

        this.name = user.username;

        this.email = user.email;

        this.formInitialized = true;


        // Kết thúc loading.

        this.pageLoading.set(false);


        // Xóa lỗi tải dữ liệu.

        this.pageError = null;

        this.fieldErrors = {};

        this.nameError = '';


        // SSR: Lưu kết quả để Browser khôi phục.

        this.saveProfileTransfer(
          user,
          null,
        );
      });


    // ===================================================
    // GET ME FAILURE
    // ===================================================

    this.actions$
      .pipe(
        ofType(
          AuthActions.getMeFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {

        console.error(
          '[ProfileUser] Get current user failure:',
          error,
        );


        // Kết thúc loading.

        this.pageLoading.set(false);


        // Hiển thị lỗi Backend.

        this.handleApiError(error);


        // SSR: Lưu lỗi để Browser khôi phục.

        this.saveProfileTransfer(
          null,
          error,
        );
      });


    // ===================================================
    // UPDATE USERNAME SUCCESS
    // ===================================================

    this.actions$
      .pipe(
        ofType(
          AuthActions.updateUsernameSuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {

        const currentUser = this.user();


        this.name =
          this.pendingProfile.username ||
          currentUser?.username ||
          this.name;


        this.nameError = '';

        this.clearApiErrors();


        this.profileMessage =
          'Thông tin cá nhân đã được cập nhật.';


        this.pendingProfile = {
          userId: '',
          username: '',
          email: '',
        };
      });


    // ===================================================
    // UPDATE USERNAME FAILURE
    // ===================================================

    this.actions$
      .pipe(
        ofType(
          AuthActions.updateUsernameFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {

        console.error(
          '[ProfileUser] Update username failure:',
          error,
        );

        this.handleApiError(error);
      });


    // ===================================================
    // CHANGE PASSWORD SUCCESS
    // ===================================================

    this.actions$
      .pipe(
        ofType(
          AuthActions.changePasswordSuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {

        this.passwords = {
          current: '',
          next: '',
          confirm: '',
        };


        this.showPasswords = {
          current: false,
          next: false,
          confirm: false,
        };


        this.clearApiErrors();


        this.passwordMessage =
          'Mật khẩu đã được thay đổi thành công.';
      });


    // ===================================================
    // CHANGE PASSWORD FAILURE
    // ===================================================

    this.actions$
      .pipe(
        ofType(
          AuthActions.changePasswordFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {

        console.error(
          '[ProfileUser] Change password failure:',
          error,
        );

        this.handleApiError(error);
      });
  }


  // =====================================================
  // SAVE PROFILE
  // =====================================================

  saveProfile(): void {

    this.clearApiErrors();

    this.profileMessage = '';


    const currentUser = this.user();

    if (!currentUser) {
      return;
    }


    const username = this.name.trim();


    // ===================================================
    // CHECK CHANGES
    // ===================================================

    const usernameChanged =
      username !== currentUser.username;


    if (!usernameChanged) {

      this.profileMessage =
        'Thông tin không có thay đổi.';

      return;
    }


    // ===================================================
    // SAVE PENDING PROFILE
    // ===================================================

    this.pendingProfile = {
      userId: currentUser.userId,
      username,
      email: currentUser.email,
    };


    // ===================================================
    // UPDATE USERNAME
    // ===================================================

    this.store.dispatch(
      AuthActions.updateUsername({
        data: {
          userId: currentUser.userId,
          username,
        },
      }),
    );
  }


  // =====================================================
  // OPEN PASSWORD MODAL
  // =====================================================

  openPasswordModal(): void {

    this.passwordModalOpen = true;

    this.clearApiErrors();

    this.passwordMessage = '';
  }


  // =====================================================
  // CHANGE PASSWORD
  // =====================================================

  changePassword(): void {

    this.clearApiErrors();

    this.passwordMessage = '';


    const currentUser = this.user();

    if (!currentUser) {
      return;
    }


    const currentPassword =
      this.passwords.current;

    const newPassword =
      this.passwords.next;

    const confirmPassword =
      this.passwords.confirm;


    // ===================================================
    // DISPATCH CHANGE PASSWORD
    // ===================================================

    this.store.dispatch(
      AuthActions.changePassword({
        data: {
          userId: currentUser.userId,
          currentPassword,
          newPassword,
          confirmPassword,
        },
      }),
    );
  }


  // =====================================================
  // TOGGLE PASSWORD
  // =====================================================

  togglePassword(field: PasswordField): void {

    this.showPasswords[field] =
      !this.showPasswords[field];
  }


  // =====================================================
  // CLOSE PASSWORD MODAL
  // =====================================================

  closePasswordModal(): void {

    this.passwordModalOpen = false;


    this.passwords = {
      current: '',
      next: '',
      confirm: '',
    };


    this.showPasswords = {
      current: false,
      next: false,
      confirm: false,
    };


    this.passwordMessage = '';

    this.clearApiErrors();
  }


  // =====================================================
  // LOGOUT
  // =====================================================

  logout(): void {

    this.store.dispatch(
      AuthActions.logout(),
    );
  }

}
