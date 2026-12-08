export interface PaginationMeta {
  total: number;
  limit: number;
  page: number;
  total_pages: number;
  has_next: boolean;
  has_previous: boolean;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message: string;
  meta: PaginationMeta;
}

export interface NotificationQueueMessage {
  request_id: string;
  correlation_id: string;
  notification_id: string;
  user_id: string;
  channel: "email" | "push";
  template_id: string;
  locale: string;
  recipient: {
    email?: string;
    push_token?: string;
  };
  variables: Record<string, string | number | boolean>;
  retry_count: number;
  created_at: string;
}

export function buildPaginationMeta(total = 0, limit = 20, page = 1): PaginationMeta {
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  return {
    total,
    limit,
    page,
    total_pages: totalPages,
    has_next: page < totalPages,
    has_previous: page > 1,
  };
}

export function okResponse<T>(
  data: T,
  message = "Success",
  meta: PaginationMeta = buildPaginationMeta(1, 20, 1)
): ApiResponse<T> {
  return {
    success: true,
    data,
    error: undefined,
    message,
    meta,
  };
}

export function failResponse(
  message: string,
  error: string,
  meta: PaginationMeta = buildPaginationMeta(0, 20, 1)
): ApiResponse<null> {
  return {
    success: false,
    data: null,
    error,
    message,
    meta,
  };
}