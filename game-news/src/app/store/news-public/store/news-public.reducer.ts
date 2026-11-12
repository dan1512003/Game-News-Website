
import { createReducer, on } from '@ngrx/store';

import * as Actions from './news-public.actions';

import {
  NewsPublicState,
  initialNewsPublicState,
} from './news-public.state';

export const newsPublicFeatureKey = 'newsPublic';

export const newsPublicReducer = createReducer(
  initialNewsPublicState,

  // =====================================================
  // BREAKING NEWS
  // =====================================================

  on(Actions.loadBreakingNews, (state) => ({
    ...state,
    breakingNewsLoading: true,
    breakingNewsError: null,
    error: null,
  })),

  on(Actions.loadBreakingNewsSuccess, (state, { items }) => ({
    ...state,
    breakingNews: items,
    breakingNewsLoading: false,
    breakingNewsError: null,
  })),

  on(Actions.loadBreakingNewsFailure, (state, { error }) => ({
    ...state,
    breakingNewsLoading: false,
    breakingNewsError: error,
    error,
  })),

  // =====================================================
  // PUBLIC LISTING
  // =====================================================

  on(Actions.loadPublicListing, (state) => ({
    ...state,
    listingLoading: true,
    listingError: null,
    error: null,
  })),

  on(
    Actions.loadPublicListingSuccess,
    (state, { response }) => ({
      ...state,
      listing: response,
      listingLoading: false,
      listingError: null,
    }),
  ),

  on(
    Actions.loadPublicListingFailure,
    (state, { error }) => ({
      ...state,
      listingLoading: false,
      listingError: error,
      error,
    }),
  ),

  // =====================================================
  // PUBLIC SEARCH
  // =====================================================

  on(Actions.searchPublicNews, (state) => ({
    ...state,
    searchLoading: true,
    searchError: null,
    error: null,
  })),

  on(
    Actions.searchPublicNewsSuccess,
    (state, { response }) => ({
      ...state,
      searchResults: response,
      searchLoading: false,
      searchError: null,
    }),
  ),

  on(
    Actions.searchPublicNewsFailure,
    (state, { error }) => ({
      ...state,
      searchLoading: false,
      searchError: error,
      error,
    }),
  ),

  // =====================================================
  // TRENDING NEWS
  // =====================================================

  on(Actions.loadTrendingNews, (state) => ({
    ...state,
    trendingLoading: true,
    trendingError: null,
    error: null,
  })),

  on(Actions.loadTrendingNewsSuccess, (state, { items }) => ({
    ...state,
    trending: items,
    trendingLoading: false,
    trendingError: null,
  })),

  on(
    Actions.loadTrendingNewsFailure,
    (state, { error }) => ({
      ...state,
      trendingLoading: false,
      trendingError: error,
      error,
    }),
  ),

  // =====================================================
  // PUBLIC NEWS DETAIL
  // =====================================================

  on(Actions.loadPublicNewsDetail, (state) => ({
    ...state,
    detailLoading: true,
    selectedNews: null,
    detailError: null,
    error: null,
  })),

  on(
    Actions.loadPublicNewsDetailSuccess,
    (state, { item }) => ({
      ...state,
      selectedNews: item,
      detailLoading: false,
      detailError: null,
    }),
  ),

  on(
    Actions.loadPublicNewsDetailFailure,
    (state, { error }) => ({
      ...state,
      detailLoading: false,
      detailError: error,
      error,
    }),
  ),

  // =====================================================
  // RELATED NEWS
  // =====================================================

  on(Actions.loadRelatedNews, (state) => ({
    ...state,
    relatedLoading: true,
    relatedError: null,
    error: null,
  })),

  on(
    Actions.loadRelatedNewsSuccess,
    (state, { response }) => ({
      ...state,
      related: response,
      relatedLoading: false,
      relatedError: null,
    }),
  ),

  on(
    Actions.loadRelatedNewsFailure,
    (state, { error }) => ({
      ...state,
      relatedLoading: false,
      relatedError: error,
      error,
    }),
  ),

  // =====================================================
  // CLEAR PUBLIC NEWS DETAIL
  // =====================================================

  on(Actions.clearPublicNewsDetail, (state) => ({
    ...state,

    selectedNews: null,
    detailLoading: false,
    detailError: null,

    related: null,
    relatedLoading: false,
    relatedError: null,
  })),

 
// SSR HYDRATION
// =====================================================

on(
  Actions.hydratePublicNewsDetail,
  (
    state,
    {
      item,
      related,
      detailError,
      relatedError,
    },
  ) => ({
    ...state,

    selectedNews: item,
    detailLoading: false,
    detailError,

    related,
    relatedLoading: false,
    relatedError,

    error: detailError ?? relatedError,
  }),
),
);
