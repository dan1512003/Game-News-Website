import {
  Component,
  HostListener,
  inject,
} from '@angular/core';

import {
  Store,
} from '@ngrx/store';

import {
  selectAuthUser,
} from '../../../store/auth/auth.selectors';


@Component({
  selector: 'app-header',

  standalone: true,

  imports: [],

  templateUrl: './header.html',

  styleUrl: './header.css',
})
export class Header {

  // ==========================================
  // DEPENDENCIES
  // ==========================================

  private readonly store = inject(Store);


  // ==========================================
  // NGRX
  // ==========================================

  readonly user = this.store.selectSignal(
    selectAuthUser,
  );


  // ==========================================
  // UI STATE
  // ==========================================

  isSideNavOpen = false;


  // ==========================================
  // SIDEBAR
  // ==========================================

  /**
   * Mở hoặc đóng sidebar.
   */
  toggleSideNav(): void {
    this.isSideNavOpen = !this.isSideNavOpen;
  }


  /**
   * Đóng sidebar.
   */
  closeSideNav(): void {
    this.isSideNavOpen = false;
  }


  /**
   * Đóng sidebar sau khi trang mới
   * được trình duyệt tải và hiển thị.
   *
   * pageshow chạy sau khi trang được tải,
   * kể cả khi khôi phục từ BFCache.
   */
  @HostListener('window:pageshow')
  onPageShow(): void {
    this.closeSideNav();
  }


  // ==========================================
  // ACTIVE MENU
  // ==========================================

  isActive(path: string): boolean {

    if (typeof window === 'undefined') {
      return false;
    }

    const currentPath = window.location.pathname;

    if (path === '/admin/') {
      return currentPath === '/admin' ||
        currentPath === '/admin/';
    }

    return currentPath === path ||
      currentPath.startsWith(`${path}/`);
  }

}