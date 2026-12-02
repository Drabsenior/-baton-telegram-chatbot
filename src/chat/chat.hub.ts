import { Injectable } from '@nestjs/common';
import { Observable, Subject, filter, map } from 'rxjs';
import { ChatEvent, HubEvent } from './types';

/**
 * In-process pub/sub between chats and whatever watches them:
 * `events$` for Telegram, `visitor$` for each visitor's live stream.
 */
@Injectable()
export class ChatHub {
  private readonly hub = new Subject<HubEvent>();
  private readonly visitor = new Subject<{ conversationId: string; event: ChatEvent }>();

  readonly events$: Observable<HubEvent> = this.hub.asObservable();

  emit(event: HubEvent): void {
    this.hub.next(event);
  }

  publish(conversationId: string, event: ChatEvent): void {
    this.visitor.next({ conversationId, event });
  }

  /** Live events for one conversation. */
  visitor$(conversationId: string): Observable<ChatEvent> {
    return this.visitor.pipe(
      filter((v) => v.conversationId === conversationId),
      map((v) => v.event),
    );
  }
}
