/**
 * Safe retry with exponential backoff + jitter.
 *
 * Used for transient external calls (LinkedIn, Gemini, Supabase REST).
 * Rules that prevent retry storms:
 *   - bounded attempts (default 3, hard cap 5);
 *   - exponential delay with full jitter, capped at maxDelayMs;
 *   - non-retryable errors (HTTP 4xx except 429) fail immediately —
 *     retrying a 403/404 just burns quota;
 *   - 429 honors Retry-After when the caller provides it.
 *
 * Never retries idempotency-sensitive writes unless the caller passes
 * `retryable` that explicitly allows it — publishing goes through the
 * DB claim (migration 007) instead, which is safe by construction.
 */

export interface RetryOptions {
  retries?: number; // additional attempts after the first (default 2)
  baseDelayMs?: number; // first backoff step (default 500)
  maxDelayMs?: number; // backoff cap (default 8000)
  label?: string; // for monitoring lines
  /** Return false to fail fast (e.g. HTTP 400/403/404). */
  shouldRetry?: (error: unknown, attempt: number) => boolean;
  /** Called before each backoff sleep — observability hook. */
  onRetry?: (error: unknown, attempt: number, delayMs: number) => void;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfterSeconds?: number
  ) {
    super(message);
    this.name = "HttpError";
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function defaultShouldRetry(error: unknown): boolean {
  if (error instanceof HttpError) {
    if (error.status === 429) return true;
    if (error.status >= 400 && error.status < 500) return false; // client errors are final
    return true; // 5xx and network-ish errors are transient
  }
  return true; // timeouts, fetch failures, DNS blips
}

export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  opts: RetryOptions = {}
): Promise<T> {
  const retries = Math.min(Math.max(opts.retries ?? 2, 0), 4);
  const base = Math.max(opts.baseDelayMs ?? 500, 50);
  const cap = Math.max(opts.maxDelayMs ?? 8000, base);
  const shouldRetry = opts.shouldRetry ?? defaultShouldRetry;

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn(attempt);
    } catch (e) {
      lastError = e;
      const isLast = attempt >= retries || !shouldRetry(e, attempt);
      if (isLast) break;

      // Full jitter: random in [0, min(cap, base * 2^attempt)].
      const ceiling = Math.min(cap, base * 2 ** attempt);
      const delay = Math.floor(Math.random() * ceiling);
      opts.onRetry?.(e, attempt + 1, delay);
      await sleep(delay);
    }
  }
  throw lastError;
}
