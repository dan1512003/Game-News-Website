
import {
  CommonModule,
} from '@angular/common';

import {
  Component,
  effect,
  inject,
} from '@angular/core';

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
  AppState,
} from '../../../../app.state';

import * as AuthActions
  from '../../../../store/auth/auth.actions';

import * as AuthSelectors
  from '../../../../store/auth/auth.selectors';

import {
  ApiErrorResponse,
  LoginRequest,
} from '../../../../shared/models/auth/auth.model';

import {
  ApiPageError,
  getApiErrorStatus,
  getApiErrorStatusName,
  getApiErrorMessage,
  isApiNetworkError,
  toApiPageError,
} from '../../../../shared/utils/api-error.util';


type LoginField =
  | 'email'
  | 'password'
  | 'remember'
  | 'login';


interface LoginErrors {
  email?: string;
  password?: string;
  remember?: string;
  login?: string;
}


@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
  ],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {

  private readonly store = inject<Store<AppState>>(Store);


  // =====================================================
  // NGRX SELECT SIGNALS
  // =====================================================

  readonly loadingSignal = this.store.selectSignal(
    AuthSelectors.selectLoading,
  );

 readonly loginErrorSignal = this.store.selectSignal(
  AuthSelectors.selectLoginError,
);

  readonly loginSuccessSignal = this.store.selectSignal(
    AuthSelectors.selectLoginSuccess,
  );


  // =====================================================
  // FORM
  // =====================================================

  email = '';

  password = '';

  remember = false;

  showPw = false;


  // =====================================================
  // API ERROR STATE
  // =====================================================

  errors: LoginErrors = {};

  pageError: ApiPageError | null = null;


  // =====================================================
  // CONSTRUCTOR
  // =====================================================

  constructor() {

    // Lắng nghe lỗi từ AuthState.

 effect(() => {

  const error = this.loginErrorSignal();

  if (error) {
    this.handleApiError(error);
  }

});


    // Xóa lỗi khi đăng nhập thành công.

    effect(() => {

      const success = this.loginSuccessSignal();

      if (success) {
        this.clearLocalErrors();
      }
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

    this.pageError = null;

    this.errors = {};
  }


  clearApiErrors(): void {

    this.clearLocalErrors();

    this.store.dispatch(
      AuthActions.clearAuthError(),
    );
  }


  clearFieldError(
    field: LoginField,
  ): void {

    if (!this.errors[field]) {
      return;
    }

    const updated = {
      ...this.errors,
    };

    delete updated[field];

    this.errors = updated;
  }


  // =====================================================
  // HANDLE API ERROR
  // =====================================================

  private handleApiError(
    error: ApiErrorResponse,
  ): void {

    console.group(
      '%c[LOGIN - BACKEND ERROR]',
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
    // HTTP 400
    // ===================================================

    if (status === 400) {

      const backendErrors = error.errors ?? [];

      const mappedErrors: Record<string, string[]> = {};

      const unsupportedFields: string[] = [];


      const supportedFields = new Set([
        'email',
        'password',
        'remember',
        'login',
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


        // Field hợp lệ nhưng không có message.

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
      // MAP FIELD ERRORS
      // =================================================

      this.errors = {

        email: mappedErrors['email']?.[0],

        password: mappedErrors['password']?.[0],

        remember: mappedErrors['remember']?.[0],

        // Lỗi đăng nhập do login service trả về.
        login: mappedErrors['login']?.[0],

      };


      // =================================================
      // CHECK FIELD ERRORS
      // =================================================

      const hasSupportedFieldError =
        Object.values(this.errors).some(
          (message) => !!message,
        );


      // =================================================
      // PAGE ERROR
      // =================================================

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

      this.pageError = this.createPageError(error);

      return;
    }


    // ===================================================
    // OTHER HTTP ERRORS
    // ===================================================

    this.pageError = this.createPageError(error);
  }


  // =====================================================
  // UPDATE EMAIL
  // =====================================================

  updateEmail(value: string): void {

    this.email = value;

    this.clearFieldError('email');

    this.clearFieldError('login');

    this.pageError = null;
  }


  // =====================================================
  // UPDATE PASSWORD
  // =====================================================

  updatePassword(value: string): void {

    this.password = value;

    this.clearFieldError('password');

    this.clearFieldError('login');

    this.pageError = null;
  }


  // =====================================================
  // UPDATE REMEMBER
  // =====================================================

  updateRemember(value: boolean): void {

    this.remember = value;

    this.clearFieldError('remember');

    this.pageError = null;
  }


  // =====================================================
  // TOGGLE PASSWORD
  // =====================================================

  togglePassword(): void {

    this.showPw = !this.showPw;
  }


  // =====================================================
  // SUBMIT LOGIN
  // =====================================================

  handleSubmit(): void {

    this.clearApiErrors();


    // Không validation frontend.
    // Backend LoginDto và login service xử lý lỗi.

    const data: LoginRequest = {

      email: this.email.trim(),

      password: this.password,

      remember: this.remember,
    };


    this.store.dispatch(
      AuthActions.login({
        data,
      }),
    );
  }

}
