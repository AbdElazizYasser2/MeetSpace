export function eventTime(event: { createdAt?: bigint | number }): Date {
  const seconds = Number(event.createdAt ?? 0);

  return seconds > 0 ? new Date(seconds * 1000) : new Date();
}
