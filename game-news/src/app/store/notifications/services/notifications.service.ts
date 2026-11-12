
import {
  Injectable,
  inject,
  PLATFORM_ID,
  REQUEST,
} from '@angular/core';

import {
  HttpClient,
  HttpHeaders,
} from '@angular/common/http';

import {
  isPlatformServer,
} from '@angular/common';

import {
  Observable,
  Subject,
  Subscription,
  take,
} from 'rxjs';

import {
  io,
  Socket,
} from 'socket.io-client';

import {
  DashboardActivity,
  DailyViews,
  WebSocketTokenResponse,
} from '../models/notification.model';

@Injectable({
  providedIn: 'root',
})
export class NotificationService {

  private readonly http = inject(HttpClient);

  private readonly platformId = inject(PLATFORM_ID);

  /**
   * REQUEST chỉ có giá trị khi chạy Angular SSR.
   * Browser sẽ không có REQUEST.
   */
  private readonly request = inject(REQUEST, {
    optional: true,
  });

  // =====================================================
  // API CONFIGURATION
  // =====================================================

  // HTTP Notification phải đi qua BFF.
  private readonly apiUrl =
    'http://localhost:3001/bff/api/notifications';

  // Socket.IO kết nối trực tiếp Auth API.
  private readonly socketUrl =
    'http://localhost:3002/dashboard';

  private readonly FRONTEND_ORIGIN =
    'http://localhost:4200';

  private readonly isBrowser =
    !isPlatformServer(this.platformId);

  private socket: Socket | null = null;

  private connecting = false;

  private tokenRequest?: Subscription;

  // =====================================================
  // SSR REQUEST HEADERS
  // =====================================================

  /**
   * Browser:
   * - Browser tự gửi cookie với withCredentials.
   * - Không tự thiết lập Cookie header.
   *
   * SSR:
   * - Lấy cookie từ request ban đầu của Browser.
   * - Chuyển tiếp cookie đến BFF.
   * - Gửi Origin phù hợp với BffOriginGuard.
   */
  private getRequestHeaders(): HttpHeaders {

    if (this.isBrowser) {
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

  // =====================================================
  // ACTIVITY SUBJECT
  // =====================================================

  private readonly activitySubject =
    new Subject<DashboardActivity>();

  readonly activity$ =
    this.activitySubject.asObservable();

  // =====================================================
  // DAILY VIEWS SUBJECT
  // =====================================================

  private readonly dailyViewsSubject =
    new Subject<DailyViews[]>();

  readonly dailyViews$ =
    this.dailyViewsSubject.asObservable();

  // =====================================================
  // GET RECENT ACTIVITIES
  // =====================================================

  getRecentActivities(): Observable<DashboardActivity[]> {

    const url = `${this.apiUrl}/recent`;

    console.log('[NOTIFICATION API] GET:', url);

    return this.http.get<DashboardActivity[]>(
      url,
      {
        headers: this.getRequestHeaders(),
        withCredentials: true,
        transferCache: false,
      },
    );
  }

  // =====================================================
  // GET DAILY VIEWS
  // =====================================================

  getDailyViews(): Observable<DailyViews[]> {

    const url = `${this.apiUrl}/daily-views`;

    console.log('[NOTIFICATION API] GET:', url);

    return this.http.get<DailyViews[]>(
      url,
      {
        headers: this.getRequestHeaders(),
        withCredentials: true,
        transferCache: false,
      },
    );
  }

  // =====================================================
  // GET WEBSOCKET TOKEN
  // =====================================================

  getWebSocketToken(): Observable<WebSocketTokenResponse> {

    const url = `${this.apiUrl}/websocket-token`;

    console.log('[NOTIFICATION API] POST:', url);

    return this.http.post<WebSocketTokenResponse>(
      url,
      {},
      {
        headers: this.getRequestHeaders(),
        withCredentials: true,
        transferCache: false,
      },
    );
  }

  // =====================================================
  // WEBSOCKET CONNECT
  // =====================================================

  connect(): void {

    // WebSocket chỉ được kết nối trên Browser.
    if (!this.isBrowser) {
      return;
    }

    if (this.socket || this.connecting) {
      return;
    }

    this.connecting = true;

    console.log(
      '[WS CLIENT] Đang lấy WebSocket Token qua BFF...',
    );

    this.tokenRequest = this.getWebSocketToken()
      .pipe(take(1))
      .subscribe({

        next: (response) => {

          this.connecting = false;

          const websocketToken =
            response.data.websocketToken;

          if (!websocketToken) {

            console.error(
              '[WS CLIENT] Không nhận được websocketToken:',
              response,
            );

            return;
          }

          if (this.socket) {
            return;
          }

          console.log(
            '[WS CLIENT] Đã nhận WebSocket Token:',
            websocketToken.length,
            'ký tự',
          );

          // Kết nối trực tiếp tới Auth API.
          // Chỉ gửi WebSocket JWT trong handshake.
          this.socket = io(this.socketUrl, {

            auth: {
              token: websocketToken,
            },

            transports: ['websocket'],

            reconnection: true,

            reconnectionAttempts: 5,

            reconnectionDelay: 1000,
          });

          this.registerSocketEvents();
        },

        error: (error) => {

          this.connecting = false;

          console.error(
            '[WS CLIENT] Không thể lấy WebSocket Token:',
            error,
          );
        },
      });
  }

  // =====================================================
  // REGISTER SOCKET EVENTS
  // =====================================================

  private registerSocketEvents(): void {

    if (!this.socket) {
      return;
    }

    // -----------------------------------------------------
    // NEW ACTIVITY
    // -----------------------------------------------------

    this.socket.on(
      'dashboard:activity',
      (activity: DashboardActivity) => {

        console.log(
          '[WS CLIENT] Nhận hoạt động mới:',
          activity,
        );

        this.activitySubject.next(activity);
      },
    );

    // -----------------------------------------------------
    // DAILY VIEWS
    // -----------------------------------------------------

    this.socket.on(
      'dashboard:daily-views',
      (dailyViews: DailyViews[]) => {

        console.log(
          '[WS CLIENT] Nhận thống kê lượt xem:',
          dailyViews,
        );

        this.dailyViewsSubject.next(dailyViews);
      },
    );

    // -----------------------------------------------------
    // CONNECT
    // -----------------------------------------------------

    this.socket.on('connect', () => {

      console.log(
        '[WS CLIENT] Dashboard WebSocket connected:',
        this.socket?.id,
      );
    });

    // -----------------------------------------------------
    // DISCONNECT
    // -----------------------------------------------------

    this.socket.on('disconnect', (reason) => {

      console.log(
        '[WS CLIENT] Dashboard WebSocket disconnected:',
        reason,
      );
    });

    // -----------------------------------------------------
    // CONNECT ERROR
    // -----------------------------------------------------

    this.socket.on('connect_error', (error) => {

      console.error(
        '[WS CLIENT] Dashboard WebSocket error:',
        error.message,
      );
    });
  }

  // =====================================================
  // DISCONNECT
  // =====================================================

  disconnect(): void {

    this.tokenRequest?.unsubscribe();

    this.tokenRequest = undefined;

    this.connecting = false;

    if (this.socket) {

      this.socket.removeAllListeners();

      this.socket.disconnect();

      this.socket = null;
    }
  }

  // =====================================================
  // CONNECTION STATUS
  // =====================================================

  isConnected(): boolean {

    return this.socket?.connected ?? false;
  }
}
