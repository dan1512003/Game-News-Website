
import {
  ApplicationConfig,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
  inject,
} from '@angular/core';

import { provideRouter } from '@angular/router';
import {
  provideClientHydration,
  withEventReplay,
} from '@angular/platform-browser';

import {
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';

import { provideStore } from '@ngrx/store';
import { provideEffects } from '@ngrx/effects';

import { routes } from './app.routes';

// Auth
import { authReducer } from './store/auth/auth.reducer';
import { AuthEffects } from './store/auth/auth.effects';

// User
import { userReducer } from './store/users/users.reducer';
import { UserEffects } from './store/users/users.effects';

// News
import { newsReducer } from './store/news/news.reducer';
import { NewsEffects } from './store/news/news.effects';

// Category
import { categoryReducer } from './store/category/category.reducer';
import { CategoryEffects } from './store/category/category.effects';

// Tag
import { tagReducer } from './store/tag/tag.reducer';
import { TagEffects } from './store/tag/tag.effects';

// Comment
import { commentReducer } from './store/comment/comment.reducer';
import { CommentEffects } from './store/comment/comment.effects';

// Public News
import { NewsPublicEffects } from './store/news-public/store/news-public.effects';
import { newsPublicReducer } from './store/news-public/store/news-public.reducer';

// Public Comments
import { CommentsPublicEffects } from './store/comments-public/store/comments-public.effects';
import { commentsPublicReducer } from './store/comments-public/store/comments-public.reducer';

// Notifications
import { notificationReducer } from './store/notifications/store/notification.reducer';
import { NotificationEffects } from './store/notifications/store/notification.effects';

// Initializers
import { authInitializer } from './core/initializers/auth.initializer';
import { ThemeService } from './core/services/theme.service';

export const appConfig: ApplicationConfig = {
  providers: [
    // Angular
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),

    // Router
    provideRouter(routes),

    // SSR hydration
    provideClientHydration(withEventReplay()),

    // HTTP
    provideHttpClient(),

    // NgRx Store
    provideStore({
      auth: authReducer,
      user: userReducer,
      news: newsReducer,
      category: categoryReducer,
      tag: tagReducer,
      comment: commentReducer,
      newsPublic: newsPublicReducer,
      commentsPublic: commentsPublicReducer,
      notifications: notificationReducer,
    }),

    // NgRx Effects
    provideEffects([
      AuthEffects,
      UserEffects,
      NewsEffects,
      CategoryEffects,
      TagEffects,
      CommentEffects,
      NewsPublicEffects,
      CommentsPublicEffects,
      NotificationEffects,
    ]),

    // Theme initializer
    provideAppInitializer(() => {
      inject(ThemeService);
    }),

    // Auth initializer
    provideAppInitializer(authInitializer),
  ],
};
