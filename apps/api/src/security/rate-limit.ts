import type { IncomingMessage, ServerResponse } from 'node:http';

export type Rule = { name: string; match: (method: string, path: string) => boolean; limit: number; windowMs: number };

/**
 * Fixed-window, in-memory limiter keyed by rule and client IP. Suitable for a single instance;
 * use a shared store (e.g. Redis) before running several replicas.
 */
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  constructor(private readonly rules: Rule[], private readonly maxKeys = 50_000) {}

  /** Returns seconds to wait when blocked, or 0 when allowed. */
  check(method: string, path: string, client: string, now = Date.now()) {
    for (const rule of this.rules) {
      if (!rule.match(method, path)) continue;
      const key = rule.name + '|' + client;
      let entry = this.hits.get(key);
      if (!entry || entry.resetAt <= now) {
        if (!entry && this.hits.size >= this.maxKeys) this.sweep(now);
        entry = { count: 0, resetAt: now + rule.windowMs };
        this.hits.set(key, entry);
      }
      entry.count += 1;
      if (entry.count > rule.limit) return Math.ceil((entry.resetAt - now) / 1000);
    }
    return 0;
  }

  private sweep(now: number) {
    for (const [key, entry] of this.hits) if (entry.resetAt <= now) this.hits.delete(key);
    if (this.hits.size >= this.maxKeys) this.hits.clear();
  }

  middleware() {
    return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
      const path = req.url?.split('?')[0] || '';
      const wait = this.check(req.method || 'GET', path, clientAddress(req));
      if (!wait) return next();
      res.statusCode = 429;
      res.setHeader('Retry-After', String(wait));
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ message: 'Muitas tentativas. Aguarde e tente novamente.' }));
    };
  }
}

/** Behind Render's proxy the first X-Forwarded-For entry is the client; only trusted when TRUST_PROXY=1. */
function clientAddress(req: IncomingMessage) {
  if (process.env.TRUST_PROXY === '1') {
    const forwarded = req.headers['x-forwarded-for'];
    const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.socket.remoteAddress || 'unknown';
}

const minute = 60_000;
export const defaultRules: Rule[] = [
  { name: 'auth', match: (m, p) => m === 'POST' && /^\/api\/auth\/(login|register|password)$/.test(p), limit: 10, windowMs: 15 * minute },
  { name: 'write', match: (m, p) => m !== 'GET' && p.startsWith('/api/'), limit: 60, windowMs: minute },
  { name: 'api', match: (_m, p) => p.startsWith('/api/'), limit: 300, windowMs: minute },
];
