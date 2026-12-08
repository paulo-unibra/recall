import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { NestFactory } from '@nestjs/core';
import { diagnoseSandbox, sandboxConfig } from './billing/asaas';
import { ASAAS_WEBHOOK_ROUTE } from './billing/asaas-webhook.controller';
import { PUBLIC_PLANS_ROUTE } from './billing/catalog.controller';
import { AppModule } from './app.module';
import { serverConfig } from './server-config';
import { RateLimiter, defaultRules } from './security/rate-limit';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  const { host, requiresPreviewKey, minimumPasswordLength } = serverConfig();
  const limiter = new RateLimiter(defaultRules);
  const limit = limiter.middleware();
  app.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
    // The Asaas webhook is authenticated by token and retried by Asaas; never throttle it.
    if (req.url?.split('?')[0] === '/api/' + ASAAS_WEBHOOK_ROUTE) return next();
    limit(req, res, next);
  });
  const assets: Record<string, { file: string; type: string }> = {
    '/app': { file: 'index.html', type: 'text/html; charset=utf-8' },
    '/app/': { file: 'index.html', type: 'text/html; charset=utf-8' },
    '/app/style.css': { file: 'style.css', type: 'text/css; charset=utf-8' },
    '/app/client.js': { file: 'client.js', type: 'text/javascript; charset=utf-8' },
    '/app/manrope.woff2': { file: '../../../docs/assets/manrope-latin.woff2', type: 'font/woff2' },
  };
  app.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = req.url?.split('?')[0] || '';
    const asset = Object.prototype.hasOwnProperty.call(assets, path) ? assets[path] : undefined;
    if (req.method !== 'GET' || !asset) return next();
    res.setHeader('Content-Type', asset.type);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    const content = readFileSync(join(__dirname, '../public', asset.file));
    if (asset.file === 'index.html') {
      const html = content.toString('utf8')
        .replace('__PREVIEW_KEY_REQUIRED__', String(requiresPreviewKey))
        .replaceAll('__MIN_PASSWORD_LENGTH__', String(minimumPasswordLength));
      res.end(html);
      return;
    }
    res.end(content);
  });
  if (requiresPreviewKey) {
    const key = process.env.PREVIEW_ACCESS_KEY || '';
    if (key.length < 32) throw new Error('PREVIEW_ACCESS_KEY de pelo menos 32 caracteres é obrigatória para a prévia remota.');
    const digest = (value: string) => createHash('sha256').update(value).digest();
    const expected = digest(key);
    app.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
      res.setHeader('Cache-Control', 'no-store');
      const path = req.url?.split('?')[0];
      if (req.method === 'GET' && path === '/api/health') return next();
      if (req.method === 'GET' && path === '/api/' + PUBLIC_PLANS_ROUTE) return next();
      if (req.method === 'POST' && path === '/api/' + ASAAS_WEBHOOK_ROUTE) return next();
      const candidate = req.headers['x-preview-key'];
      if (typeof candidate === 'string' && timingSafeEqual(expected, digest(candidate))) return next();
      res.statusCode = 403;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ message: 'Prévia privada.' }));
    });
  }
  await app.listen(Number(process.env.PORT || 3333), host);
  if(sandboxConfig()) void diagnoseSandbox().then(result=>console.info('Asaas Sandbox startup diagnostic: '+(result.notificationsDisabled?'connected_notifications_disabled':'connected_notifications_enabled'))).catch(()=>console.warn('Asaas Sandbox startup diagnostic: failed'));
}
bootstrap().catch(error => { console.error(error); process.exit(1); });
