import { Global, Module } from '@nestjs/common';
import { OutboxPublisher } from './outbox.publisher';
import { OutboxProcessor } from './outbox.processor';

@Global()
@Module({
  providers: [OutboxPublisher, OutboxProcessor],
  exports: [OutboxPublisher, OutboxProcessor],
})
export class OutboxModule {}