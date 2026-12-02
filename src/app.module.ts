import { Module } from '@nestjs/common';
import { resolve } from 'node:path';
import { BusinessesService } from './business/businesses.service';
import { ChatController } from './chat/chat.controller';
import { ChatHub } from './chat/chat.hub';
import { ChatService } from './chat/chat.service';
import { FileLessonStore } from './learn/lessons';
import { Teacher } from './learn/teacher';
import { FakeEmbedder, LocalEmbedder } from './matcher/embedder';
import { Matcher } from './matcher/matcher';
import { TelegramClient } from './telegram/client';
import { TelegramPoller } from './telegram/poller';
import { TelegramRelay } from './telegram/relay';
import { CLOCK, Clock, LESSONS, MATCHER, TELEGRAM } from './tokens';
import { WebController } from './web/web.controller';

@Module({
  controllers: [ChatController, WebController],
  providers: [
    BusinessesService,
    ChatHub,
    ChatService,
    Teacher,
    TelegramRelay,
    TelegramPoller,
    { provide: CLOCK, useValue: { now: () => new Date() } satisfies Clock },
    // Answers taught from Telegram, one file per business. Kept out of git: they include what clients asked.
    { provide: LESSONS, useFactory: () => new FileLessonStore(resolve(process.env.BATON_DATA_DIR ?? 'data', 'lessons')) },
    {
      provide: MATCHER,
      useFactory: () => new Matcher(process.env.BATON_EMBEDDER === 'fake' ? new FakeEmbedder() : new LocalEmbedder()),
    },
    {
      provide: TELEGRAM,
      useFactory: () => (process.env.TELEGRAM_BOT_TOKEN ? new TelegramClient(process.env.TELEGRAM_BOT_TOKEN) : null),
    },
  ],
})
export class AppModule {}
