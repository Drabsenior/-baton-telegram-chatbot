import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  MessageEvent,
  Param,
  Post,
  Query,
  Sse,
} from '@nestjs/common';
import { Observable, interval, map, merge } from 'rxjs';
import { ChatService } from './chat.service';

/** Long enough for a detailed question or a project brief. */
const MAX_LENGTH = 2000;

function field(body: unknown, name: string, max = MAX_LENGTH): string {
  const value = (body as Record<string, unknown> | undefined)?.[name];
  if (typeof value !== 'string' || !value.trim()) throw new BadRequestException(`${name} is required.`);
  if (value.length > max) throw new BadRequestException(`${name} can be at most ${max} characters.`);
  return value.trim();
}

function position(...values: Array<string | undefined>): number {
  for (const v of values) {
    const n = Number(v);
    if (v !== undefined && Number.isInteger(n) && n >= 0) return n;
  }
  return 0;
}

@Controller('businesses/:businessId')
export class ChatController {
  constructor(@Inject(ChatService) private readonly chat: ChatService) {}

  /** Opens a chat: a greeting and a few question buttons. */
  @Post('conversations')
  start(@Param('businessId') businessId: string) {
    return this.chat.start(businessId);
  }

  /** A visitor's message. The reply comes back here, or `waiting: true` while a person handles the chat. */
  @Post('conversations/:conversationId/messages')
  @HttpCode(200)
  send(
    @Param('businessId') businessId: string,
    @Param('conversationId') conversationId: string,
    @Body() body: unknown,
    @Query('debug') debug?: string,
  ) {
    return this.chat.send(businessId, conversationId, field(body, 'text'), debug === '1');
  }

  /** A tapped button: a "Did you mean" choice or a suggested question. */
  @Post('conversations/:conversationId/choices')
  @HttpCode(200)
  choose(
    @Param('businessId') businessId: string,
    @Param('conversationId') conversationId: string,
    @Body() body: unknown,
  ) {
    return this.chat.choose(businessId, conversationId, field(body, 'questionId', 100));
  }

  /** Everything the visitor sees after event `after`, for clients that poll. */
  @Get('conversations/:conversationId/events')
  events(
    @Param('businessId') businessId: string,
    @Param('conversationId') conversationId: string,
    @Query('after') after?: string,
  ) {
    return { data: this.chat.events(businessId, conversationId, position(after)) };
  }

  /** The same, live (Server-Sent Events). Resumes from `Last-Event-ID` or `?after=`. */
  @Sse('conversations/:conversationId/stream')
  stream(
    @Param('businessId') businessId: string,
    @Param('conversationId') conversationId: string,
    @Query('after') after?: string,
    @Headers('last-event-id') lastEventId?: string,
  ): Observable<MessageEvent> {
    const events = this.chat.stream(businessId, conversationId, position(lastEventId, after));
    // A named ping every 25 s keeps proxies from closing a quiet connection.
    const pings = interval(25_000).pipe(map((): MessageEvent => ({ type: 'ping', data: '' })));
    return merge(events.pipe(map((e): MessageEvent => ({ id: String(e.id), data: e }))), pings);
  }

  /** Questions the bot couldn't answer. Owner-only once sign-in lands. */
  @Get('unanswered')
  unanswered(@Param('businessId') businessId: string) {
    return { data: this.chat.unansweredFor(businessId) };
  }
}
