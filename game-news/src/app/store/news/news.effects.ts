
import { Injectable, inject } from '@angular/core';

import { HttpErrorResponse } from '@angular/common/http';

import {
  Actions,
  createEffect,
  ofType,
} from '@ngrx/effects';

import {
  catchError,
  exhaustMap,
  map,
  mergeMap,
  of,
  switchMap,
  tap,
  timer,
} from 'rxjs';

import { NewsService } from './services/news.service';
import * as NewsActions from './news.actions';

import {
  NewsData,
  NewsActionResponse,
} from './models/news.model';

import { ApiErrorResponse } from '../../shared/models/auth/auth.model';

// ============================================================
// DEBUG LOGGER
// ============================================================

const DEBUG_NEWS = true;

function newsLog(title: string, data?: unknown): void {
  if (!DEBUG_NEWS) return;

  console.groupCollapsed(
    `%c[NEWS EFFECT] ${title}`,
    'color: #ff5c00; font-weight: bold;',
  );

  if (data !== undefined) {
    console.log(data);
  }

  console.groupEnd();
}

// ============================================================
// ERROR HANDLER
// ============================================================

function toApiError(error: unknown): ApiErrorResponse {
  if (error instanceof HttpErrorResponse) {
    newsLog('HTTP ERROR', {
      status: error.status,
      statusText: error.statusText,
      url: error.url,
      error: error.error,
    });

    if (error.status === 0) {
      return {
        statusCode: 0,
        message: 'Không thể kết nối đến máy chủ.',
        timestamp: new Date().toISOString(),
        path: '',
      };
    }

    const body = error.error;
    const message = body?.message;

    return {
      statusCode:
        typeof body?.statusCode === 'number'
          ? body.statusCode
          : error.status,

      message: Array.isArray(message)
        ? message.join(', ')
        : typeof message === 'string'
          ? message
          : error.message || 'Đã xảy ra lỗi khi gọi API.',

      errors: Array.isArray(body?.errors)
        ? body.errors
        : undefined,

      timestamp:
        typeof body?.timestamp === 'string'
          ? body.timestamp
          : new Date().toISOString(),

      path:
        typeof body?.path === 'string'
          ? body.path
          : '',
    };
  }

  newsLog('UNKNOWN ERROR', error);

  return {
    statusCode: 500,
    message:
      error instanceof Error
        ? error.message
        : 'Đã xảy ra lỗi không xác định.',

    timestamp: new Date().toISOString(),
    path: '',
  };
}

// ============================================================
// EFFECTS
// ============================================================

@Injectable()
export class NewsEffects {
  private readonly actions$ = inject(Actions);
  private readonly newsService = inject(NewsService);

  // ============================================================
  // LOAD DASHBOARD STATS
  // ============================================================

  loadNewsDashboardStats$ = createEffect(() =>
    this.actions$.pipe(
      ofType(NewsActions.loadNewsDashboardStats),

      tap(() => newsLog('LOAD DASHBOARD STATS - START')),

      exhaustMap(() =>
        this.newsService.getDashboardStats().pipe(
          tap((stats) =>
            newsLog('DASHBOARD STATS RESPONSE', stats),
          ),

          map((stats) =>
            NewsActions.loadNewsDashboardStatsSuccess({
              stats,
            }),
          ),

          tap((action) =>
            newsLog('DASHBOARD STATS SUCCESS ACTION', action),
          ),

          catchError((error: unknown) => {
            const apiError = toApiError(error);

            newsLog('DASHBOARD STATS FAILURE', apiError);

            return of(
              NewsActions.loadNewsDashboardStatsFailure({
                error: apiError,
              }),
            );
          }),
        ),
      ),
    ),
  );

  // ============================================================
  // LOAD NEWS LIST
  // ============================================================

  loadNews$ = createEffect(() =>
    this.actions$.pipe(
      ofType(NewsActions.loadNews),

      tap(({ query }) =>
        newsLog('LOAD NEWS - START', query),
      ),

      switchMap(({ query }) =>
        this.newsService.getAll(query).pipe(
          tap((response) =>
            newsLog('NEWS API RESPONSE', {
              response,
              isUndefined: response === undefined,
              isNull: response === null,
              hasItems: Array.isArray(response?.items),
              itemsLength: response?.items?.length,
              total: response?.total,
              page: response?.page,
              limit: response?.limit,
              totalPages: response?.totalPages,
              counts: response?.counts,
            }),
          ),

          map((response) =>
            NewsActions.loadNewsSuccess({
              response,
            }),
          ),

          tap((action) =>
            newsLog('LOAD NEWS SUCCESS ACTION', action),
          ),

          catchError((error: unknown) => {
            const apiError = toApiError(error);

            newsLog('LOAD NEWS FAILURE', apiError);

            return of(
              NewsActions.loadNewsFailure({
                error: apiError,
              }),
            );
          }),
        ),
      ),
    ),
  );

  // ============================================================
  // LOAD NEWS DETAIL
  // ============================================================

  loadNewsById$ = createEffect(() =>
    this.actions$.pipe(
      ofType(NewsActions.loadNewsById),

      tap(({ id }) =>
        newsLog('LOAD NEWS DETAIL - START', { id }),
      ),

      switchMap(({ id }) =>
        this.newsService.getById(id).pipe(
          tap((news) =>
            newsLog('NEWS DETAIL RESPONSE', news),
          ),

          map((news) =>
            NewsActions.loadNewsByIdSuccess({
              news,
            }),
          ),

          catchError((error: unknown) => {
            const apiError = toApiError(error);

            newsLog('LOAD NEWS DETAIL FAILURE', apiError);

            return of(
              NewsActions.loadNewsByIdFailure({
                error: apiError,
              }),
            );
          }),
        ),
      ),
    ),
  );

  // ============================================================
  // CREATE
  // ============================================================

  createNews$ = createEffect(() =>
    this.actions$.pipe(
      ofType(NewsActions.createNews),

      tap(({ dto }) =>
        newsLog('CREATE NEWS - START', dto),
      ),

      mergeMap(({ dto, file, blockImages }) =>
        this.newsService
          .create(dto, file, blockImages)
          .pipe(
            tap((news) =>
              newsLog('CREATE NEWS RESPONSE', news),
            ),

            map((news) =>
              NewsActions.createNewsSuccess({
                news,
              }),
            ),

            catchError((error: unknown) => {
              const apiError = toApiError(error);

              newsLog('CREATE NEWS FAILURE', apiError);

              return of(
                NewsActions.createNewsFailure({
                  error: apiError,
                }),
              );
            }),
          ),
      ),
    ),
  );

  // ============================================================
  // UPDATE
  // ============================================================

  updateNews$ = createEffect(() =>
    this.actions$.pipe(
      ofType(NewsActions.updateNews),

      tap(({ id, dto }) =>
        newsLog('UPDATE NEWS - START', { id, dto }),
      ),

      mergeMap(({ id, dto, file, blockImages }) =>
        this.newsService
          .update(id, dto, file, blockImages)
          .pipe(
            tap((news) =>
              newsLog('UPDATE NEWS RESPONSE', news),
            ),

            map((news) =>
              NewsActions.updateNewsSuccess({
                news,
              }),
            ),

            catchError((error: unknown) => {
              const apiError = toApiError(error);

              newsLog('UPDATE NEWS FAILURE', apiError);

              return of(
                NewsActions.updateNewsFailure({
                  error: apiError,
                }),
              );
            }),
          ),
      ),
    ),
  );

  // ============================================================
  // AUTO CLEAR SUCCESS MESSAGE
  // ============================================================

  clearSuccessMessage$ = createEffect(() =>
    this.actions$.pipe(
      ofType(
        NewsActions.createNewsSuccess,
        NewsActions.updateNewsSuccess,
        NewsActions.deleteNewsSuccess,
        NewsActions.newsWorkflowSuccess,
      ),

      tap((action) =>
        newsLog('AUTO CLEAR SUCCESS MESSAGE - START', action),
      ),

      switchMap(() =>
        timer(3000).pipe(
          map(() =>
            NewsActions.setSuccessMessage({
              message: null,
            }),
          ),
        ),
      ),
    ),
  );

  // ============================================================
  // DELETE
  // ============================================================

  deleteNews$ = createEffect(() =>
    this.actions$.pipe(
      ofType(NewsActions.deleteNews),

      tap(({ id }) =>
        newsLog('DELETE NEWS - START', { id }),
      ),

      mergeMap(({ id }) =>
        this.newsService.delete(id).pipe(
          tap((response) =>
            newsLog('DELETE NEWS RESPONSE', response),
          ),

          map((response: NewsActionResponse) =>
            NewsActions.deleteNewsSuccess({
              id,
              response,
            }),
          ),

          catchError((error: unknown) => {
            const apiError = toApiError(error);

            newsLog('DELETE NEWS FAILURE', apiError);

            return of(
              NewsActions.deleteNewsFailure({
                error: apiError,
              }),
            );
          }),
        ),
      ),
    ),
  );

  // ============================================================
  // WORKFLOW ACTIONS
  // ============================================================

  workflow$ = createEffect(() =>
    this.actions$.pipe(
      ofType(
        NewsActions.applyNews,
        NewsActions.publishNews,
        NewsActions.submitNews,
        NewsActions.unsubmitNews,
        NewsActions.returnNewsToAuthor,
        NewsActions.requireNewsEdit,
        NewsActions.unrequireNewsEdit,
        NewsActions.scheduleNews,
        NewsActions.unscheduleNews,
        NewsActions.unpublishNews,
      ),

      tap((action) =>
        newsLog('WORKFLOW - START', action),
      ),

      mergeMap((action) => {
        let request;

        switch (action.type) {
          case NewsActions.applyNews.type:
            request = this.newsService.apply(action.id);
            break;

          case NewsActions.publishNews.type:
            request = this.newsService.publish(action.id);
            break;

          case NewsActions.submitNews.type:
            request = this.newsService.submit(action.id);
            break;

          case NewsActions.unsubmitNews.type:
            request = this.newsService.unsubmit(action.id);
            break;

          case NewsActions.returnNewsToAuthor.type: {
            const a = action as ReturnType<
              typeof NewsActions.returnNewsToAuthor
            >;

            request = this.newsService.returnToAuthor(
              a.id,
              a.dto,
            );
            break;
          }

          case NewsActions.requireNewsEdit.type: {
            const a = action as ReturnType<
              typeof NewsActions.requireNewsEdit
            >;

            request = this.newsService.requireEdit(
              a.id,
              a.dto,
            );
            break;
          }

          case NewsActions.unrequireNewsEdit.type:
            request = this.newsService.unrequire(action.id);
            break;

          case NewsActions.scheduleNews.type: {
            const a = action as ReturnType<
              typeof NewsActions.scheduleNews
            >;

            request = this.newsService.schedule(
              a.id,
              a.dto,
            );
            break;
          }

          case NewsActions.unscheduleNews.type:
            request = this.newsService.unschedule(action.id);
            break;

          case NewsActions.unpublishNews.type:
            request = this.newsService.unpublish(action.id);
            break;

          default:
            return of(
              NewsActions.newsWorkflowFailure({
                error: {
                  statusCode: 400,
                  message: 'Thao tác bài viết không hợp lệ.',
                  timestamp: new Date().toISOString(),
                  path: '',
                },
              }),
            );
        }

        return request.pipe(
          tap((news) =>
            newsLog('WORKFLOW RESPONSE', news),
          ),

          map((news: NewsData) =>
            NewsActions.newsWorkflowSuccess({
              news,
              message: 'Thao tác bài viết thành công',
            }),
          ),

          tap((result) =>
            newsLog('WORKFLOW SUCCESS ACTION', result),
          ),

          catchError((error: unknown) => {
            const apiError = toApiError(error);

            newsLog('WORKFLOW FAILURE', apiError);

            return of(
              NewsActions.newsWorkflowFailure({
                error: apiError,
              }),
            );
          }),
        );
      }),
    ),
  );
}
