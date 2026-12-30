import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AI_MODEL, aiModelProvider } from './ai-model.provider';

/** Shares the configured model without loading the assistant's chat services. */
@Module({
  imports: [ConfigModule],
  providers: [aiModelProvider],
  exports: [AI_MODEL],
})
export class AiModelModule {}
