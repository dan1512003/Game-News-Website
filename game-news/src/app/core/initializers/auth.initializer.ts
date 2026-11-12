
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
} from '../../shared/models/auth/auth.model';

// =====================================================
// BFF CONFIGURATION
// =====================================================

const BFF_URL = 'http://localhost:3001';

const BFF_SESSION_API =
  `${BFF_URL}/bff/auth/session`;

// =====================================================
// SSR TRANSFER STATE
// =====================================================

const SSR_AUTH_USER_KEY =
  makeStateKey<UserLogin | null>('SSR_AUTH_USER');

// =====================================================
// RESPONSE INTERFACE
// =====================================================

interface SsrAuthResponse {
  authenticated?: boolean;

  message?: string;

  user?: UserLogin | null;

  data?: UserLogin | {
    user?: UserLogin | null;
  } | null;
}

// =====================================================
// AUTH PUBLIC ROUTES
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
// EXTRACT USER FROM BFF RESPONSE
// =====================================================

function extractUser(
  response: SsrAuthResponse | null,
): UserLogin | null {

  if (!response) {
    return null;
  }

  // BFF trả về { user: {...} }
  if (response.user) {
    return response.user;
  }

  const payload = response.data;

  if (!payload) {
    return null;
  }

  // BFF trả về { data: { user: {...} } }
  if ('user' in payload) {
    return payload.user ?? null;
  }

  // BFF trả về { data: {...user fields} }
  if ('userId' in payload) {
    return payload as UserLogin;
  }

  return null;
}

// =====================================================
// AUTH INITIALIZER
// =====================================================

export const authInitializer = async () => {

  const platformId = inject(PLATFORM_ID);

  const store = inject(Store);

  const http = inject(HttpClient);

  const transferState = inject(TransferState);

  const request = inject(REQUEST, {
    optional: true,
  });

  const document = inject(DOCUMENT);

  const isServer = isPlatformServer(platformId);

  const isBrowser = isPlatformBrowser(platformId);

  let user: UserLogin | null = null;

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
  // SKIP PUBLIC AUTH PAGES
  // ===================================================

  if (isAuthPublicPage(currentPath)) {

    console.log(
      '[AuthInitializer] Bỏ qua khôi phục phiên tại:',
      currentPath,
    );

    if (isServer) {
      transferState.set(
        SSR_AUTH_USER_KEY,
        null,
      );
    }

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
  // SERVER: RESTORE USER THROUGH BFF
  // ===================================================

  if (isServer) {

    const cookie = request?.headers.get('cookie');

    if (cookie) {

      try {

        console.log(
          '[AuthInitializer] SSR: Đang khôi phục session qua BFF...',
        );

        const response = await firstValueFrom(
          http.get<SsrAuthResponse>(
            BFF_SESSION_API,
            {
              headers: new HttpHeaders({
                Cookie: cookie,
              }),

              transferCache: false,
            },
          ),
        );

        user = extractUser(response);

        console.log(
          '[AuthInitializer] SSR: Khôi phục session thành công:',
          !!user,
        );

      } catch (error) {

        const httpError = error as HttpErrorResponse;

        console.warn(
          '[AuthInitializer] SSR: Không thể khôi phục session:',
          httpError.status,
        );

        user = null;
      }

    } else {

      console.log(
        '[AuthInitializer] SSR: Không tìm thấy cookie.',
      );

      user = null;
    }

    // -----------------------------------------------
    // SAVE USER TO TRANSFER STATE
    // -----------------------------------------------

    transferState.set(
      SSR_AUTH_USER_KEY,
      user,
    );

    // -----------------------------------------------
    // RESTORE USER TO NGRX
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

      console.log(
        '[AuthInitializer] Browser: Khôi phục user từ SSR TransferState.',
      );

    } else {

      // ---------------------------------------------
      // CLIENT-SIDE RENDERING / NO TRANSFER STATE
      // ---------------------------------------------

      try {

        console.log(
          '[AuthInitializer] Browser: Kiểm tra session qua BFF...',
        );

        const response = await firstValueFrom(
          http.get<SsrAuthResponse>(
            BFF_SESSION_API,
            {
              withCredentials: true,
            },
          ),
        );

        user = extractUser(response);

        console.log(
          '[AuthInitializer] Browser: Khôi phục session thành công:',
          !!user,
        );

      } catch (error) {

        const httpError = error as HttpErrorResponse;

        console.warn(
          '[AuthInitializer] Browser: Không thể khôi phục session:',
          httpError.status,
        );

        user = null;
      }
    }

    // -----------------------------------------------
    // RESTORE USER TO NGRX
    // -----------------------------------------------

    store.dispatch(
      AuthActions.restoreUser({
        user,
      }),
    );

    // -----------------------------------------------
    // AUTH INITIALIZED
    // -----------------------------------------------

    store.dispatch(
      AuthActions.authInitialized(),
    );
  }
};
