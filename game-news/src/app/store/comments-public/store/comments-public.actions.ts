import { createAction, props } from '@ngrx/store';

import {
  CommentSort,
  CreateCommentDto,
  CreateCommentResponse,
  PublicComment,
  ToggleCommentLikeResponse,
} from '../models/comments-public.model';

import { ApiErrorResponse } from '../../../shared/models/auth/auth.model';

// =====================================================
// LOAD COMMENTS
// =====================================================

export const loadComments = createAction(
  '[Comments Public] Load',
  props<{ newsId: string; sortBy?: CommentSort }>(),
);

export const loadCommentsSuccess = createAction(
  '[Comments Public] Load Success',
  props<{
    newsId: string;
    comments: PublicComment[];
  }>(),
);

export const loadCommentsFailure = createAction(
  '[Comments Public] Load Failure',
  props<{ error: ApiErrorResponse }>(),
);

// =====================================================
// CREATE COMMENT
// =====================================================

export const createComment = createAction(
  '[Comments Public] Create',
  props<{
    newsId: string;
    dto: CreateCommentDto;
  }>(),
);

export const createCommentSuccess = createAction(
  '[Comments Public] Create Success',
  props<{
    newsId: string;
    response: CreateCommentResponse;
  }>(),
);

export const createCommentFailure = createAction(
  '[Comments Public] Create Failure',
  props<{ error: ApiErrorResponse }>(),
);
// Sắp xếp bình luận
export const sortComments = createAction(
  '[Comments Public] Sort',
  props<{ newsId: string; sortBy: CommentSort }>(),
);

export const sortCommentsSuccess = createAction(
  '[Comments Public] Sort Success',
  props<{ newsId: string; comments: PublicComment[] }>(),
);

export const sortCommentsFailure = createAction(
  '[Comments Public] Sort Failure',
  props<{ error: ApiErrorResponse }>(),
);
// =====================================================
// TOGGLE LIKE
// =====================================================

export const toggleCommentLike = createAction(
  '[Comments Public] Toggle Like',
  props<{
    newsId: string;
    commentId: string;
    sortBy?: CommentSort;
  }>(),
);

export const toggleCommentLikeSuccess = createAction(
  '[Comments Public] Toggle Like Success',
  props<{
    newsId: string;
    response: ToggleCommentLikeResponse;
  }>(),
);

export const toggleCommentLikeFailure = createAction(
  '[Comments Public] Toggle Like Failure',
  props<{ error: ApiErrorResponse }>(),
);

// =====================================================
// SSR HYDRATION
// =====================================================

/**
 * Khôi phục bình luận SSR vào NgRx Store trên trình duyệt.
 * Không gọi API.
 */
export const hydratePublicComments = createAction(
  '[Comments Public] Hydrate',
  props<{
    newsId: string;
    comments: PublicComment[];
    error: ApiErrorResponse | null;
  }>(),
);
// =====================================================
// CLEAR
// =====================================================

export const clearComments = createAction(
  '[Comments Public] Clear',
);