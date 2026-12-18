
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

type ThemeMode = 'dark' | 'light';

@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  private readonly COOKIE_NAME = 'gamezone_theme';

  private readonly COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

  private readonly platformId = inject(PLATFORM_ID);

  private readonly document = inject(DOCUMENT);

  private readonly request = inject(REQUEST, {
    optional: true,
  });

  readonly isDarkMode = signal(true);

  constructor() {
    
    const theme = this.readInitialTheme();

   
    this.applyTheme(theme);
  }

 
  private readInitialTheme(): ThemeMode {
    let cookieHeader = '';

    if (isPlatformServer(this.platformId)) {
      cookieHeader =
        this.request?.headers.get('cookie') ?? '';
    }

    if (isPlatformBrowser(this.platformId)) {
      cookieHeader = this.document.cookie ?? '';
    }

    const match = cookieHeader.match(
      /(?:^|;\s*)gamezone_theme=(dark|light)(?:;|$)/,
    );

    return match?.[1] === 'light'
      ? 'light'
      : 'dark';
  }

  toggleTheme(): void {
    const nextTheme: ThemeMode =
      this.isDarkMode() ? 'light' : 'dark';

    this.applyTheme(nextTheme);

    this.saveThemeToCookie(nextTheme);
  }

 
  private applyTheme(theme: ThemeMode): void {
    const isDark = theme === 'dark';

    this.isDarkMode.set(isDark);

    this.document.documentElement.classList.toggle(
      'dark-theme',
      isDark,
    );

    this.document.documentElement.classList.toggle(
      'light-theme',
      !isDark,
    );
  }

  
  private saveThemeToCookie(theme: ThemeMode): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const secure =
      this.document.location?.protocol === 'https:'
        ? '; Secure'
        : '';

    this.document.cookie =
      `${this.COOKIE_NAME}=${theme}` +
      `; Path=/` +
      `; Max-Age=${this.COOKIE_MAX_AGE}` +
      `; SameSite=Lax` +
      secure;
  }
}
