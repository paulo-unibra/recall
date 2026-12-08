import { Module } from '@nestjs/common';
import { RecallController } from './recall.controller';
import { Database } from './database';
import { MockProvider } from './telephony/mock-provider';

@Module({
  controllers: [RecallController],
  providers: [Database, MockProvider],
})
export class AppModule {}
