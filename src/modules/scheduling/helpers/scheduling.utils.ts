export function toSubject(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').slice(0, 200);
}
