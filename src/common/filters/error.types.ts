export interface ErrorDetail {
  field: string | null;
  messages: string[];
}

export interface NormalizedError {
  status: number;
  code: string;
  message: string;
  details?: ErrorDetail[];
  cause?: unknown;
}

export const MAX_DETAILS = 50;
