import type { NextFunction, Request, Response } from 'express';

/** An error with its own HTTP status, e.g. 403 when Fiscal data is missing. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

/** The HTTP status for a thrown error: its own, else the given default. */
export function errorStatusOf(e: unknown, fallback: number): number {
  return e instanceof HttpError ? e.status : fallback;
}

// Small wrapper for this plugin's JSON API handlers: { data } on success,
// { error: { status, message } } on failure.
export function apiHandler(
  work: (request: Request) => Promise<unknown>,
  errorStatus = 400
) {
  return async (request: Request, response: Response, _next: NextFunction) => {
    try {
      const data = await work(request);
      response.status(200);
      response.json({ data: data ?? { success: true } });
    } catch (e) {
      const status = errorStatusOf(e, errorStatus);
      response.status(status);
      response.json({
        error: { status, message: e instanceof Error ? e.message : String(e) }
      });
    }
  };
}

export function requireYear(value: unknown): number {
  const year = parseInt(String(value ?? ''), 10);
  if (!(year >= 2000 && year <= 2100)) {
    throw new Error('A valid year is required');
  }
  return year;
}
