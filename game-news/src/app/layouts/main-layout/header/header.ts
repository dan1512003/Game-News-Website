import {
  Component,
  OnInit,
  DestroyRef,
  HostListener,
  PLATFORM_ID,
  inject,
} from '@angular/core';

import {
  CommonModule,
  isPlatformBrowser,
} from '@angular/common';

import {
  Router,
} from '@angular/router';

import {
  FormsModule,
} from '@angular/forms';

import {
  Store,
} from '@ngrx/store';

import {
  DestroyRef as AngularDestroyRef,
} from '@angular/core';

import {
  AppState,
} from '../../../app.state';

import * as AuthSelectors
  from '../../../store/auth/auth.selectors';

import * as NewsPublicActions
  from '../../../store/news-public/store/news-public.actions';

import * as NewsPublicSelectors
  from '../../../store/news-public/store/news-public.selectors';


interface NavItem {
  label: string;
  path: string;
}


@Component({
  selector: 'app-header',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
  ],
  templateUrl: './header.html',
  styleUrl: './header.css',
})
export class Header implements OnInit {

  private readonly router = inject(Router);

  private readonly store = inject(Store<AppState>);

  private readonly platformId = inject(PLATFORM_ID);

  private readonly isBrowser =
    isPlatformBrowser(this.platformId);


  private readonly MENU_NAVIGATION_KEY =
    'gamezone_mobile_menu_navigation';


  // AUTH USER

  readonly user = this.store.selectSignal(
    AuthSelectors.selectAuthUser,
  );

  readonly isloading = this.store.selectSignal(
    AuthSelectors.selectLoading,
  );


  // BREAKING NEWS

  readonly breakingNews = this.store.selectSignal(
    NewsPublicSelectors.selectBreakingNews,
  );

  readonly isBreakingLoading = this.store.selectSignal(
    NewsPublicSelectors.selectBreakingNewsLoading,
  );


  // STATE

  menuOpen = false;

  currentRoute = '';

  searchQuery = '';


  // NAVIGATION

  navItems: NavItem[] = [
    { label: 'Tất cả', path: '/' },
    { label: 'PC & Console', path: '/pc-console' },
    { label: 'Mobile', path: '/mobile' },
    { label: 'Esports', path: '/esports' },
    { label: 'Đánh giá', path: '/danh-gia' },
    { label: '🖱️ Gaming Gear', path: '/gaming-gear' },
    { label: '🎁 Giftcode', path: '/giftcode' },
  ];


  // LIFECYCLE

  ngOnInit(): void {
    this.currentRoute = this.getCurrentRoute();

    this.restoreMenuNavigation();

    this.loadBreakingNewsIfPublic(
      this.currentRoute,
    );
  }


  private getCurrentRoute(): string {
    const route = this.isBrowser
      ? window.location.pathname
      : this.router.url;

    return route
      .split('?')[0]
      .split('#')[0];
  }


  // BREAKING NEWS

  private loadBreakingNewsIfPublic(url: string): void {
    const normalizedUrl = url
      .split('?')[0]
      .split('#')[0];

    const isAdminRoute =
      normalizedUrl === '/admin' ||
      normalizedUrl.startsWith('/admin/');

    const isAuthRoute =
      normalizedUrl === '/login' ||
      normalizedUrl === '/register' ||
      normalizedUrl === '/forgot-password' ||
      normalizedUrl === '/reset-password';

    if (isAdminRoute || isAuthRoute) {
      return;
    }

    this.store.dispatch(
      NewsPublicActions.loadBreakingNews(),
    );
  }


  // AUTH

  get isLoggedIn(): boolean {
    return !!this.user();
  }


  get isNormalUser(): boolean {
    return this.user()?.role === 'user';
  }


  get showAdminButton(): boolean {
    const currentUser = this.user();

    return !!currentUser &&
      currentUser.role !== 'user';
  }


  get userAvatarLetter(): string {
    const username = this.user()?.username?.trim();

    return username
      ? username.charAt(0).toUpperCase()
      : '?';
  }


  get userAvatarColor(): string {
    const username =
      this.user()?.username?.trim() || 'user';

    const colors = [
      '#ff5c00',
      '#8b5cf6',
      '#06b6d4',
      '#10b981',
      '#ef4444',
      '#f59e0b',
      '#ec4899',
      '#3b82f6',
      '#14b8a6',
      '#6366f1',
    ];

    let hash = 0;

    for (let i = 0; i < username.length; i++) {
      hash =
        username.charCodeAt(i) +
        ((hash << 5) - hash);
    }

    return colors[
      Math.abs(hash) % colors.length
    ];
  }


  // MOBILE MENU NAVIGATION

  prepareMenuNavigation(): void {
    if (!this.isBrowser || !this.menuOpen) {
      return;
    }

    try {
      sessionStorage.setItem(
        this.MENU_NAVIGATION_KEY,
        'true',
      );
    } catch {
    
    }
  }


  private restoreMenuNavigation(): void {
    if (!this.isBrowser) {
      return;
    }

    try {
      const shouldRestore =
        sessionStorage.getItem(
          this.MENU_NAVIGATION_KEY,
        ) === 'true';

      if (!shouldRestore) {
        return;
      }

      if (document.readyState === 'complete') {
        this.clearMenuNavigation();
        return;
      }

      this.menuOpen = true;

    } catch {
      this.menuOpen = false;
    }
  }


  private clearMenuNavigation(): void {
    if (!this.isBrowser) {
      return;
    }

    try {
      sessionStorage.removeItem(
        this.MENU_NAVIGATION_KEY,
      );
    } catch {

    }

    this.closeMenu();
  }


 
  @HostListener('window:load')
  onWindowLoad(): void {
    this.clearMenuNavigation();
  }


  /**
   * Hỗ trợ cả trường hợp browser khôi phục trang từ BFCache.
   */
  @HostListener('window:pageshow')
  onPageShow(): void {
    this.clearMenuNavigation();
  }


  // SEARCH

  search(): void {
    const keyword = this.searchQuery.trim();

    if (!keyword) {
      return;
    }

    if (!this.isBrowser) {
      return;
    }

    const searchUrl =
      `/search?q=${encodeURIComponent(keyword)}`;

    window.location.assign(searchUrl);
  }


  // MOBILE MENU

  toggleMenu(): void {
    this.menuOpen = !this.menuOpen;

    if (!this.menuOpen && this.isBrowser) {
      try {
        sessionStorage.removeItem(
          this.MENU_NAVIGATION_KEY,
        );
      } catch {
   
      }
    }
  }


  closeMenu(): void {
    this.menuOpen = false;
  }


  // ACTIVE NAV

  isActive(path: string): boolean {
    const currentPath = this.currentRoute;

    if (path === '/') {
      return currentPath === '/';
    }

    return (
      currentPath === path ||
      currentPath.startsWith(path + '/')
    );
  }

}