interface BucketEntry {
  timestamps: number[];
}

const globalForRateLimit = globalThis as unknown as {
  __eamodaRateBuckets?: Map<string, BucketEntry>;
};

function getBuckets(): Map<string, BucketEntry> {
  if (!globalForRateLimit.__eamodaRateBuckets) {
    globalForRateLimit.__eamodaRateBuckets = new Map();
  }
  return globalForRateLimit.__eamodaRateBuckets;
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || 'unknown';
  }
  return request.headers.get('x-real-ip') || 'unknown';
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const buckets = getBuckets();
  const now = Date.now();
  const cutoff = now - windowMs;

  const entry = buckets.get(key) ?? { timestamps: [] };
  const recent = entry.timestamps.filter((t) => t > cutoff);

  if (recent.length >= limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, { timestamps: recent });
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  recent.push(now);
  buckets.set(key, { timestamps: recent });
  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    retryAfterSeconds: 0,
  };
}
