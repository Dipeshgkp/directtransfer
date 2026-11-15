interface AttemptRecord {
  failures: number;
  firstAttemptTime: number;
  lockedUntil: number;
}

export class RateLimiter {
  private attempts: Map<string, AttemptRecord> = new Map();
  private readonly maxFailures: number;
  private readonly windowMs: number;
  private readonly lockoutMs: number;

  constructor(maxFailures = 5, windowMs = 60 * 1000, lockoutMs = 60 * 1000) {
    this.maxFailures = maxFailures;
    this.windowMs = windowMs;
    this.lockoutMs = lockoutMs;

    // Periodic cleanup of stale rate-limit records every 2 minutes
    setInterval(() => this.cleanup(), 2 * 60 * 1000);
  }

  public isBlocked(key: string): { blocked: boolean; retryAfterSec?: number } {
    const record = this.attempts.get(key);
    if (!record) return { blocked: false };

    const now = Date.now();
    if (record.lockedUntil > now) {
      const retryAfterSec = Math.ceil((record.lockedUntil - now) / 1000);
      return { blocked: true, retryAfterSec };
    }

    return { blocked: false };
  }

  public recordFailure(key: string): { blocked: boolean; remainingAttempts: number; retryAfterSec?: number } {
    const now = Date.now();
    let record = this.attempts.get(key);

    if (!record || now - record.firstAttemptTime > this.windowMs) {
      record = {
        failures: 1,
        firstAttemptTime: now,
        lockedUntil: 0,
      };
      this.attempts.set(key, record);
      return { blocked: false, remainingAttempts: this.maxFailures - 1 };
    }

    record.failures += 1;

    if (record.failures >= this.maxFailures) {
      record.lockedUntil = now + this.lockoutMs;
      const retryAfterSec = Math.ceil(this.lockoutMs / 1000);
      return { blocked: true, remainingAttempts: 0, retryAfterSec };
    }

    return {
      blocked: false,
      remainingAttempts: this.maxFailures - record.failures,
    };
  }

  public reset(key: string): void {
    this.attempts.delete(key);
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [key, record] of this.attempts.entries()) {
      if (now - record.firstAttemptTime > this.windowMs && record.lockedUntil < now) {
        this.attempts.delete(key);
      }
    }
  }
}
