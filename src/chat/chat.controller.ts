import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ChatService } from './chat.service';

const MAX_LENGTH = 500;

function field(body: unknown, name: string, max = MAX_LENGTH): string {
  const value = (body as Record<string, unknown> | undefined)?.[name];
  if (typeof value !== 'string' || !value.trim()) throw new BadRequestException(`${name} is required.`);
  if (value.length > max) throw new BadRequestException(`${name} can be at most ${max} characters.`);
  return value.trim();
}

@Controller('businesses/:businessId')
export class ChatController {
  constructor(@Inject(ChatService) private readonly chat: ChatService) {}

  /** Opens a chat: a greeting and a few question buttons. */
  @Post('conversations')
  start(@Param('businessId') businessId: string) {
    return this.chat.start(businessId);
  }

  /** A visitor's message. `?debug=1` adds the match scores. */
  @Post('conversations/:conversationId/messages')
  @HttpCode(200)
  async send(
    @Param('businessId') businessId: string,
    @Param('conversationId') conversationId: string,
    @Body() body: unknown,
    @Query('debug') debug?: string,
  ) {
    const reply = await this.chat.send(businessId, conversationId, field(body, 'text'), debug === '1');
    return { reply };
  }

  /** A tapped button: a "Did you mean" choice or a suggested question. */
  @Post('conversations/:conversationId/choices')
  @HttpCode(200)
  async choose(
    @Param('businessId') businessId: string,
    @Param('conversationId') conversationId: string,
    @Body() body: unknown,
  ) {
    const reply = await this.chat.choose(businessId, conversationId, field(body, 'questionId', 100));
    return { reply };
  }

  /** Questions the bot couldn't answer. Owner-only once Telegram sign-in lands. */
  @Get('unanswered')
  unanswered(@Param('businessId') businessId: string) {
    return { data: this.chat.unansweredFor(businessId) };
  }
}
