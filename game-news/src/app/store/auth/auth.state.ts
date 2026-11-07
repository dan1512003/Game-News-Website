
import {
  ApiErrorResponse,
  RegisterResponse,
  UserLogin,
} from '../../shared/models/auth/auth.model';

export interface AuthState {
  loading: boolean;
  initialized: boolean;

  user: UserLogin | null;
  accessToken: string | null;
  isAuthenticated: boolean;

  registerSuccess: boolean;
  registerResponse: RegisterResponse | null;

  loginSuccess: boolean;
  logoutSuccess: boolean;

  updateUsernameSuccess: boolean;
  changePasswordSuccess: boolean;

  requestPasswordResetSuccess: boolean;
  verifyPasswordResetOtpSuccess: boolean;
  resetPasswordSuccess: boolean;
  passwordResetSessionId: string | null;


  loginError: ApiErrorResponse | null;
  registerError: ApiErrorResponse | null;


  error: ApiErrorResponse | null;
}

export const initialAuthState: AuthState = {
  loading: false,
  initialized: false,

  user: null,
  accessToken: null,
  isAuthenticated: false,

  registerSuccess: false,
  registerResponse: null,

  loginSuccess: false,
  logoutSuccess: false,

  updateUsernameSuccess: false,
  changePasswordSuccess: false,

  requestPasswordResetSuccess: false,
  verifyPasswordResetOtpSuccess: false,
  resetPasswordSuccess: false,
  passwordResetSessionId: null,

  loginError: null,
  registerError: null,

  error: null,
};
