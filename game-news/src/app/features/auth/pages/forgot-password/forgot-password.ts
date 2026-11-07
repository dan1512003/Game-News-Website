
import {
  Component,
  DestroyRef,
  inject,
} from '@angular/core';

import {
  CommonModule,
} from '@angular/common';

import {
  FormsModule,
} from '@angular/forms';

import {
  RouterLink,
} from '@angular/router';

import {
  Store,
} from '@ngrx/store';

import {
  Actions,
  ofType,
} from '@ngrx/effects';

import {
  takeUntilDestroyed,
} from '@angular/core/rxjs-interop';

import * as AuthActions
  from '../../../../store/auth/auth.actions';

import {
  selectLoading,
} from '../../../../store/auth/auth.selectors';

import {
  ApiErrorResponse,
} from '../../../../shared/models/auth/auth.model';

import {
  ApiPageError,
  getApiErrorStatus,
  getApiErrorStatusName,
  getApiErrorMessage,
  isApiNetworkError,
  toApiPageError,
} from '../../../../shared/utils/api-error.util';


// =====================================================
// TYPES
// =====================================================

type Step =
  | 'email'
  | 'code'
  | 'password'
  | 'success';


type ForgotField =
  | 'email'
  | 'otp'
  | 'password'
  | 'confirm';


type PasswordErrors = Partial<
  Record<
    'password' | 'confirm',
    string
  >
>;


// =====================================================
// COMPONENT
// =====================================================

@Component({
  selector: 'app-forgot-password',
  standalone: true,

  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
  ],

  templateUrl: './forgot-password.html',
  styleUrl: './forgot-password.css',
})
export class ForgotPassword {

  // =====================================================
  // DEPENDENCIES
  // =====================================================

  private readonly store = inject(Store);

  private readonly actions$ = inject(Actions);

  private readonly destroyRef =
    inject(DestroyRef);


  // =====================================================
  // NGRX SIGNALS
  // =====================================================

  readonly loading =
    this.store.selectSignal(selectLoading);


  // =====================================================
  // STATE
  // =====================================================

  step: Step = 'email';

  email = '';

  sessionId = '';

  code = '';

  password = '';

  confirm = '';

  showPassword = false;

  showConfirm = false;


  // =====================================================
  // API ERROR STATE
  // =====================================================

  error = '';

  pageError: ApiPageError | null = null;


  // =====================================================
  // FIELD ERRORS
  // =====================================================

  emailError = '';

  codeError = '';

  passwordErrors: PasswordErrors = {};


  // =====================================================
  // CONSTRUCTOR
  // =====================================================

  constructor() {

    this.listenAuthActions();
  }


  // =====================================================
  // AUTH ACTION LISTENERS
  // =====================================================

  private listenAuthActions(): void {

    // ===================================================
    // REQUEST PASSWORD RESET SUCCESS
    // ===================================================

    this.actions$
      .pipe(
        ofType(
          AuthActions.requestPasswordResetSuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ response }) => {

        this.clearLocalErrors();

        this.code = '';

        this.password = '';

        this.confirm = '';

        this.showPassword = false;

        this.showConfirm = false;

        // Lưu session ID từ backend.

        this.sessionId =
          response.data.sessionId;

        // Chuyển sang bước nhập OTP.

        this.step = 'code';
      });


    // ===================================================
    // REQUEST PASSWORD RESET FAILURE
    // ===================================================

    this.actions$
      .pipe(
        ofType(
          AuthActions.requestPasswordResetFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {

        this.handleApiError(error);
      });


    // ===================================================
    // VERIFY OTP SUCCESS
    // ===================================================

    this.actions$
      .pipe(
        ofType(
          AuthActions.verifyPasswordResetOtpSuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {

        this.clearLocalErrors();

        this.code = '';

        this.password = '';

        this.confirm = '';

        this.showPassword = false;

        this.showConfirm = false;

        this.step = 'password';
      });


    // ===================================================
    // VERIFY OTP FAILURE
    // ===================================================

    this.actions$
      .pipe(
        ofType(
          AuthActions.verifyPasswordResetOtpFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {

        this.handleApiError(error);
      });


    // ===================================================
    // RESET PASSWORD SUCCESS
    // ===================================================

    this.actions$
      .pipe(
        ofType(
          AuthActions.resetPasswordSuccess,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {

        this.clearLocalErrors();

        this.password = '';

        this.confirm = '';

        this.showPassword = false;

        this.showConfirm = false;

        this.sessionId = '';

        this.code = '';

        this.step = 'success';
      });


    // ===================================================
    // RESET PASSWORD FAILURE
    // ===================================================

    this.actions$
      .pipe(
        ofType(
          AuthActions.resetPasswordFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {

        this.handleApiError(error);
      });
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
  // CLEAR ERRORS
  // =====================================================

  private clearLocalErrors(): void {

    this.error = '';

    this.pageError = null;

    this.emailError = '';

    this.codeError = '';

    this.passwordErrors = {};
  }


  // =====================================================
  // CLEAR FIELD ERROR
  // =====================================================

  private clearFieldError(
    field: ForgotField,
  ): void {

    switch (field) {

      case 'email':

        this.emailError = '';

        break;


      case 'otp':

        this.codeError = '';

        break;


      case 'password':

        this.passwordErrors = {
          ...this.passwordErrors,
          password: undefined,
        };

        break;


      case 'confirm':

        this.passwordErrors = {
          ...this.passwordErrors,
          confirm: undefined,
        };

        break;
    }
  }


  // =====================================================
  // CLEAR API ERRORS
  // =====================================================

  clearApiErrors(): void {

    this.clearLocalErrors();

    this.store.dispatch(
      AuthActions.clearAuthError(),
    );
  }


  // =====================================================
  // HANDLE API ERROR
  // =====================================================

  private handleApiError(
    error: ApiErrorResponse,
  ): void {

    console.group(
      '%c[FORGOT PASSWORD - BACKEND ERROR]',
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


    this.clearLocalErrors();

    const status = getApiErrorStatus(error);


    // ===================================================
    // HTTP 400 - BACKEND FIELD ERRORS
    // ===================================================

    if (status === 400) {

      const backendErrors = error.errors ?? [];

      const mappedErrors: Record<string, string[]> = {};

      const unsupportedFields: string[] = [];


      const supportedFields = new Set([
        'email',
        'otp',
        'newPassword',
        'confirmPassword',
      ]);


      for (const item of backendErrors) {

        const field = String(
          item.field ?? '',
        ).trim();

        const messages = Array.isArray(item.messages)
          ? item.messages
              .map((message) => String(message).trim())
              .filter(Boolean)
          : [];


        // Field không được hỗ trợ.

        if (
          !field ||
          !supportedFields.has(field)
        ) {

          unsupportedFields.push(
            field || '(field không xác định)',
          );

          continue;
        }


        // Field không có message.

        if (messages.length === 0) {

          unsupportedFields.push(field);

          continue;
        }


        mappedErrors[field] = [
          ...(mappedErrors[field] ?? []),
          ...messages,
        ];
      }


      // =================================================
      // MAP BACKEND ERRORS TO FORM FIELDS
      // =================================================

      this.emailError =
        mappedErrors['email']?.[0] ?? '';

      this.codeError =
        mappedErrors['otp']?.[0] ?? '';

      this.passwordErrors = {
        password:
          mappedErrors['newPassword']?.[0],

        confirm:
          mappedErrors['confirmPassword']?.[0],
      };


      // =================================================
      // CHECK SUPPORTED FIELD ERRORS
      // =================================================

      const hasSupportedFieldError =
        Object.values(mappedErrors).some(
          (messages) => messages.length > 0,
        );


      // =================================================
      // PAGE ERROR
      // =================================================

      if (
        unsupportedFields.length > 0 ||
        !hasSupportedFieldError
      ) {

        this.pageError =
          this.createPageError(error);
      }

      return;
    }


    // ===================================================
    // NETWORK ERROR
    // ===================================================

    if (isApiNetworkError(error)) {

      this.pageError =
        this.createPageError(error);

      return;
    }


    // ===================================================
    // OTHER HTTP ERRORS
    // ===================================================

    this.pageError =
      this.createPageError(error);
  }


  // =====================================================
  // STEP 1 - REQUEST PASSWORD RESET
  // =====================================================

  handleEmailSubmit(event: Event): void {

    event.preventDefault();

    if (this.loading()) {
      return;
    }

    this.clearApiErrors();

    const value =
      this.email.trim().toLowerCase();

    this.email = value;

    this.sessionId = '';

    this.store.dispatch(
      AuthActions.requestPasswordReset({
        data: {
          email: value,
        },
      }),
    );
  }


  // =====================================================
  // EMAIL CHANGE
  // =====================================================

  onEmailChange(): void {

    this.clearFieldError('email');

    this.error = '';

    this.pageError = null;

    this.sessionId = '';
  }


  // =====================================================
  // STEP 2 - VERIFY OTP
  // =====================================================

  handleCodeSubmit(event: Event): void {

    event.preventDefault();

    if (this.loading()) {
      return;
    }

    this.clearApiErrors();

    this.store.dispatch(
      AuthActions.verifyPasswordResetOtp({
        data: {
          email: this.email,

          otp: this.code.trim(),

          sessionId: this.sessionId,
        },
      }),
    );
  }


  // =====================================================
  // OTP CHANGE
  // =====================================================

  onCodeChange(): void {

    this.clearFieldError('otp');

    this.error = '';

    this.pageError = null;
  }


  // =====================================================
  // CHANGE EMAIL
  // =====================================================

  changeEmail(): void {

    if (this.loading()) {
      return;
    }

    this.clearApiErrors();

    this.email = '';

    this.sessionId = '';

    this.code = '';

    this.password = '';

    this.confirm = '';

    this.showPassword = false;

    this.showConfirm = false;

    this.step = 'email';
  }


  // =====================================================
  // RESEND OTP
  // =====================================================

  resendCode(): void {

    if (this.loading()) {
      return;
    }

    this.clearApiErrors();

    this.code = '';

    this.store.dispatch(
      AuthActions.requestPasswordReset({
        data: {
          email: this.email,
        },
      }),
    );
  }


  // =====================================================
  // STEP 3 - RESET PASSWORD
  // =====================================================

  handlePasswordSubmit(event: Event): void {

    event.preventDefault();

    if (this.loading()) {
      return;
    }

    this.clearApiErrors();

    this.store.dispatch(
      AuthActions.resetPassword({
        data: {
          email: this.email,

          sessionId: this.sessionId,

          newPassword: this.password,

          confirmPassword: this.confirm,
        },
      }),
    );
  }


  // =====================================================
  // PASSWORD CHANGE
  // =====================================================

  onPasswordChange(): void {

    this.clearFieldError('password');

    this.pageError = null;

    this.error = '';
  }


  // =====================================================
  // CONFIRM PASSWORD CHANGE
  // =====================================================

  onConfirmChange(): void {

    this.clearFieldError('confirm');

    this.pageError = null;

    this.error = '';
  }


  // =====================================================
  // TOGGLE PASSWORD
  // =====================================================

  togglePassword(): void {

    this.showPassword =
      !this.showPassword;
  }


  // =====================================================
  // TOGGLE CONFIRM PASSWORD
  // =====================================================

  toggleConfirm(): void {

    this.showConfirm =
      !this.showConfirm;
  }

}
