export type NotificationStatus = "queued" | "retrying" | "delivered" | "failed";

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
  last_error?: string;
}

export interface NotificationStatusRecord {
  notification_id: string;
  request_id: string;
  correlation_id: string;
  user_id: string;
  channel: "email" | "push";
  status: NotificationStatus;
  retry_count?: number;
  error?: string;
  updated_at: string;
}
