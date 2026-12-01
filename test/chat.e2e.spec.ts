import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { FakeEmbedder } from '../src/matcher/embedder';
import { Matcher } from '../src/matcher/matcher';
import { CLOCK, MATCHER } from '../src/tokens';

describe('Chat API', () => {
  let app: INestApplication<App>;
  const base = '/api/businesses/bluebird-cafe';

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MATCHER)
      .useValue(new Matcher(new FakeEmbedder()))
      .overrideProvider(CLOCK)
      .useValue({ now: () => new Date('2026-12-02T10:00:00Z') })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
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
    expect(plain.body.reply.scores).toBeUndefined();

    const debug = await request(app.getHttpServer()).post(`${url}?debug=1`).send({ text: 'do you deliver to camden' }).expect(200);
    expect(debug.body.reply.scores.length).toBeGreaterThan(0);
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
    await request(app.getHttpServer()).post(`${url}/messages`).send({ text: 'x'.repeat(501) }).expect(400);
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
});
