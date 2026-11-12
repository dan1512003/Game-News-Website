
import {
  createFeatureSelector,
  createSelector,
} from '@ngrx/store';

import {
  AuthState,
} from './auth.state';

// =====================================================
// AUTH STATE
// =====================================================

export const selectAuthState =
  createFeatureSelector<AuthState>('auth');

// =====================================================
// GENERAL
// =====================================================

export const selectLoading =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.loading,
  );

export const selectAuthInitialized =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.initialized,
  );

// =====================================================
// USER
// =====================================================

export const selectAuthUser =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.user,
  );

export const selectIsAuthenticated =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.isAuthenticated,
  );

// =====================================================
// LOGIN
// =====================================================

export const selectLoginSuccess =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.loginSuccess,
  );

export const selectLoginError =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.loginError,
  );

// =====================================================
// REGISTER
// =====================================================

export const selectRegisterSuccess =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.registerSuccess,
  );

export const selectRegisterResponse =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.registerResponse,
  );

export const selectRegisterError =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.registerError,
  );

// =====================================================
// LOGOUT
// =====================================================

export const selectLogoutSuccess =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.logoutSuccess,
  );

// =====================================================
// GENERAL AUTH ERROR
// =====================================================

export const selectAuthError =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.error,
  );

export const selectAuthErrorMessage =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.error?.message ?? null,
  );

export const selectAuthFieldErrors =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.error?.errors ?? [],
  );

// =====================================================
// ACCOUNT OPERATIONS
// =====================================================

export const selectUpdateUsernameSuccess =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.updateUsernameSuccess,
  );

export const selectChangePasswordSuccess =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.changePasswordSuccess,
  );

// =====================================================
// PASSWORD RESET
// =====================================================

export const selectRequestPasswordResetSuccess =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.requestPasswordResetSuccess,
  );

export const selectVerifyPasswordResetOtpSuccess =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.verifyPasswordResetOtpSuccess,
  );

export const selectResetPasswordSuccess =
  createSelector(
    selectAuthState,
    (state: AuthState) => state.resetPasswordSuccess,
  );
