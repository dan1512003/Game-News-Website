
import {
  Injectable,
  PLATFORM_ID,
  inject,
} from '@angular/core';

import {
  Router,
} from '@angular/router';

import {
  HttpErrorResponse,
} from '@angular/common/http';

import {
  Actions,
  createEffect,
  ofType,
} from '@ngrx/effects';

import {
  catchError,
  exhaustMap,
  map,
  of,
  tap,
} from 'rxjs';

import * as AuthActions from './auth.actions';

import {
  AuthService,
} from '../../core/services/auth/auth.service';

import {
  ApiErrorResponse,
} from '../../shared/models/auth/auth.model';
import { isPlatformBrowser } from '@angular/common';

// =====================================================
// CONVERT API ERROR
// =====================================================

function toApiError(
  error: HttpErrorResponse,
): ApiErrorResponse {

  const body = error.error;

  // Backend không kết nối được
  if (error.status === 0) {
    return {
      statusCode: 0,
      message: 'Không thể kết nối đến máy chủ.',
      timestamp: new Date().toISOString(),
      path: '',
    };
  }

  // Backend trả về ApiErrorResponse
  if (
    body &&
    typeof body === 'object' &&
    typeof body.statusCode === 'number'
  ) {
    return {
      statusCode: body.statusCode,

      message: Array.isArray(body.message)
        ? body.message.join(', ')
        : body.message ??
          error.message ??
          'Đã xảy ra lỗi.',

      errors: body.errors,

      timestamp:
        body.timestamp ?? new Date().toISOString(),

      path: body.path ?? '',
    };
  }

  // Các lỗi HTTP khác
  return {
    statusCode: error.status,

    message: Array.isArray(body?.message)
      ? body.message.join(', ')
      : typeof body?.message === 'string'
        ? body.message
        : error.message || 'Đã xảy ra lỗi.',

    timestamp: new Date().toISOString(),

    path: body?.path ?? '',
  };
}

// =====================================================
// AUTH EFFECTS
// =====================================================

@Injectable()
export class AuthEffects {
private readonly platformId = inject(PLATFORM_ID);
  private readonly actions$ =
    inject(Actions);

  private readonly authService =
    inject(AuthService);

  private readonly router =
    inject(Router);

  // =====================================================
  // REGISTER
  // =====================================================

  register$ = createEffect(() =>
    this.actions$.pipe(
      ofType(AuthActions.register),

      exhaustMap(({ data }) =>
        this.authService.register(data).pipe(

          map((response) =>
            AuthActions.registerSuccess({
              response,
            }),
          ),

          catchError(
            (error: HttpErrorResponse) =>
              of(
                AuthActions.registerFailure({
                  error: toApiError(error),
                }),
              ),
          ),

        ),
      ),
    ),
  );

  // =====================================================
  // REGISTER SUCCESS
  // =====================================================

  registerSuccess$ = createEffect(
    () =>
      this.actions$.pipe(
        ofType(AuthActions.registerSuccess),

        tap(() => {
          void this.router.navigate([
            '/verify-email',
          ]);
        }),
      ),
    {
      dispatch: false,
    },
  );

  // =====================================================
  // LOGIN
  // =====================================================

 login$ = createEffect(() =>
  this.actions$.pipe(
    ofType(AuthActions.login),

    tap(() => {
      console.log('[AUTH EFFECT] Login action received');
    }),

    exhaustMap(({ data }) => {
      console.log('[AUTH EFFECT] Sending login request');

      return this.authService.login(data).pipe(
        tap((response) => {
          console.log('[AUTH EFFECT] Login response:', response);
        }),

        map((response) =>
          AuthActions.loginSuccess({ response }),
        ),

        catchError((error: HttpErrorResponse) => {
          console.error('[AUTH EFFECT] Login error:', error);

          return of(
            AuthActions.loginFailure({
              error: toApiError(error),
            }),
          );
        }),
      );
    }),
  ),
);
  // =====================================================
  // LOGIN SUCCESS
  // =====================================================
loginSuccess$ = createEffect(
  () =>
    this.actions$.pipe(
      ofType(AuthActions.loginSuccess),

      tap(() => {
        if (isPlatformBrowser(this.platformId)) {
          window.location.href = '/';
        }
      }),
    ),
  {
    dispatch: false,
  },
);

  // =====================================================
  // GET CURRENT USER
  // =====================================================

  getMe$ = createEffect(() =>
    this.actions$.pipe(
      ofType(AuthActions.getMe),

      exhaustMap(() =>
        this.authService.getMe().pipe(
map((response) =>
  AuthActions.getMeSuccess({
    user: response.user,
  }),
),

          catchError(
            (error: HttpErrorResponse) =>
              of(
                AuthActions.getMeFailure({
                  error: toApiError(error),
                }),
              ),
          ),

        ),
      ),
    ),
  );

  // =====================================================
  // LOGOUT
  // =====================================================

  logout$ = createEffect(() =>
    this.actions$.pipe(
      ofType(AuthActions.logout),

      exhaustMap(() =>
        this.authService.logout().pipe(

          map((response) =>
            AuthActions.logoutSuccess({
              response,
            }),
          ),

          catchError(
            (error: HttpErrorResponse) =>
              of(
                AuthActions.logoutFailure({
                  error: toApiError(error),
                }),
              ),
          ),

        ),
      ),
    ),
  );

  // =====================================================
  // LOGOUT SUCCESS
  // =====================================================

  logoutSuccess$ = createEffect(
    () =>
      this.actions$.pipe(
        ofType(AuthActions.logoutSuccess),

        tap(() => {
          void this.router.navigate(['/login']);
        }),
      ),
    {
      dispatch: false,
    },
  );

  // =====================================================
  // UPDATE USERNAME
  // =====================================================

  updateUsername$ = createEffect(() =>
    this.actions$.pipe(
      ofType(AuthActions.updateUsername),

      exhaustMap(({ data }) =>
        this.authService.updateUsername(data).pipe(

          map((response) =>
            AuthActions.updateUsernameSuccess({
              response,
            }),
          ),

          catchError(
            (error: HttpErrorResponse) =>
              of(
                AuthActions.updateUsernameFailure({
                  error: toApiError(error),
                }),
              ),
          ),

        ),
      ),
    ),
  );

  // =====================================================
  // CHANGE PASSWORD
  // =====================================================

  changePassword$ = createEffect(() =>
    this.actions$.pipe(
      ofType(AuthActions.changePassword),

      exhaustMap(({ data }) =>
        this.authService.changePassword(data).pipe(

          map((response) =>
            AuthActions.changePasswordSuccess({
              response,
            }),
          ),

          catchError(
            (error: HttpErrorResponse) =>
              of(
                AuthActions.changePasswordFailure({
                  error: toApiError(error),
                }),
              ),
          ),

        ),
      ),
    ),
  );

  // =====================================================
  // REQUEST PASSWORD RESET
  // =====================================================

  requestPasswordReset$ = createEffect(() =>
    this.actions$.pipe(
      ofType(AuthActions.requestPasswordReset),

      exhaustMap(({ data }) =>
        this.authService
          .requestPasswordReset(data)
          .pipe(

            map((response) =>
              AuthActions.requestPasswordResetSuccess({
                response,
              }),
            ),

            catchError(
              (error: HttpErrorResponse) =>
                of(
                  AuthActions.requestPasswordResetFailure({
                    error: toApiError(error),
                  }),
                ),
            ),

          ),
      ),
    ),
  );

  // =====================================================
  // VERIFY PASSWORD RESET OTP
  // =====================================================

  verifyPasswordResetOtp$ = createEffect(() =>
    this.actions$.pipe(
      ofType(AuthActions.verifyPasswordResetOtp),

      exhaustMap(({ data }) =>
        this.authService
          .verifyPasswordResetOtp(data)
          .pipe(

            map((response) =>
              AuthActions.verifyPasswordResetOtpSuccess({
                response,
              }),
            ),

            catchError(
              (error: HttpErrorResponse) =>
                of(
                  AuthActions.verifyPasswordResetOtpFailure({
                    error: toApiError(error),
                  }),
                ),
            ),

          ),
      ),
    ),
  );

  // =====================================================
  // RESET PASSWORD
  // =====================================================

  resetPassword$ = createEffect(() =>
    this.actions$.pipe(
      ofType(AuthActions.resetPassword),

      exhaustMap(({ data }) =>
        this.authService
          .resetPassword(data)
          .pipe(

            map((response) =>
              AuthActions.resetPasswordSuccess({
                response,
              }),
            ),

            catchError(
              (error: HttpErrorResponse) =>
                of(
                  AuthActions.resetPasswordFailure({
                    error: toApiError(error),
                  }),
                ),
            ),

          ),
      ),
    ),
  );

  // =====================================================
  // RESET PASSWORD SUCCESS
  // =====================================================

  resetPasswordSuccess$ = createEffect(
    () =>
      this.actions$.pipe(
        ofType(AuthActions.resetPasswordSuccess),

        tap(() => {
          void this.router.navigate(['/login']);
        }),
      ),
    {
      dispatch: false,
    },
  );

}
