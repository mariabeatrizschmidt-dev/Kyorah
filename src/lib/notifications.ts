import { getDb } from "@/lib/db";

export type NotificationCategory =
  | "account_security"
  | "credits_plans"
  | "platform"
  | "ai_processing"
  | "system";

export type NotificationInput = {
  userId: string;
  eventKey: string;
  category: NotificationCategory;
  title: string;
  body: string;
};

export async function createUserNotification(input: NotificationInput) {
  const db = getDb();
  const inserted = await db`
    INSERT INTO user_notifications (user_id, event_key, category, title, body)
    VALUES (
      ${input.userId},
      ${input.eventKey},
      ${input.category},
      ${input.title},
      ${input.body}
    )
    ON CONFLICT (user_id, event_key) DO NOTHING
    RETURNING id
  `;
  if (inserted[0]) return { id: String(inserted[0].id), created: true };

  const existing = await db`
    SELECT id
    FROM user_notifications
    WHERE user_id = ${input.userId} AND event_key = ${input.eventKey}
    LIMIT 1
  `;
  if (!existing[0]) throw new Error("NOTIFICATION_INSERT_NOT_CONFIRMED");
  return { id: String(existing[0].id), created: false };
}
