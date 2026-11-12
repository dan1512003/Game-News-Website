
import {
  Injectable,
  inject,
} from '@angular/core';

import {
  HttpClient,
} from '@angular/common/http';

import {
  Observable,
} from 'rxjs';

import {
  LoginRequest,
  LoginResponse,

  LogoutResponse,

  RegisterRequest,
  RegisterResponse,

  GetMeResponse,

  UpdateUsernameRequest,
  UpdateUsernameResponse,

  ChangePasswordRequest,
  ChangePasswordResponse,

  RequestPasswordResetRequest,
  RequestPasswordResetResponse,

  VerifyPasswordResetOtpRequest,
  VerifyPasswordResetOtpResponse,

  ResetPasswordRequest,
  ResetPasswordResponse,
} from '../../../shared/models/auth/auth.model';

// =====================================================
// AUTH SERVICE
// =====================================================

@Injectable({
  providedIn: 'root',
})
export class AuthService {

  private readonly http =
    inject(HttpClient);

  // =====================================================
  // BFF URL
  // =====================================================

  private readonly AUTH_URL =
    'http://localhost:3001/bff/auth';

  private readonly ACCOUNT_URL =
    'http://localhost:3001/bff/account';

  // =====================================================
  // LOGIN
  // POST /bff/auth/login
  // =====================================================

  login(
    data: LoginRequest,
  ): Observable<LoginResponse> {

    return this.http.post<LoginResponse>(
      `${this.AUTH_URL}/login`,
      data,
      {
        withCredentials: true,
      },
    );
  }

  // =====================================================
  // REGISTER
  // POST /bff/auth/register
  // =====================================================

  register(
    data: RegisterRequest,
  ): Observable<RegisterResponse> {

    return this.http.post<RegisterResponse>(
      `${this.AUTH_URL}/register`,
      data,
      {
        withCredentials: true,
      },
    );
  }

  // =====================================================
  // LOGOUT
  // POST /bff/auth/logout
  // =====================================================

  logout(): Observable<LogoutResponse> {

    return this.http.post<LogoutResponse>(
      `${this.AUTH_URL}/logout`,
      {},
      {
        withCredentials: true,
      },
    );
  }

  // =====================================================
  // GET CURRENT SESSION
  // GET /bff/auth/session
  // =====================================================

  getMe(): Observable<GetMeResponse> {

    return this.http.get<GetMeResponse>(
      `${this.AUTH_URL}/session`,
      {
        withCredentials: true,
      },
    );
  }

  // =====================================================
  // UPDATE USERNAME
  // PATCH /bff/account/username
  // =====================================================

  updateUsername(
    data: UpdateUsernameRequest,
  ): Observable<UpdateUsernameResponse> {

    return this.http.patch<UpdateUsernameResponse>(
      `${this.ACCOUNT_URL}/username`,
      data,
      {
        withCredentials: true,
      },
    );
  }

  // =====================================================
  // CHANGE PASSWORD
  // PATCH /bff/account/password
  // =====================================================

  changePassword(
    data: ChangePasswordRequest,
  ): Observable<ChangePasswordResponse> {

    return this.http.patch<ChangePasswordResponse>(
      `${this.ACCOUNT_URL}/password`,
      data,
      {
        withCredentials: true,
      },
    );
  }

  // =====================================================
  // REQUEST PASSWORD RESET
  // POST /bff/auth/password-reset/request
  // =====================================================

  requestPasswordReset(
    data: RequestPasswordResetRequest,
  ): Observable<RequestPasswordResetResponse> {

    return this.http.post<RequestPasswordResetResponse>(
      `${this.AUTH_URL}/password-reset/request`,
      data,
      {
        withCredentials: true,
      },
    );
  }

  // =====================================================
  // VERIFY PASSWORD RESET OTP
  // POST /bff/auth/password-reset/verify
  // =====================================================

  verifyPasswordResetOtp(
    data: VerifyPasswordResetOtpRequest,
  ): Observable<VerifyPasswordResetOtpResponse> {

    return this.http.post<VerifyPasswordResetOtpResponse>(
      `${this.AUTH_URL}/password-reset/verify`,
      data,
      {
        withCredentials: true,
      },
    );
  }

  // =====================================================
  // RESET PASSWORD
  // POST /bff/auth/password-reset/reset
  // =====================================================

  resetPassword(
    data: ResetPasswordRequest,
  ): Observable<ResetPasswordResponse> {

    return this.http.post<ResetPasswordResponse>(
      `${this.AUTH_URL}/password-reset/reset`,
      data,
      {
        withCredentials: true,
      },
    );
  }

}
