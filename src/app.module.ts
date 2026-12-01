import { Module } from '@nestjs/common';
import { BusinessesService } from './business/businesses.service';
import { ChatController } from './chat/chat.controller';
import { ChatService } from './chat/chat.service';
import { FakeEmbedder, LocalEmbedder } from './matcher/embedder';
import { Matcher } from './matcher/matcher';
import { CLOCK, Clock, MATCHER } from './tokens';

@Module({
  controllers: [ChatController],
  providers: [
    BusinessesService,
    ChatService,
    { provide: CLOCK, useValue: { now: () => new Date() } satisfies Clock },
    {
      provide: MATCHER,
      useFactory: () => new Matcher(process.env.BATON_EMBEDDER === 'fake' ? new FakeEmbedder() : new LocalEmbedder()),
    },
  ],
})
export class AppModule {}
