import {
  Component,
} from '@angular/core';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css',
})
export class Sidebar {

  /**
   * Kiểm tra URL hiện tại để xác định menu active.
   */
  isActive(path: string): boolean {
    if (typeof window === 'undefined') {
      return false;
    }

    const currentPath = window.location.pathname;

    if (path === '/admin/') {
      return currentPath === '/admin' || currentPath === '/admin/';
    }

    return currentPath === path ||
      currentPath.startsWith(`${path}/`);
  }

}