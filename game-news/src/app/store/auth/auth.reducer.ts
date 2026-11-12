
import {
  createReducer,
  on,
} from '@ngrx/store';

import * as AuthActions from './auth.actions';

import {
  initialAuthState,
} from './auth.state';

export const authReducer = createReducer(

  initialAuthState,

  // =====================================================
  // RESTORE USER
  // =====================================================

  on(
    AuthActions.restoreUser,
    (state, { user }) => ({
      ...state,

      user,

      isAuthenticated: !!user,
    }),
  ),

  // =====================================================
  // AUTH INITIALIZED
  // =====================================================

  on(
    AuthActions.authInitialized,
    (state) => ({
      ...state,

      initialized: true,
    }),
  ),

  // =====================================================
  // GET CURRENT USER
  // =====================================================

  on(
    AuthActions.getMe,
    (state) => ({
      ...state,

      loading: true,

      error: null,
    }),
  ),

  on(
    AuthActions.getMeSuccess,
    (state, { user }) => ({
      ...state,

      loading: false,

      initialized: true,

      user,

      isAuthenticated: true,

      error: null,
    }),
  ),

  on(
    AuthActions.getMeFailure,
    (state, { error }) => ({
      ...state,

      loading: false,

      initialized: true,

      user: null,

      isAuthenticated: false,

      error,
    }),
  ),

  // =====================================================
  // REGISTER
  // =====================================================

  on(
    AuthActions.register,
    (state) => ({
      ...state,

      loading: true,

      registerSuccess: false,

      registerResponse: null,

      registerError: null,
    }),
  ),

  on(
    AuthActions.registerSuccess,
    (state, { response }) => ({
      ...state,

      loading: false,

      registerSuccess: true,

      registerResponse: response,

      registerError: null,
    }),
  ),

  on(
    AuthActions.registerFailure,
    (state, { error }) => ({
      ...state,

      loading: false,

      registerSuccess: false,

      registerResponse: null,

      registerError: error,
    }),
  ),

  // =====================================================
  // LOGIN
  // =====================================================

  on(
    AuthActions.login,
    (state) => ({
      ...state,

      loading: true,

      loginSuccess: false,

      logoutSuccess: false,

      loginError: null,

      error: null,
    }),
  ),

  on(
    AuthActions.loginSuccess,
    (state, { response }) => ({
      ...state,

     loading: true,

      loginSuccess: true,

      user: response.user,

      isAuthenticated: true,

      initialized: true,

      loginError: null,

      error: null,
    }),
  ),

  on(
    AuthActions.loginFailure,
    (state, { error }) => ({
      ...state,

      loading: false,

      loginSuccess: false,

      user: null,

      isAuthenticated: false,

      loginError: error,
    }),
  ),

  // =====================================================
  // LOGOUT
  // =====================================================

  on(
    AuthActions.logout,
    (state) => ({
      ...state,

      loading: true,

      logoutSuccess: false,

      error: null,
    }),
  ),

  on(
    AuthActions.logoutSuccess,
    (state) => ({
      ...state,

      loading: false,

      user: null,

      isAuthenticated: false,

      logoutSuccess: true,

      loginSuccess: false,

      loginError: null,

      error: null,
    }),
  ),

  on(
    AuthActions.logoutFailure,
    (state, { error }) => ({
      ...state,

      loading: false,

      logoutSuccess: false,

      error,
    }),
  ),

  // =====================================================
  // UPDATE USERNAME
  // =====================================================

  on(
    AuthActions.updateUsername,
    (state) => ({
      ...state,

      loading: true,

      updateUsernameSuccess: false,

      error: null,
    }),
  ),

  on(
    AuthActions.updateUsernameSuccess,
    (state, { response }) => ({
      ...state,

      loading: false,

      updateUsernameSuccess: true,

      user: response.data.user
        ? {
            ...state.user,
            ...response.data.user,
          }
        : state.user,

      error: null,
    }),
  ),

  on(
    AuthActions.updateUsernameFailure,
    (state, { error }) => ({
      ...state,

      loading: false,

      updateUsernameSuccess: false,

      error,
    }),
  ),

  // =====================================================
  // CHANGE PASSWORD
  // =====================================================

  on(
    AuthActions.changePassword,
    (state) => ({
      ...state,

      loading: true,

      changePasswordSuccess: false,

      error: null,
    }),
  ),

  on(
    AuthActions.changePasswordSuccess,
    (state) => ({
      ...state,

      loading: false,

      changePasswordSuccess: true,

      error: null,
    }),
  ),

  on(
    AuthActions.changePasswordFailure,
    (state, { error }) => ({
      ...state,

      loading: false,

      changePasswordSuccess: false,

      error,
    }),
  ),

  // =====================================================
  // REQUEST PASSWORD RESET
  // =====================================================

  on(
    AuthActions.requestPasswordReset,
    (state) => ({
      ...state,

      loading: true,

      requestPasswordResetSuccess: false,

      error: null,
    }),
  ),

  on(
    AuthActions.requestPasswordResetSuccess,
    (state) => ({
      ...state,

      loading: false,

      requestPasswordResetSuccess: true,

      error: null,
    }),
  ),

  on(
    AuthActions.requestPasswordResetFailure,
    (state, { error }) => ({
      ...state,

      loading: false,

      requestPasswordResetSuccess: false,

      error,
    }),
  ),

  // =====================================================
  // VERIFY PASSWORD RESET OTP
  // =====================================================

  on(
    AuthActions.verifyPasswordResetOtp,
    (state) => ({
      ...state,

      loading: true,

      verifyPasswordResetOtpSuccess: false,

      error: null,
    }),
  ),

  on(
    AuthActions.verifyPasswordResetOtpSuccess,
    (state) => ({
      ...state,

      loading: false,

      verifyPasswordResetOtpSuccess: true,

      error: null,
    }),
  ),

  on(
    AuthActions.verifyPasswordResetOtpFailure,
    (state, { error }) => ({
      ...state,

      loading: false,

      verifyPasswordResetOtpSuccess: false,

      error,
    }),
  ),

  // =====================================================
  // RESET PASSWORD
  // =====================================================

  on(
    AuthActions.resetPassword,
    (state) => ({
      ...state,

      loading: true,

      resetPasswordSuccess: false,

      error: null,
    }),
  ),

  on(
    AuthActions.resetPasswordSuccess,
    (state) => ({
      ...state,

      loading: false,

      resetPasswordSuccess: true,

      error: null,
    }),
  ),

  on(
    AuthActions.resetPasswordFailure,
    (state, { error }) => ({
      ...state,

      loading: false,

      resetPasswordSuccess: false,

      error,
    }),
  ),

  // =====================================================
  // CLEAR LOGIN
  // =====================================================

  on(
    AuthActions.clearLogin,
    (state) => ({
      ...state,

      loading: false,

      loginSuccess: false,

      loginError: null,
    }),
  ),

  // =====================================================
  // CLEAR REGISTER
  // =====================================================

  on(
    AuthActions.clearRegister,
    (state) => ({
      ...state,

      loading: false,

      registerSuccess: false,

      registerResponse: null,

      registerError: null,
    }),
  ),

  // =====================================================
  // CLEAR AUTH ERROR
  // =====================================================

  on(
    AuthActions.clearAuthError,
    (state) => ({
      ...state,

      error: null,

      loginError: null,

      registerError: null,
    }),
  ),

  // =====================================================
  // RESET AUTH
  // =====================================================

  on(
    AuthActions.resetAuth,
    () => ({
      ...initialAuthState,
    }),
  ),

);
