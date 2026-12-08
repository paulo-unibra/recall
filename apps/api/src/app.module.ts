import { Module } from '@nestjs/common';
import { RecallController } from './recall.controller';
import { Database } from './database';
import { MockProvider } from './telephony/mock-provider';

import { AuthService } from './auth/auth.service';
import { AuthController } from './auth/auth.controller';

import { AdminController } from './admin/admin.controller';

import { BillingController } from './billing/billing.controller';
import { AsaasWebhookController } from './billing/asaas-webhook.controller';
import { AsaasWebhookWorker } from './billing/asaas-webhook.worker';

@Module({
  controllers: [RecallController, AuthController, AdminController, BillingController, AsaasWebhookController],
  providers: [Database, MockProvider, AuthService, AsaasWebhookWorker],
})
export class AppModule {}
