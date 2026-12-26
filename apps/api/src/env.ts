export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  READ_LIMITER: RateLimit;
  WRITE_LIMITER: RateLimit;
  SESSION_LIMITER: RateLimit;
  SESSION_TTL_HOURS: number;
  DAILY_WRITE_BUDGET: number;
}
