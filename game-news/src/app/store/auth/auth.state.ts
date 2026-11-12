
import {
  ApiErrorResponse,
  RegisterResponse,
  UserLogin,
} from '../../shared/models/auth/auth.model';

export interface AuthState {

  // =====================================================
  // GENERAL
  // =====================================================

  loading: boolean;

  initialized: boolean;

  // =====================================================
  // USER SESSION
  // =====================================================

  user: UserLogin | null;

  isAuthenticated: boolean;

  // =====================================================
  // REGISTER
  // =====================================================

  registerSuccess: boolean;

  registerResponse: RegisterResponse | null;

  registerError: ApiErrorResponse | null;

  // =====================================================
  // LOGIN
  // =====================================================

  loginSuccess: boolean;

  loginError: ApiErrorResponse | null;

  // =====================================================
  // LOGOUT
  // =====================================================

  logoutSuccess: boolean;

  // =====================================================
  // ACCOUNT
  // =====================================================

  updateUsernameSuccess: boolean;

  changePasswordSuccess: boolean;

  // =====================================================
  // PASSWORD RESET
  // =====================================================

  requestPasswordResetSuccess: boolean;

  verifyPasswordResetOtpSuccess: boolean;

  resetPasswordSuccess: boolean;

  // =====================================================
  // GENERAL ERROR
  // =====================================================

  error: ApiErrorResponse | null;
}

export const initialAuthState: AuthState = {

  // =====================================================
  // GENERAL
  // =====================================================

  loading: false,

  initialized: false,

  // =====================================================
  // USER SESSION
  // =====================================================

  user: null,

  isAuthenticated: false,

  // =====================================================
  // REGISTER
  // =====================================================

  registerSuccess: false,

  registerResponse: null,

  registerError: null,

  // =====================================================
  // LOGIN
  // =====================================================

  loginSuccess: false,

  loginError: null,

  // =====================================================
  // LOGOUT
  // =====================================================

  logoutSuccess: false,

  // =====================================================
  // ACCOUNT
  // =====================================================

  updateUsernameSuccess: false,

  changePasswordSuccess: false,

  // =====================================================
  // PASSWORD RESET
  // =====================================================

  requestPasswordResetSuccess: false,

  verifyPasswordResetOtpSuccess: false,

  resetPasswordSuccess: false,

  // =====================================================
  // GENERAL ERROR
  // =====================================================

  error: null,
};
