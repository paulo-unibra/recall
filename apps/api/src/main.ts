import 'reflect-metadata';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  const host = process.env.HOST || '127.0.0.1';
  if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
    const key = process.env.PREVIEW_ACCESS_KEY || '';
    if (key.length < 32) throw new Error('PREVIEW_ACCESS_KEY de pelo menos 32 caracteres é obrigatória para a prévia remota.');
    const digest = (value: string) => createHash('sha256').update(value).digest();
    const expected = digest(key);
    app.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
      res.setHeader('Cache-Control', 'no-store');
      if (req.method === 'GET' && req.url?.split('?')[0] === '/api/health') return next();
      const candidate = req.headers['x-preview-key'];
      if (typeof candidate === 'string' && timingSafeEqual(expected, digest(candidate))) return next();
      res.statusCode = 403;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ message: 'Prévia privada.' }));
    });
  }
  await app.listen(Number(process.env.PORT || 3333), host);
}
bootstrap().catch(error => { console.error(error); process.exit(1); });
