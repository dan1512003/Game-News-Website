
import { createReducer, on } from '@ngrx/store';

import * as Actions from './comments-public.actions';

import {
  CommentsPublicState,
  initialCommentsPublicState,
} from './comments-public.state';

export const commentsPublicFeatureKey = 'commentsPublic';

export const commentsPublicReducer = createReducer(
  initialCommentsPublicState,

  // ============================================================
  // LOAD COMMENTS
  // ============================================================

  on(Actions.loadComments, (state, { newsId }) => ({
    ...state,
    newsId,
    loading: true,
    sorting: false,
    error: null,
  })),

  on(
    Actions.loadCommentsSuccess,
    (state, { newsId, comments }) => ({
      ...state,
      newsId,
      comments,
      loading: false,
      sorting: false,
      error: null,
    }),
  ),

  on(Actions.loadCommentsFailure, (state, { error }) => ({
    ...state,
    loading: false,
    sorting: false,
    error,
  })),

  // ============================================================
  // SORT COMMENTS
  // ============================================================

  on(Actions.sortComments, (state) => ({
    ...state,
    sorting: true,
    error: null,
  })),

  on(
    Actions.sortCommentsSuccess,
    (state, { newsId, comments }) => ({
      ...state,
      newsId,
      comments,
      sorting: false,
      error: null,
    }),
  ),

  on(Actions.sortCommentsFailure, (state, { error }) => ({
    ...state,
    sorting: false,
    error,
  })),

  // ============================================================
  // CREATE COMMENT
  // ============================================================

  on(Actions.createComment, (state) => ({
    ...state,
    submitting: true,
    error: null,
    successMessage: null,
  })),

  on(
    Actions.createCommentSuccess,
    (state, { newsId, response }) => ({
      ...state,
      newsId,
      comments: response.comments,
      submitting: false,
      successMessage: response.message,
    }),
  ),

  on(Actions.createCommentFailure, (state, { error }) => ({
    ...state,
    submitting: false,
    error,
  })),

  // ============================================================
  // TOGGLE COMMENT LIKE
  // ============================================================

  on(Actions.toggleCommentLike, (state, { commentId }) => ({
    ...state,
    likingCommentId: commentId,
    error: null,
  })),

  on(
    Actions.toggleCommentLikeSuccess,
    (state, { newsId, response }) => ({
      ...state,
      newsId,
      comments: response.comments,
      likingCommentId: null,
    }),
  ),

  on(Actions.toggleCommentLikeFailure, (state, { error }) => ({
    ...state,
    likingCommentId: null,
    error,
  })),

  // ============================================================
  // CLEAR COMMENTS
  // ============================================================

  on(
    Actions.clearComments,
    () => initialCommentsPublicState,
  ),

  // ============================================================
  // SSR HYDRATION
  // ============================================================

  on(
    Actions.hydratePublicComments,
    (
      state,
      {
        newsId,
        comments,
        error,
      },
    ) => ({
      ...state,
      newsId,
      comments,

      loading: false,
      sorting: false,
      error,

      successMessage: null,
      likingCommentId: null,
      submitting: false,
    }),
  ),
);
