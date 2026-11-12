
import {
  Injectable,
  inject,
  PLATFORM_ID,
  REQUEST,
} from '@angular/core';

import {
  HttpClient,
  HttpHeaders,
  HttpParams,
} from '@angular/common/http';

import {
  isPlatformServer,
} from '@angular/common';

import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class ApiService {
  private readonly http = inject(HttpClient);

  private readonly platformId = inject(PLATFORM_ID);

  private readonly request = inject(REQUEST, {
    optional: true,
  });

  /**
   * Angular:
   * http://localhost:4200
   *
   * BFF:
   * http://localhost:3001
   *
   * API:
   * http://localhost:3001/bff/api
   */
  private readonly API_URL =
    'http://localhost:3001/bff/api';

 
  private readonly FRONTEND_ORIGIN =
    'http://localhost:4200';

  private getRequestHeaders(): HttpHeaders {
    if (!isPlatformServer(this.platformId)) {
      return new HttpHeaders();
    }

    const cookie =
      this.request?.headers.get('cookie');

    let headers = new HttpHeaders({
      Origin: this.FRONTEND_ORIGIN,
    });

    if (cookie) {
      headers = headers.set('Cookie', cookie);
    }

    return headers;
  }

  /**
   * GET
   */
  get<T>(
    endpoint: string,
    params?: HttpParams,
  ): Observable<T> {
    return this.http.get<T>(
      `${this.API_URL}${endpoint}`,
      {
        params,
        headers: this.getRequestHeaders(),
        withCredentials: true,
        transferCache: false,
      },
    );
  }

  /**
   * POST
   */
  post<T>(
    endpoint: string,
    body: unknown,
  ): Observable<T> {
    return this.http.post<T>(
      `${this.API_URL}${endpoint}`,
      body,
      {
        headers: this.getRequestHeaders(),
        withCredentials: true,
        transferCache: false,
      },
    );
  }

  /**
   * PATCH
   */
  patch<T>(
    endpoint: string,
    body: unknown,
  ): Observable<T> {
    return this.http.patch<T>(
      `${this.API_URL}${endpoint}`,
      body,
      {
        headers: this.getRequestHeaders(),
        withCredentials: true,
        transferCache: false,
      },
    );
  }

  /**
   * PUT
   */
  put<T>(
    endpoint: string,
    body: unknown,
  ): Observable<T> {
    return this.http.put<T>(
      `${this.API_URL}${endpoint}`,
      body,
      {
        headers: this.getRequestHeaders(),
        withCredentials: true,
        transferCache: false,
      },
    );
  }

  /**
   * DELETE
   */
  delete<T>(
    endpoint: string,
  ): Observable<T> {
    return this.http.delete<T>(
      `${this.API_URL}${endpoint}`,
      {
        headers: this.getRequestHeaders(),
        withCredentials: true,
        transferCache: false,
      },
    );
  }
}
