
import {
  inject,
  PLATFORM_ID,
  REQUEST,
  DOCUMENT,
  TransferState,
  makeStateKey,
} from '@angular/core';

import {
  isPlatformBrowser,
  isPlatformServer,
} from '@angular/common';

import {
  HttpClient,
  HttpHeaders,
  HttpErrorResponse,
} from '@angular/common/http';

import { firstValueFrom } from 'rxjs';

import { Store } from '@ngrx/store';

import * as AuthActions
  from '../../store/auth/auth.actions';

import {
  UserLogin,
  ApiErrorResponse,
} from '../../shared/models/auth/auth.model';

import { AuthService } from '../../core/services/auth/auth.service';

// =====================================================
// SSR TRANSFER STATE
// =====================================================

const SSR_AUTH_USER_KEY =
  makeStateKey<UserLogin | null>('SSR_AUTH_USER');

const SSR_AUTH_API =
  'http://localhost:3001/auth/ssr-user';

// =====================================================
// RESPONSE INTERFACE
// =====================================================

interface SsrAuthResponse {
  statusCode?: number;
  message?: string;

  user?: UserLogin | null;

  data?: UserLogin | {
    user?: UserLogin | null;
  } | null;

  timestamp?: string;
  path?: string;
}

// =====================================================
// AUTH PUBLIC ROUTES
// KHÔNG CẦN KHÔI PHỤC PHIÊN ĐĂNG NHẬP
// =====================================================

const AUTH_PUBLIC_PATHS = [
  '/login',
  '/register',
  '/forgot-password',
  '/verify-email',
];

function isAuthPublicPage(path: string): boolean {
  const normalizedPath =
    path.replace(/\/+$/, '') || '/';

  return AUTH_PUBLIC_PATHS.includes(normalizedPath);
}

// =====================================================
// CONVERT API ERROR
// =====================================================

function toApiError(error: unknown): ApiErrorResponse {
  const httpError = error as HttpErrorResponse;

  return {
    statusCode: httpError.status || 500,

    message:
      httpError.error?.message ||
      httpError.message ||
      'Không thể khôi phục phiên đăng nhập.',

    timestamp: new Date().toISOString(),

    path: '',
  };
}

// =====================================================
// AUTH INITIALIZER
// =====================================================

export const authInitializer = async () => {

  const platformId = inject(PLATFORM_ID);

  const store = inject(Store);

  const http = inject(HttpClient);

  const authService = inject(AuthService);

  const transferState = inject(TransferState);

  const request = inject(REQUEST, {
    optional: true,
  });

  const document = inject(DOCUMENT);

  let user: UserLogin | null = null;

  const isServer = isPlatformServer(platformId);

  const isBrowser = isPlatformBrowser(platformId);

  // ===================================================
  // GET CURRENT PATH
  // ===================================================

  let currentPath = '';

  if (isServer && request?.url) {
    try {
      currentPath = new URL(request.url).pathname;
    } catch {
      currentPath = request.url.split('?')[0];
    }
  }

  if (isBrowser) {
    currentPath = document.location.pathname;
  }

  // ===================================================
  // SKIP AUTH INITIALIZER
  // LOGIN / REGISTER / FORGOT / VERIFY
  // ===================================================

  if (isAuthPublicPage(currentPath)) {

    console.log(
      '[AuthInitializer] Bỏ qua khôi phục phiên tại:',
      currentPath,
    );

    store.dispatch(
      AuthActions.restoreUser({
        user: null,
      }),
    );

    store.dispatch(
      AuthActions.authInitialized(),
    );

    return;
  }

  // ===================================================
  // SERVER: GET USER FROM REFRESH COOKIE
  // ===================================================

  if (isServer) {

    const cookie = request?.headers.get('cookie');

    if (cookie) {

      try {

        const response = await firstValueFrom(
          http.get<SsrAuthResponse>(
            SSR_AUTH_API,
            {
              headers: new HttpHeaders({
                Cookie: cookie,
              }),

              transferCache: false,
            },
          ),
        );

        const payload = response?.data;

        if (payload && 'user' in payload) {

          user = payload.user ?? null;

        } else if (payload && 'userId' in payload) {

          user = payload as UserLogin;

        } else {

          user = response?.user ?? null;

        }

      } catch (error) {

        console.error(
          '[AuthInitializer] SSR lấy user thất bại:',
          (error as HttpErrorResponse).status,
        );

        user = null;

      }

    }

    // -----------------------------------------------
    // SAVE USER TO TRANSFER STATE
    // -----------------------------------------------

    transferState.set(
      SSR_AUTH_USER_KEY,
      user,
    );

    // -----------------------------------------------
    // RESTORE USER
    // -----------------------------------------------

    store.dispatch(
      AuthActions.restoreUser({
        user,
      }),
    );

    store.dispatch(
      AuthActions.authInitialized(),
    );

    return;
  }

  // ===================================================
  // BROWSER: RESTORE USER FROM TRANSFER STATE
  // ===================================================

  if (isBrowser) {

    if (transferState.hasKey(SSR_AUTH_USER_KEY)) {

      user = transferState.get(
        SSR_AUTH_USER_KEY,
        null,
      );

      transferState.remove(
        SSR_AUTH_USER_KEY,
      );

    } else {

      user = null;

    }

    store.dispatch(
      AuthActions.restoreUser({
        user,
      }),
    );

    // =================================================
    // REFRESH ACCESS TOKEN
    // =================================================

    try {

      console.log(
        '[AuthInitializer] Bắt đầu khôi phục access token',
      );

      const response = await firstValueFrom(
        authService.refreshOnce(),
      );

      console.log(
        '[AuthInitializer] Refresh thành công',
      );

      store.dispatch(
        AuthActions.refreshSuccess({
          response,
        }),
      );

    } catch (error) {

      console.warn(
        '[AuthInitializer] Refresh thất bại:',
        (error as HttpErrorResponse).status,
      );

      store.dispatch(
        AuthActions.refreshFailure({
          error: toApiError(error),
        }),
      );

    }

    // =================================================
    // AUTH INITIALIZED
    // =================================================

    store.dispatch(
      AuthActions.authInitialized(),
    );

  }

};
