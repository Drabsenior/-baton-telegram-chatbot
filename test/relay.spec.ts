import { BusinessesService } from '../src/business/businesses.service';
import { ChatHub } from '../src/chat/chat.hub';
import { ChatService } from '../src/chat/chat.service';
import { MemoryLessonStore } from '../src/learn/lessons';
import { Teacher } from '../src/learn/teacher';
import { FakeEmbedder } from '../src/matcher/embedder';
import { Matcher } from '../src/matcher/matcher';
import { TelegramRelay } from '../src/telegram/relay';
import { TgChat } from '../src/telegram/types';
import { FakeTelegram } from './fake-telegram';

const OWNER = 4242; // the owner's private chat with the bot
const CAFE = 'bluebird-cafe';

describe('Telegram relay', () => {
  let tg: FakeTelegram;
  let chat: ChatService;
  let relay: TelegramRelay;
  let teacher: Teacher;
  let businesses: BusinessesService;
  let now: number;
  let update = 1;
  let ownerMessage = 9000;

  beforeEach(() => {
    process.env.BATON_TELEGRAM_LINKS = `${CAFE}=${OWNER}`;
    now = new Date('2026-12-02T10:00:00Z').getTime();
    const clock = { now: () => new Date(now) };
    businesses = new BusinessesService();
    const hub = new ChatHub();
    const matcher = new Matcher(new FakeEmbedder());
    chat = new ChatService(businesses, matcher, clock, hub);
    teacher = new Teacher(businesses, new MemoryLessonStore(), matcher, clock);
    tg = new FakeTelegram();
    relay = new TelegramRelay(tg, hub, chat, businesses, clock, teacher);
    relay.onModuleInit();
  });

  afterEach(() => {
    relay.onModuleDestroy();
    delete process.env.BATON_TELEGRAM_LINKS;
  });

  async function newVisitor(first = 'do you deliver to camden') {
    const { conversationId } = await chat.start(CAFE);
    await visitorSays(conversationId, first);
    return conversationId;
  }

  async function visitorSays(id: string, text: string) {
    const result = await chat.send(CAFE, id, text);
    await relay.idle();
    return result;
  }

  /** The owner types in their chat with the bot; `replyTo` is a swipe-reply. Returns the message's id. */
  async function ownerTypes(text: string, replyTo?: number, chatId = OWNER, type: TgChat['type'] = 'private') {
    const messageId = ownerMessage++;
    await relay.onUpdate({
      update_id: update++,
      message: {
        message_id: messageId,
        from: { id: 7, is_bot: false, first_name: 'Sam' },
        chat: { id: chatId, type },
        date: 0,
        text,
        reply_to_message: replyTo ? { message_id: replyTo, chat: { id: chatId, type }, date: 0 } : undefined,
      },
    });
    await relay.idle();
    return messageId;
  }

  async function tap(data: string, chatId = OWNER, messageId = 1) {
    await relay.onUpdate({
      update_id: update++,
      callback_query: { id: `q${update}`, from: { id: 7, is_bot: false, first_name: 'Sam' }, message: { message_id: messageId, chat: { id: chatId, type: 'private' }, date: 0 }, data },
    });
    await relay.idle();
  }

  const visitorSees = (id: string) => chat.events(CAFE, id).map((e) => `${e.from}${e.name ? `(${e.name})` : ''}: ${e.text}`);
  const texts = () => tg.sent.map((m) => m.html);

  it('shows the chat as a conversation: the client, then the assistant, one message each', async () => {
    const { conversationId } = await chat.start(CAFE);
    await relay.idle();
    expect(tg.sent).toEqual([]); // the greeting alone isn't worth a message

    await visitorSays(conversationId, 'do you deliver to camden');
    await visitorSays(conversationId, 'how much is a latte');
    expect(texts()).toEqual([
      '🟢 <b>Client 1</b> · <i>new chat</i>\n\n<blockquote>do you deliver to camden</blockquote>',
      '🔵 <b>Assistant</b>\n\n<blockquote>Yes, we deliver to Camden. Delivery costs £2.50 and takes about 30–45 minutes (minimum order £12).</blockquote>',
      '🟢 <b>Client 1</b>\n\n<blockquote>how much is a latte</blockquote>',
      '🔵 <b>Assistant</b>\n\n<blockquote>Latte: £3.40</blockquote>',
    ]);
    // A new client pings; the rest of a chat the assistant handles arrives quietly.
    expect(tg.sent.map((m) => !!m.silent)).toEqual([false, true, true, true]);
    // No buttons on the messages: Take over and Hand back live in one bar above the typing field,
    // which a new chat sets up.
    expect(tg.sent.flatMap((m) => tg.buttons(m))).toEqual([]);
    expect(tg.sent[0].panel?.buttons).toEqual(['🎯 Take over', '🔵 Hand back']);
    expect(tg.sent.slice(1).every((m) => !m.panel)).toBe(true);
  });

  it('labels every message with who it is from', async () => {
    const one = await newVisitor();
    await newVisitor('how much is a latte');
    await visitorSays(one, 'and to islington?');
    expect(texts().filter((t) => t.startsWith('🟢'))).toEqual([
      '🟢 <b>Client 1</b> · <i>new chat</i>\n\n<blockquote>do you deliver to camden</blockquote>',
      '🟢 <b>Client 2</b> · <i>new chat</i>\n\n<blockquote>how much is a latte</blockquote>',
      '🟢 <b>Client 1</b>\n\n<blockquote>and to islington?</blockquote>',
    ]);
  });

  it('puts a tapped button in its own section under the client', async () => {
    const { conversationId, reply } = await chat.start(CAFE);
    const option = reply.options![0];
    await chat.choose(CAFE, conversationId, option.questionId);
    await relay.idle();
    expect(tg.sent[0].html).toBe(`🟢 <b>Client 1</b> · <i>new chat</i>\n\n<blockquote>${option.label}</blockquote>\n\n👆 <i>Tapped a button</i>`);
  });

  it('folds long messages, and escapes what clients type', async () => {
    await newVisitor(`<b>hi</b> ${'tell me more about your catering for events, '.repeat(8)}`);
    expect(tg.sent[0].html).toContain('<blockquote expandable>&lt;b&gt;hi&lt;/b&gt; tell me more');
  });

  it('pings when the client needs a person', async () => {
    await newVisitor('is the meat halal?');
    const ping = tg.last();
    expect(ping.html).toBe(
      "🔔 <b>Needs you</b> · Client 1\n\n<blockquote>There's no saved answer for “Is your food halal?” yet.</blockquote>\n\n<i>Just type here to answer them.</i>",
    );
    expect(ping.silent).toBeFalsy();
    expect(tg.buttons(ping)).toEqual([]);
  });

  it('a résumé request gets your answer, and a heads-up so you can say hi', async () => {
    businesses.get('abenezer').telegram = { chatId: OWNER };
    const { conversationId } = await chat.start('abenezer');
    await chat.send('abenezer', conversationId, 'can I see your CV?');
    await relay.idle();

    expect(chat.events('abenezer', conversationId).at(-1)?.text).toBe('His full history is on LinkedIn: https://www.linkedin.com/in/abenezer-maregu-560016236');
    const ping = tg.last();
    expect(ping.html).toBe(
      '🔔 <b>Heads up</b> · Client 1\n\n<blockquote>They asked: “Can I see your CV?”</blockquote>\n\n<i>They have your answer. Type here if you want to say hi.</i>',
    );
    expect(ping.silent).toBeFalsy();
    expect(chat.conversation(conversationId)?.mode).toBe('auto'); // the assistant carries on unless you step in

    // Saying hi doesn't turn the résumé question into something to teach.
    await ownerTypes('Hi! Abenezer here. Happy to talk.');
    await ownerTypes('🔵 Hand back');
    expect(tg.sent.some((m) => m.html.startsWith('📚'))).toBe(false);
  });

  it('just typing replies to the client, and the assistant steps aside', async () => {
    const id = await newVisitor('is the meat halal?');
    const mine = await ownerTypes('Yes, all our chicken is halal.');

    expect(chat.conversation(id)?.mode).toBe('human');
    expect(visitorSees(id).slice(-2)).toEqual(['system: Sam joined the chat 👋', 'owner(Sam): Yes, all our chicken is halal.']);
    expect(tg.reactions).toEqual([{ chatId: OWNER, messageId: mine, emoji: '👌' }]);
    const note = tg.last();
    expect(note.html).toBe('🎯 <b>Sam is chatting with Client 1</b>\n\n<i>The assistant is paused for them. Tap 🔵 Hand back when you\'re done.</i>');
    expect(tg.buttons(note)).toEqual([]);

    // From now on the client's messages come straight to Sam, with a ping, and the assistant stays quiet.
    expect(await visitorSays(id, 'great, thanks!')).toEqual({ waiting: true });
    expect(tg.last()).toMatchObject({ html: '🟢 <b>Client 1</b>\n\n<blockquote>great, thanks!</blockquote>', silent: false });
  });

  it('🔵 Hand back lets the assistant answer again', async () => {
    const id = await newVisitor();
    await ownerTypes('Hi! Sam here.');
    const note = tg.last();
    await ownerTypes('🔵 Hand back');

    expect(chat.conversation(id)?.mode).toBe('auto');
    expect(visitorSees(id).at(-1)).toBe('system: Sam left the chat. The assistant is back.');
    expect(tg.edits.at(-1)).toMatchObject({ messageId: note.messageId, html: '🎯 Sam chatted with Client 1.' });
    expect(tg.last().html).toBe('🔵 <b>Client 1 is back with the assistant</b>');
    expect(visitorSees(id).join('\n')).not.toContain('Hand back'); // the tap itself never reaches the client

    await ownerTypes('🔵 Hand back');
    expect(tg.last().html).toBe("You're not chatting with anyone. The assistant has every client.");
  });

  it('when you hand back, the assistant answers what the client asked meanwhile, not their thanks', async () => {
    const id = await newVisitor();
    await ownerTypes('🎯 Take over');
    await visitorSays(id, 'how much is a latte');
    await visitorSays(id, 'thanks!');
    await ownerTypes('🔵 Hand back');

    expect(visitorSees(id).slice(-2)).toEqual(['system: Sam left the chat. The assistant is back.', 'bot: Latte: £3.40']);
    // In Telegram: the answer says what it answers, and the client's message isn't shown again.
    expect(tg.last().html).toBe('🔵 <b>Assistant</b>\n\n<blockquote>Latte: £3.40</blockquote>\n\n↩️ <i>Answering:</i> “how much is a latte”');
    expect(texts().filter((t) => t.startsWith('🟢') && t.includes('how much is a latte'))).toHaveLength(1);

    // Their thanks counted: one goodbye from the assistant, then it lets the chat end.
    await visitorSays(id, 'bye');
    expect(visitorSees(id).at(-1)).toBe('bot: Thanks for stopping by. Have a lovely day! 👋');
    expect(await visitorSays(id, 'bye!')).toEqual({ quiet: true });
    expect(visitorSees(id).at(-1)).toBe('visitor: bye!');
    expect(tg.last().html).toBe('🟢 <b>Client 1</b>\n\n<blockquote>bye!</blockquote>');
  });

  it("handing back right after the client's sign-off doesn't answer it", async () => {
    // The chat that found this: the goodbye came 3 s before the hand back, and got the contact details.
    const id = await newVisitor();
    await ownerTypes('I have a small part-time task');
    await visitorSays(id, 'can you start working immediately');
    await ownerTypes('sure');
    await visitorSays(id, 'okay thanks we will be in touch.');
    await ownerTypes('🔵 Hand back');
    expect(visitorSees(id).at(-1)).toBe('system: Sam left the chat. The assistant is back.');
    expect(await visitorSays(id, 'bye!')).toEqual({ quiet: true }); // and no goodbye of its own later either
  });

  it("after you've both said goodbye, handing back adds nothing", async () => {
    const id = await newVisitor();
    await ownerTypes('Hi, Sam here. Anything else?');
    await visitorSays(id, 'no thanks, bye!');
    const sent = tg.sent.length;
    await ownerTypes('🔵 Hand back');
    expect(visitorSees(id).at(-1)).toBe('system: Sam left the chat. The assistant is back.');
    expect(texts().slice(sent)).toEqual(['🔵 <b>Client 1 is back with the assistant</b>']);
    expect(await visitorSays(id, 'thanks')).toEqual({ quiet: true });
  });

  it('/ai hands the latest client back', async () => {
    const id = await newVisitor();
    await ownerTypes('Hi!');
    await ownerTypes('/ai');
    expect(chat.conversation(id)?.mode).toBe('auto');
  });

  it('🎯 Take over pauses the assistant before you type', async () => {
    const id = await newVisitor('is the meat halal?');
    await ownerTypes('🎯 Take over');
    expect(chat.conversation(id)?.mode).toBe('human');
    expect(await visitorSays(id, 'hello?')).toEqual({ waiting: true });

    expect(visitorSees(id).join('\n')).not.toContain('Take over'); // the tap itself never reaches the client

    await ownerTypes('🎯 Take over');
    expect(tg.last().html).toBe("You're already chatting with Client 1. Just type.");
  });

  it('🎯 Take over asks which client when several are chatting, or takes the one you swiped', async () => {
    const one = await newVisitor();
    const firstMessage = tg.sent[0].messageId;
    now += 1000;
    const two = await newVisitor('how much is a latte');

    await ownerTypes('🎯 Take over');
    const ask = tg.last();
    expect(ask.html).toBe('Take over which client?');
    expect(ask.buttons?.[0].map((b) => b.text)).toEqual(['Client 2', 'Client 1']);
    await tap(ask.buttons![0][0].callback_data, OWNER, ask.messageId);
    expect(chat.conversation(two)?.mode).toBe('human');
    expect(chat.conversation(one)?.mode).toBe('auto');
    expect(tg.edits.find((e) => e.messageId === ask.messageId)?.html).toBe('↳ Client 2');

    await ownerTypes('🎯 Take over', firstMessage); // swiped Client 1's message first
    expect(chat.conversation(one)?.mode).toBe('human');

    await ownerTypes('🔵 Hand back');
    expect(tg.last().html).toBe('Hand back which client?');
  });

  it('a swipe-reply goes to that client, even with others chatting', async () => {
    const one = await newVisitor();
    const firstMessage = tg.sent[0].messageId;
    const two = await newVisitor('how much is a latte');
    await ownerTypes('Camden, yes!', firstMessage);
    expect(visitorSees(one).at(-1)).toBe('owner(Sam): Camden, yes!');
    expect(visitorSees(two).at(-1)).toBe('bot: Latte: £3.40');
  });

  it('asks who a plain reply is for when two clients are active', async () => {
    const one = await newVisitor();
    now += 1000;
    const two = await newVisitor('how much is a latte');
    await ownerTypes('One moment!');
    const ask = tg.last();
    expect(ask.html).toContain('Who is this for?');
    expect(ask.buttons?.[0].map((b) => b.text)).toEqual(['Client 2', 'Client 1']);

    await tap(ask.buttons![0][0].callback_data, OWNER, ask.messageId);
    expect(visitorSees(two).at(-1)).toBe('owner(Sam): One moment!');
    expect(visitorSees(one).at(-1)).not.toContain('One moment');
    expect(tg.edits.find((e) => e.messageId === ask.messageId)?.html).toBe('↳ sent to Client 2');
  });

  it("keeps talking to the client you're chatting with, and says so", async () => {
    const one = await newVisitor();
    await ownerTypes('Hi, Sam here!');
    await newVisitor('how much is a latte');
    await ownerTypes('Where are you based?');
    expect(visitorSees(one).at(-1)).toBe('owner(Sam): Where are you based?');
    expect(tg.last().html).toBe('↳ sent to Client 1');
  });

  it('after a quiet spell, a plain reply goes to the last client', async () => {
    const one = await newVisitor();
    now += 10 * 60_000;
    await ownerTypes('Still there?');
    expect(visitorSees(one).at(-1)).toBe('owner(Sam): Still there?');
  });

  it('says so when a reply has nowhere to go', async () => {
    await ownerTypes('hello?');
    expect(tg.last().html).toBe("No client is chatting right now, so this didn't go anywhere.");
    await ownerTypes('hello?', 12345); // a swipe-reply to something Baton doesn't know
    expect(tg.last().html).toContain("That chat isn't active any more");
  });

  it('ignores buttons from another chat, and messages in chats that are not an inbox', async () => {
    const id = await newVisitor();
    await tap(`m:human:${id}`, -999);
    expect(chat.conversation(id)?.mode).toBe('auto');
    expect(tg.answers.at(-1)?.text).toBe('This chat has ended.');

    const before = tg.sent.length;
    await ownerTypes('hi', undefined, 777);
    expect(tg.sent.length).toBe(before);
  });

  it('/id explains how to connect, and confirms once connected', async () => {
    await ownerTypes('/id', undefined, 777);
    expect(tg.last().html).toContain('<code>777</code>');
    expect(tg.last().html).toContain('BATON_TELEGRAM_LINKS=your-business-id=777');

    await ownerTypes('/start');
    expect(tg.last().html).toContain('✅ This chat gets the website chats for <b>Bluebird Café</b>.');
    expect(tg.last().html).toContain('<b>To reply, just type</b>');
    expect(tg.last().panel?.buttons).toEqual(['🎯 Take over', '🔵 Hand back']);
  });

  it('in a group, says the bot must be an admin to see replies', async () => {
    tg.member = { status: 'member' };
    await ownerTypes('/id', undefined, -100777, 'supergroup');
    expect(tg.last().html).toContain('⚠️ Make me an <b>admin</b>');
  });

  it('leaves businesses without a linked chat alone', async () => {
    const { conversationId } = await chat.start('abenezer');
    await chat.send('abenezer', conversationId, 'do you know flutter');
    await relay.idle();
    expect(tg.sent).toEqual([]);
  });

  describe('teaching the assistant your answers', () => {
    const offers = () => tg.sent.filter((m) => m.html.startsWith('📚 <b>Teach the assistant?</b>'));
    const editOf = (messageId: number) => tg.edits.filter((e) => e.messageId === messageId).at(-1);

    it('once you hand back, offers each answer you gave; a saved one is what the assistant says next time', async () => {
      await newVisitor('is the meat halal?');
      await ownerTypes('Yes, all our chicken is halal.');
      expect(offers()).toEqual([]); // nothing until the chat is over
      await ownerTypes('🔵 Hand back');

      const [offer] = offers();
      expect(offer.html).toBe(
        '📚 <b>Teach the assistant?</b> · Client 1\n\n🟢 <i>They asked</i>\n\n<blockquote>is the meat halal?</blockquote>\n\n' +
          '🎯 <i>You answered</i>\n\n<blockquote>Yes, all our chicken is halal.</blockquote>\n\n' +
          '<i>Save it, and the assistant gives this answer when someone asks again.</i>',
      );
      expect(tg.buttons(offer).map((b) => b.split(':')[1])).toEqual(['save', 'skip', 'q', 'a']);

      await tap(tg.buttons(offer)[0], OWNER, offer.messageId);
      expect(tg.answers.at(-1)?.text).toBe('Saved. The assistant will answer this from now on.');
      expect(editOf(offer.messageId)?.html).toContain('📚 <b>Learned</b>');
      expect(teacher.saved(CAFE)).toMatchObject([{ question: 'is the meat halal?', answer: 'Yes, all our chicken is halal.' }]);

      // The next client gets the answer from the assistant, and nobody is pinged.
      const before = tg.sent.length;
      const two = await newVisitor('is the meat halal?');
      expect(visitorSees(two).at(-1)).toBe('bot: Yes, all our chicken is halal.');
      expect(tg.sent.slice(before).some((m) => m.html.includes('Needs you'))).toBe(false);
    });

    it('asks after the assistant has caught up, and leaves out what the assistant answered', async () => {
      const id = await newVisitor('is the meat halal?');
      await ownerTypes('Yes, all our chicken is halal.');
      await visitorSays(id, 'how much is a latte');
      await ownerTypes('🔵 Hand back');

      const all = texts();
      const caughtUp = all.findIndex((t) => t.includes('↩️ <i>Answering:</i> “how much is a latte”'));
      const offer = all.findIndex((t) => t.startsWith('📚 <b>Teach the assistant?</b>'));
      expect(caughtUp).toBeGreaterThan(-1);
      expect(offer).toBeGreaterThan(caughtUp);
      expect(offers()).toHaveLength(1);
      expect(offers()[0].html).toContain('is the meat halal?');
    });

    it('saves nothing unless you say so: Skip, Save after all, and Undo', async () => {
      await newVisitor('is the meat halal?');
      await ownerTypes('Yes, all our chicken is halal.');
      await ownerTypes('🔵 Hand back');
      const [offer] = offers();
      const lessonId = tg.buttons(offer)[0].split(':')[2];
      const button = (action: string) => `l:${action}:${lessonId}`;

      await tap(button('skip'), OWNER, offer.messageId);
      expect(teacher.saved(CAFE)).toEqual([]);
      expect(editOf(offer.messageId)?.html).toBe('📚 <i>Not saved:</i> “is the meat halal?”');
      expect(editOf(offer.messageId)?.buttons?.[0][0].text).toBe('✅ Save after all');

      await tap(button('save'), OWNER, offer.messageId);
      expect(teacher.saved(CAFE)).toHaveLength(1);
      await tap(button('undo'), OWNER, offer.messageId);
      expect(teacher.saved(CAFE)).toEqual([]);
      expect(editOf(offer.messageId)?.html).toContain('Teach the assistant?');
    });

    it('lets you edit the answer first, and the edit never reaches the client', async () => {
      const id = await newVisitor('is the meat halal?');
      await ownerTypes('Yes, all our chicken is halal.');
      await ownerTypes('🔵 Hand back');
      const [offer] = offers();

      await tap(tg.buttons(offer)[3], OWNER, offer.messageId); // ✏️ Answer
      const prompt = tg.last();
      expect(prompt.html).toBe('✏️ <b>Send the answer</b> the assistant should give.');
      expect(prompt.askReply).toBe('The answer clients should get');

      const mine = await ownerTypes('Yes, everything is halal, certified by HMC.', prompt.messageId);
      expect(tg.reactions.at(-1)).toEqual({ chatId: OWNER, messageId: mine, emoji: '👌' });
      expect(editOf(prompt.messageId)?.html).toBe('✏️ Answer updated.');
      expect(editOf(offer.messageId)?.html).toContain('Yes, everything is halal, certified by HMC.');
      expect(visitorSees(id).join('\n')).not.toContain('HMC');

      await tap(tg.buttons(offer)[0], OWNER, offer.messageId);
      expect(teacher.saved(CAFE)[0].answer).toBe('Yes, everything is halal, certified by HMC.');
    });

    it('a chat you answered that goes quiet counts as over; follow-ups join the answer, thanks are left out', async () => {
      const id = await newVisitor();
      await ownerTypes('🎯 Take over');
      await visitorSays(id, 'can you make a cake for 30 people?');
      await ownerTypes('Yes, with 3 days notice.');
      await ownerTypes('Prices start at £60.');
      await visitorSays(id, 'great, thanks!');
      await ownerTypes("You're welcome!");

      now += 9 * 60_000;
      await relay.sweep();
      expect(offers()).toEqual([]);
      now += 2 * 60_000;
      await relay.sweep();
      const [offer] = offers();
      expect(offer.html).toContain('<blockquote>can you make a cake for 30 people?</blockquote>');
      expect(offer.html).toContain('<blockquote>Yes, with 3 days notice.\nPrices start at £60.</blockquote>');
      expect(offers()).toHaveLength(1);

      // A question the assistant never knew becomes one of its own.
      await tap(tg.buttons(offer)[0], OWNER, offer.messageId);
      const two = await newVisitor('can you make a cake for 30 people?');
      expect(visitorSees(two).at(-1)).toBe('bot: Yes, with 3 days notice.\nPrices start at £60.');

      await relay.sweep(); // asked once only
      expect(offers()).toHaveLength(1);
    });

    it('/learned lists what the assistant knows, and Forget takes it back out', async () => {
      await ownerTypes('/learned');
      expect(tg.last().html).toContain("hasn't learned any of your answers yet");

      await newVisitor('is the meat halal?');
      await ownerTypes('Yes, all our chicken is halal.');
      await ownerTypes('🔵 Hand back');
      const [offer] = offers();
      await tap(tg.buttons(offer)[0], OWNER, offer.messageId);

      await ownerTypes('/learned');
      const listed = tg.last();
      expect(tg.sent.at(-2)?.html).toBe('📚 <b>The assistant has learned 1 of your answers</b>');
      expect(listed.html).toContain('<blockquote>Yes, all our chicken is halal.</blockquote>');
      await tap(tg.buttons(listed)[0], OWNER, listed.messageId);
      expect(teacher.saved(CAFE)).toEqual([]);
      expect(editOf(listed.messageId)?.html).toBe('🗑 <i>Forgotten:</i> “is the meat halal?”');

      const two = await newVisitor('is the meat halal?');
      expect(chat.events(CAFE, two).at(-1)?.text).not.toContain('chicken');
    });
  });
});
