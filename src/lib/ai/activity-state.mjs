export function upsertActivity(activities, activity) {
  const index = activities.findIndex((item) =>
    item.id === activity.id && item.toolId === activity.toolId
  );
  if (index < 0) {
    return [...activities, { ...activity, history: [activity.status] }];
  }
  const next = [...activities];
  next[index] = {
    ...activity,
    history: [...next[index].history, activity.status],
  };
  return next;
}

export function cancelActiveActivities(activities) {
  return activities.map((activity) =>
    activity.status === "running" || activity.status === "validating"
      ? { ...activity, status: "cancelled", history: [...activity.history, "cancelled"] }
      : activity
  );
}
