import type { ChatActivity } from "@/components/thinking-indicator";

export function upsertActivity(activities: ChatActivity[], activity: ChatActivity): ChatActivity[];
export function cancelActiveActivities(activities: ChatActivity[]): ChatActivity[];
