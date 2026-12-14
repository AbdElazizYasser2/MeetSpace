import { randomInt } from 'node:crypto';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

function chunk(length: number): string {
  let value = '';

  for (let i = 0; i < length; i++) {
    value += LETTERS[randomInt(LETTERS.length)];
  }

  return value;
}

export function generateMeetingCode(): string {
  return `${chunk(3)}-${chunk(4)}-${chunk(3)}`;
}
