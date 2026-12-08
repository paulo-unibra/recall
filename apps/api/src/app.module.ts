import { Module } from '@nestjs/common';
import { RecallController } from './recall.controller';
import { Database } from './database';
import { MockProvider } from './telephony/mock-provider';

import { AuthService } from './auth/auth.service';
import { AuthController } from './auth/auth.controller';

import { AdminController } from './admin/admin.controller';

import { BillingController } from './billing/billing.controller';

@Module({
  controllers: [RecallController, AuthController, AdminController, BillingController],
  providers: [Database, MockProvider, AuthService],
})
export class AppModule {}
