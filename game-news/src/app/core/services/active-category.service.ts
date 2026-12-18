
import {
  Injectable,
  inject,
  signal,
  PLATFORM_ID,
  REQUEST,
} from '@angular/core';

import {
  DOCUMENT,
  isPlatformBrowser,
  isPlatformServer,
} from '@angular/common';

@Injectable({
  providedIn: 'root',
})
export class ActiveCategoryService {
  private readonly COOKIE_NAME =
    'gamezone_active_category';

  private readonly COOKIE_MAX_AGE =
    60 * 60 * 24 * 365;

  private readonly platformId = inject(PLATFORM_ID);

  private readonly document = inject(DOCUMENT);

  private readonly request = inject(REQUEST, {
    optional: true,
  });

  private readonly categoryPaths = [
    '/',
    '/pc-console',
    '/mobile',
    '/esports',
    '/danh-gia',
    '/gaming-gear',
    '/giftcode',
  ];

  readonly activeCategory = signal('/');

  constructor() {
    this.activeCategory.set(
      this.readInitialCategory(),
    );
  }

  isCategoryRoute(path: string): boolean {
    return this.categoryPaths.includes(path);
  }

  private readInitialCategory(): string {
    let cookieHeader = '';

    if (isPlatformServer(this.platformId)) {
      cookieHeader =
        this.request?.headers.get('cookie') ?? '';
    }

    if (isPlatformBrowser(this.platformId)) {
      cookieHeader = this.document.cookie ?? '';
    }

    const match = cookieHeader.match(
      /(?:^|;\s*)gamezone_active_category=([^;]*)/,
    );

    let savedPath = '/';

    try {
      savedPath = match?.[1]
        ? decodeURIComponent(match[1])
        : '/';
    } catch {
      savedPath = '/';
    }

    return this.isCategoryRoute(savedPath)
      ? savedPath
      : '/';
  }

  setActiveCategory(path: string): void {
    if (!this.isCategoryRoute(path)) {
      return;
    }

    this.activeCategory.set(path);

    this.saveCategoryToCookie(path);
  }

  private saveCategoryToCookie(path: string): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const secure =
      this.document.location?.protocol === 'https:'
        ? '; Secure'
        : '';

    this.document.cookie =
      `${this.COOKIE_NAME}=${encodeURIComponent(path)}` +
      `; Path=/` +
      `; Max-Age=${this.COOKIE_MAX_AGE}` +
      `; SameSite=Lax` +
      secure;
  }
}
