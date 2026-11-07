
import { ApiErrorResponse } from '../../../shared/models/auth/auth.model';

import {
  PublicNewsDetail,
  PublicNewsListItem,
  PublicNewsListResponse,
  PublicNewsRelatedResponse,
} from '../models/news-public.model';

export interface NewsPublicState {
  breakingNews: PublicNewsListItem[];
  breakingNewsLoading: boolean;
  breakingNewsError: ApiErrorResponse | null;

  listing: PublicNewsListResponse<PublicNewsListItem> | null;
  listingLoading: boolean;
  listingError: ApiErrorResponse | null;

  searchResults: PublicNewsListResponse<PublicNewsListItem> | null;
  searchLoading: boolean;
  searchError: ApiErrorResponse | null;

  trending: PublicNewsListItem[];
  trendingLoading: boolean;
  trendingError: ApiErrorResponse | null;

  selectedNews: PublicNewsDetail | null;
  detailLoading: boolean;
  detailError: ApiErrorResponse | null;

  related: PublicNewsRelatedResponse | null;
  relatedLoading: boolean;
  relatedError: ApiErrorResponse | null;


  error: ApiErrorResponse | null;
}

export const initialNewsPublicState: NewsPublicState = {
  breakingNews: [],
  breakingNewsLoading: false,
  breakingNewsError: null,

  listing: null,
  listingLoading: false,
  listingError: null,

  searchResults: null,
  searchLoading: false,
  searchError: null,

  trending: [],
  trendingLoading: false,
  trendingError: null,

  selectedNews: null,
  detailLoading: false,
  detailError: null,

  related: null,
  relatedLoading: false,
  relatedError: null,

  error: null,
};
