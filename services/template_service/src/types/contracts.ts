export interface PaginationMeta {
  total: number;
  limit: number;
  page: number;
  total_pages: number;
  has_next: boolean;
  has_previous: boolean;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T | null;
  error: string | null;
  message: string;
  meta: PaginationMeta;
}

export function okEnvelope<T>(
  data: T,
  message: string,
  meta: PaginationMeta = {
    total: Array.isArray(data) ? data.length : 1,
    limit: 20,
    page: 1,
    total_pages: 1,
    has_next: false,
    has_previous: false,
  }
): ApiEnvelope<T> {
  return { success: true, data, error: null, message, meta };
}

export function errEnvelope(
  error: string,
  message: string,
  meta: PaginationMeta = {
    total: 0,
    limit: 20,
    page: 1,
    total_pages: 0,
    has_next: false,
    has_previous: false,
  }
): ApiEnvelope<null> {
  return { success: false, data: null, error, message, meta };
}
