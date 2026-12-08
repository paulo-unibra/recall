import { createHash, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException, Body, Controller, Header, Headers, HttpCode,
  Inject, Post, ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { Database } from '../database';
import { sandboxPaymentId, sandboxWebhookToken } from './asaas';

export const ASAAS_WEBHOOK_ROUTE = 'webhooks/asaas';

const paymentEvents = new Set([
  'PAYMENT_CREATED',
  'PAYMENT_CONFIRMED',
  'PAYMENT_RECEIVED',
  'PAYMENT_OVERDUE',
  'PAYMENT_REFUNDED',
  'PAYMENT_DELETED',
  'PAYMENT_RESTORED',
  'PAYMENT_RECEIVED_IN_CASH_UNDONE',
]);

type WebhookBody = { id?: unknown; event?: unknown; payment?: { id?: unknown } };

@Controller(ASAAS_WEBHOOK_ROUTE)
export class AsaasWebhookController {
  constructor(@Inject(Database) private readonly db: Database) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async receive(@Headers('asaas-access-token') token: string | undefined, @Body() body: WebhookBody | undefined) {
    const expected = sandboxWebhookToken();
    if (!expected) throw new ServiceUnavailableException('Webhook Sandbox indisponível.');

    const digest = (value: string) => createHash('sha256').update(value).digest();
    if (typeof token !== 'string' || token.length > 255 || !timingSafeEqual(digest(token), digest(expected))) {
      throw new UnauthorizedException('Token de webhook inválido.');
    }

    if (typeof body?.event !== 'string') throw new BadRequestException('Evento inválido.');
    if (!paymentEvents.has(body.event)) return { ok: true };

    const paymentId = body.payment?.id;
    if (typeof body.id !== 'string' || !/^evt_[A-Za-z0-9_&-]{1,251}$/.test(body.id) ||
        typeof paymentId !== 'string' || !sandboxPaymentId.test(paymentId)) {
      throw new BadRequestException('Evento de cobrança inválido.');
    }

    await this.db.asaasWebhookEvent.createMany({
      data: { id: body.id, paymentId },
      skipDuplicates: true,
    });
    return { ok: true };
  }
}
