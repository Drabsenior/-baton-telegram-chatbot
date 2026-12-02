import { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ChatService } from '../src/chat/chat.service';
import { MemoryLessonStore } from '../src/learn/lessons';
import { FakeEmbedder } from '../src/matcher/embedder';
import { Matcher } from '../src/matcher/matcher';
import { configure } from '../src/setup';
import { CLOCK, LESSONS, MATCHER } from '../src/tokens';

describe('Chat API', () => {
  let app: INestApplication<App>;
  const base = '/api/businesses/bluebird-cafe';

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MATCHER)
      .useValue(new Matcher(new FakeEmbedder()))
      .overrideProvider(CLOCK)
      .useValue({ now: () => new Date('2026-12-02T10:00:00Z') })
      .overrideProvider(LESSONS)
      .useValue(new MemoryLessonStore())
      .compile();
    app = moduleRef.createNestApplication();
    configure(app);
    await app.init();
  });

  afterEach(() => app.close());

  const start = async () => (await request(app.getHttpServer()).post(`${base}/conversations`).expect(201)).body;

  it('opens a chat with a greeting and buttons', async () => {
    const body = await start();
    expect(body.conversationId).toEqual(expect.any(String));
    expect(body.reply.text).toContain('Welcome to Bluebird Café');
    expect(body.reply.options).toHaveLength(4);
  });

  it('answers a message, without debug scores unless asked', async () => {
    const { conversationId } = await start();
    const url = `${base}/conversations/${conversationId}/messages`;
    const plain = await request(app.getHttpServer()).post(url).send({ text: 'do you deliver to camden' }).expect(200);
    expect(plain.body.reply).toMatchObject({ type: 'answer', questionId: 'delivery' });
    expect(plain.body.waiting).toBeUndefined();
    expect(plain.body.reply.scores).toBeUndefined();

    const debug = await request(app.getHttpServer()).post(`${url}?debug=1`).send({ text: 'do you deliver to camden' }).expect(200);
    expect(debug.body.reply.scores.length).toBeGreaterThan(0);
  });

  it('says nothing back to a goodbye after its own goodbye', async () => {
    const { conversationId } = await start();
    const url = `${base}/conversations/${conversationId}/messages`;
    const first = await request(app.getHttpServer()).post(url).send({ text: 'bye' }).expect(200);
    expect(first.body.reply.text).toBe('Thanks for stopping by. Have a lovely day! 👋');
    const again = await request(app.getHttpServer()).post(url).send({ text: 'bye!' }).expect(200);
    expect(again.body).toEqual({ quiet: true });
  });

  it('answers a tapped button', async () => {
    const { conversationId } = await start();
    const res = await request(app.getHttpServer())
      .post(`${base}/conversations/${conversationId}/choices`)
      .send({ questionId: 'menu' })
      .expect(200);
    expect(res.body.reply.text).toMatch(/^Here's our menu:\n• Espresso: £2.40/);
  });

  it('logs what it could not answer, for the owner', async () => {
    const { conversationId } = await start();
    await request(app.getHttpServer())
      .post(`${base}/conversations/${conversationId}/messages`)
      .send({ text: 'is the meat halal?' })
      .expect(200);
    const res = await request(app.getHttpServer()).get(`${base}/unanswered`).expect(200);
    expect(res.body.data).toEqual([
      expect.objectContaining({ conversationId, text: 'is the meat halal?', reason: 'no_answer_yet', questionId: 'halal' }),
    ]);
  });

  it('rejects bad input', async () => {
    const { conversationId } = await start();
    const url = `${base}/conversations/${conversationId}`;
    await request(app.getHttpServer()).post(`${url}/messages`).send({ text: '   ' }).expect(400);
    await request(app.getHttpServer()).post(`${url}/messages`).send({ text: 'x'.repeat(2001) }).expect(400);
    await request(app.getHttpServer()).post(`${url}/choices`).send({ questionId: 'nope' }).expect(400);
    await request(app.getHttpServer()).post(`${base}/conversations/missing/messages`).send({ text: 'hi' }).expect(404);
    await request(app.getHttpServer()).post('/api/businesses/nobody/conversations').expect(404);
  });

  it("keeps each business's chats apart", async () => {
    const { conversationId } = await start();
    await request(app.getHttpServer())
      .post(`/api/businesses/abenezer/conversations/${conversationId}/messages`)
      .send({ text: 'hi' })
      .expect(404);
  });

  it('lists what the visitor sees, in order, from any point', async () => {
    const { conversationId } = await start();
    const url = `${base}/conversations/${conversationId}`;
    await request(app.getHttpServer()).post(`${url}/messages`).send({ text: 'how much is a latte' }).expect(200);
    const all = (await request(app.getHttpServer()).get(`${url}/events`).expect(200)).body.data;
    expect(all.map((e: { id: number; from: string }) => `${e.id}:${e.from}`)).toEqual(['1:bot', '2:visitor', '3:bot']);
    const later = (await request(app.getHttpServer()).get(`${url}/events?after=2`).expect(200)).body.data;
    expect(later).toEqual([expect.objectContaining({ id: 3, text: 'Latte: £3.40' })]);
  });

  it('waits for the person while someone has taken over', async () => {
    const { conversationId } = await start();
    const chat = app.get(ChatService);
    chat.takeOver(conversationId, 'Sam');
    const url = `${base}/conversations/${conversationId}`;
    const res = await request(app.getHttpServer()).post(`${url}/messages`).send({ text: 'is anyone there?' }).expect(200);
    expect(res.body).toEqual({ waiting: true });
    chat.ownerSays(conversationId, 'Sam', 'Hi, Sam here!');
    const events = (await request(app.getHttpServer()).get(`${url}/events?after=1`).expect(200)).body.data;
    expect(events.map((e: { from: string; text: string }) => `${e.from}: ${e.text}`)).toEqual([
      'system: Sam joined the chat 👋',
      'visitor: is anyone there?',
      'owner: Hi, Sam here!',
    ]);
  });

  it('streams events live, after replaying the ones before', async () => {
    await app.listen(0);
    const { conversationId } = await start();
    const address = (app.getHttpServer() as unknown as Server).address() as AddressInfo;
    const controller = new AbortController();
    const res = await fetch(`http://127.0.0.1:${address.port}${base}/conversations/${conversationId}/stream`, {
      signal: controller.signal,
    });
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = '';
    const readUntil = async (needle: string) => {
      while (!text.includes(needle)) text += decoder.decode((await reader.read()).value);
    };
    await readUntil('Welcome to Bluebird'); // replayed greeting
    app.get(ChatService).takeOver(conversationId, 'Sam');
    await readUntil('Sam joined the chat'); // live
    expect(text).toMatch(/^id: 1\n/m);
    controller.abort();
  });

  it('serves the widget and the demo page', async () => {
    const widget = await request(app.getHttpServer()).get('/widget.js').expect(200);
    expect(widget.headers['content-type']).toContain('application/javascript');
    expect(widget.text).toContain('Baton chat widget');
    const page = await request(app.getHttpServer()).get('/').expect(200);
    expect(page.text).toContain('<title>Baton demo</title>');
  });
});
