export function formatWhen(date: Date, timeZone: string): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'full',
      timeStyle: 'short',
      timeZone,
    }).format(date);

    return `${formatted} (${timeZone})`;
  } catch {
    return `${date.toISOString()} (UTC)`;
  }
}
