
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
  RegisterRequest,
} from '../../../../shared/models/auth/auth.model';

import {
  ApiPageError,
  getApiErrorStatus,
  getApiErrorStatusName,
  getApiErrorMessage,
  isApiNetworkError,
  toApiPageError,
} from '../../../../shared/utils/api-error.util';


type RegisterField =
  | 'username'
  | 'email'
  | 'password'
  | 'confirm'
  | 'terms';


interface RegisterErrors {
  username?: string;
  email?: string;
  password?: string;
  confirm?: string;
  terms?: string;
}


@Component({
  selector: 'app-register',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
  ],
  templateUrl: './register.html',
  styleUrl: './register.css',
})
export class Register {

  private readonly store = inject<Store<AppState>>(Store);


  // =====================================================
  // NGRX SELECT SIGNALS
  // =====================================================

  readonly loadingSignal = this.store.selectSignal(
    AuthSelectors.selectLoading,
  );

  readonly registerErrorSignal = this.store.selectSignal(
  AuthSelectors.selectRegisterError,
);
  readonly registerSuccessSignal = this.store.selectSignal(
    AuthSelectors.selectRegisterSuccess,
  );


  // =====================================================
  // FORM
  // =====================================================

  form = {
    username: '',
    email: '',
    password: '',
    confirm: '',
  };

  showPw = false;

  agreed = false;


  // =====================================================
  // API ERROR STATE
  // =====================================================

  errors: RegisterErrors = {};

  pageError: ApiPageError | null = null;


  // =====================================================
  // CONSTRUCTOR
  // =====================================================

  constructor() {

  

 effect(() => {

  const error = this.registerErrorSignal();

  if (error) {
    this.handleApiError(error);
  }

});

   

    effect(() => {

      const success = this.registerSuccessSignal();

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
      AuthActions.clearRegister(),
    );
  }


  clearFieldError(
    field: RegisterField,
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
      '%c[REGISTER - BACKEND ERROR]',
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
    // HTTP 400 / 409
    // ===================================================

    if (
      status === 400 ||
      status === 409
    ) {

      const backendErrors = error.errors ?? [];

      const mappedErrors: Record<string, string[]> = {};

      const unsupportedFields: string[] = [];


      const supportedFields = new Set([
        'username',
        'email',
        'password',
        'confirm',
        'terms',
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

        username: mappedErrors['username']?.[0],

        email: mappedErrors['email']?.[0],

        password: mappedErrors['password']?.[0],

        confirm: mappedErrors['confirm']?.[0],

        terms: mappedErrors['terms']?.[0],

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
  // UPDATE FIELD
  // =====================================================

  setField(
    field: RegisterField,
    value: string,
  ): void {

    if (field === 'terms') {
      return;
    }


    this.form = {
      ...this.form,
      [field]: value,
    };


    this.clearFieldError(field);

    this.pageError = null;


    // Xóa lỗi cũ trong NgRx khi người dùng chỉnh sửa.

 if (this.registerErrorSignal()) {
  this.store.dispatch(
    AuthActions.clearRegister(),
  );
}
  }


  // =====================================================
  // UPDATE TERMS
  // =====================================================

  updateTerms(value: boolean): void {

    this.agreed = value;

    this.clearFieldError('terms');

    this.pageError = null;


   if (this.registerErrorSignal()) {
  this.store.dispatch(
    AuthActions.clearRegister(),
  );
}
  }


  // =====================================================
  // TOGGLE PASSWORD
  // =====================================================

  togglePassword(): void {

    this.showPw = !this.showPw;
  }


  // =====================================================
  // SUBMIT REGISTER
  // =====================================================

  handleSubmit(): void {

    this.clearApiErrors();


    // Không validation frontend.
    // Backend RegisterDto và register service xử lý lỗi.

    const data: RegisterRequest = {

      username: this.form.username.trim(),

      email: this.form.email.trim(),

      password: this.form.password,

      confirm: this.form.confirm,

      terms: this.agreed,
    };


    this.store.dispatch(
      AuthActions.register({
        data,
      }),
    );
  }


  // =====================================================
  // PASSWORD STRENGTH
  // =====================================================

  getPasswordStrength(): number {

    const password = this.form.password;

    if (!password) {
      return 0;
    }


    let strength = 0;


    if (password.length >= 8) {
      strength++;
    }

    if (/[a-z]/.test(password)) {
      strength++;
    }

    if (/[A-Z]/.test(password)) {
      strength++;
    }

    if (/[0-9]/.test(password)) {
      strength++;
    }

    if (/[^a-zA-Z0-9]/.test(password)) {
      strength++;
    }


    return strength;
  }


  getPasswordStrengthLabel(): string {

    const strength = this.getPasswordStrength();

    if (strength === 0) {
      return '';
    }

    if (strength <= 2) {
      return 'Yếu';
    }

    if (strength === 3) {
      return 'Trung bình';
    }

    if (strength === 4) {
      return 'Tốt';
    }

    return 'Mạnh';
  }


  getPasswordStrengthColor(index: number): boolean {

    return index < this.getPasswordStrength();
  }

}
