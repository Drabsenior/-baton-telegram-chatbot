import { demoBusiness } from '../src/business/demo';
import { Business } from '../src/business/types';
import { FakeEmbedder } from '../src/matcher/embedder';
import { Matcher, UnknownQuestionError } from '../src/matcher/matcher';
import { ConversationState, OTHER } from '../src/matcher/types';

/** Wednesday 10:00 in London: the café is open. */
const WEDNESDAY = new Date('2026-12-02T10:00:00Z');

describe('Matcher (word-overlap embedder)', () => {
  let matcher: Matcher;
  let cafe: Business;
  let state: ConversationState;
  const ask = (text: string, now = WEDNESDAY, b = cafe) => matcher.reply(b, state, text, now);

  beforeEach(() => {
    matcher = new Matcher(new FakeEmbedder());
    cafe = demoBusiness('bluebird-cafe')!;
    state = {};
  });

  describe('small talk', () => {
    it('greets with question buttons', async () => {
      const r = await ask('hi there!');
      expect(r).toMatchObject({ type: 'answer', via: 'smalltalk' });
      expect(r.options?.map((o) => o.questionId)).toEqual(['open_now', 'menu', 'location', 'delivery']);
    });

    it('drops a greeting in front of a real question', async () => {
      expect(await ask('hi, are you open now?')).toMatchObject({ questionId: 'open_now', text: "Yes, we're open now until 6 pm.\nThe kitchen stops cooking 30 minutes before closing." });
    });

    it('is honest about being a bot', async () => {
      expect((await ask('am I talking to a bot?')).text).toContain("I'm an automated assistant for Bluebird Café");
    });

    it("takes sign-offs with real words in them as goodbyes, not as questions", async () => {
      // A client wrote this after a chat, and got the contact details back ("in touch" ~ "get in touch").
      expect((await ask('okay thanks we will be in touch.')).text).toBe('Thanks for stopping by. Have a lovely day! 👋');
      for (const text of ["thanks, we'll be in touch", 'talk soon!', 'have a great day', "I'll get back to you", 'take care']) {
        expect(await matcher.reply(cafe, {}, text, WEDNESDAY), text).toMatchObject({ type: 'answer', via: 'smalltalk' });
      }
      // Real questions about getting in touch still get the contact details.
      expect(await matcher.reply(cafe, {}, 'how can I get in touch?', WEDNESDAY)).toMatchObject({ questionId: 'contact' });
      expect(await matcher.reply(cafe, {}, "thanks, we'll be in touch. what's your phone number?", WEDNESDAY)).toMatchObject({ questionId: 'contact' });
    });

    it('says goodbye once, then lets more thanks, goodbyes and waves be', async () => {
      expect((await ask('thanks!')).text).toBe("You're welcome! Anything else I can help with?");
      expect((await ask('ok')).text).toBe('Thanks for stopping by. Have a lovely day! 👋');
      expect(await ask('bye')).toMatchObject({ type: 'none', text: '' });
      expect(await ask('thank you')).toMatchObject({ type: 'none' });
      expect(await ask('👋')).toMatchObject({ type: 'none' });

      // A real question, or a new hello, starts the chat again.
      expect((await ask('how much is a latte')).text).toBe('Latte: £3.40');
      expect((await ask('bye')).text).toBe('Thanks for stopping by. Have a lovely day! 👋');
      expect(await ask('bye!')).toMatchObject({ type: 'none' });
      expect(await ask('hello')).toMatchObject({ type: 'answer', via: 'smalltalk' });
    });
  });

  describe('answers worked out from the owner\'s data', () => {
    it('says there is no phone number when asked for one, and still gives the other ways to reach them', async () => {
      const abenezer = demoBusiness('abenezer')!;
      const r = await ask('do you have a phone number ?', WEDNESDAY, abenezer);
      expect(r.questionId).toBe('contact');
      expect(r.text.split('\n')[0]).toBe("No phone number to share here, but here's how to reach Abenezer:");
      expect(r.text).toContain('🔗 LinkedIn:');
      expect((await ask('how can I contact you', WEDNESDAY, abenezer)).text.split('\n')[0]).toBe("Here's how to reach Abenezer:");
      // A business with a phone number just gives it.
      expect((await ask('what is your phone number')).text).toContain('📞 020 7946 0321');
    });

    it('says when it opens next', async () => {
      const r = await ask('are you open now', new Date('2026-12-02T19:00:00Z'));
      expect(r.text).toMatch(/^We're closed right now\. We open again tomorrow at 7:30 am\./);
    });

    it('knows about closure days', async () => {
      const r = await ask('are you open today', new Date('2026-12-25T10:00:00Z'));
      expect(r.text).toMatch(/^We're closed today for Christmas Day\. We open again on Sunday at 9 am\./);
    });

    it('prices one item from the menu', async () => {
      expect(await ask('how much is a flat white?')).toMatchObject({ questionId: 'prices', text: 'Flat white: £3.30' });
    });

    it('checks the list for "do you have…"', async () => {
      expect((await ask('do you have oat milk?')).text).toBe('Yes, we have Oat milk (+£0.40, soy milk too).');
      expect((await ask('do you have matcha?')).text).toBe("Sorry, Matcha latte isn't available right now.");
    });

    it('hands over when the item is not on the list', async () => {
      expect(await ask('do you have sushi?')).toMatchObject({ type: 'handoff', handoff: 'unknown_item' });
    });

    it('answers delivery for a named area', async () => {
      expect((await ask('do you deliver to camden')).text).toBe(
        'Yes, we deliver to Camden. Delivery costs £2.50 and takes about 30–45 minutes (minimum order £12).',
      );
    });
  });

  describe('follow-ups', () => {
    it('carries the topic to "and sunday?"', async () => {
      expect((await ask('are you open on saturday')).text).toMatch(/^On Saturday we're open 8:30 am–5 pm\./);
      expect(await ask('and sunday?')).toMatchObject({ questionId: 'hours' });
      expect(state.lastTopic?.entities.days.map((d) => d.label)).toEqual(['Sunday']);
    });

    it('carries prices to the next item', async () => {
      await ask('how much is a latte');
      expect((await ask('and a croissant?')).text).toBe('Croissant: £2.60');
    });
  });

  describe('bringing a person in', () => {
    it('when asked', async () => {
      expect(await ask('I want to speak to the manager')).toMatchObject({ type: 'handoff', handoff: 'asked_for_person' });
    });

    it('when the owner has not answered yet', async () => {
      expect(await ask('is the meat halal?')).toMatchObject({ type: 'handoff', handoff: 'no_answer_yet', questionId: 'halal' });
    });

    it('after answering, when the owner asked to be told', async () => {
      const r = await ask('do you have a private room for a party');
      expect(r).toMatchObject({ type: 'handoff', handoff: 'needs_person', questionId: 'group_events' });
      expect(r.text).toContain('private events for up to 25 people');
    });

    it('for off-topic questions, instead of guessing', async () => {
      expect(await ask('what is the capital of france')).toMatchObject({ type: 'handoff', handoff: 'no_match' });
    });
  });

  describe('buttons and learning', () => {
    it('learns a new wording from a tap and answers it straight away next time', async () => {
      const wording = 'can I plug in my computer';
      expect((await ask(wording)).questionId).not.toBe('wifi');

      state.pending = { text: wording, questionIds: ['wifi', 'kids'] };
      expect(await matcher.choose(cafe, state, 'wifi', WEDNESDAY)).toMatchObject({ questionId: 'wifi' });
      expect(cafe.learned?.wifi).toEqual(['can i plug in my computer']);

      expect(await ask(wording)).toMatchObject({ questionId: 'wifi' });
    });

    it('"Something else" goes to a person', async () => {
      expect(await matcher.choose(cafe, state, OTHER, WEDNESDAY)).toMatchObject({ type: 'handoff', handoff: 'no_match' });
    });

    it('rejects a question the business does not have', async () => {
      await expect(matcher.choose(cafe, state, 'nope', WEDNESDAY)).rejects.toBeInstanceOf(UnknownQuestionError);
    });
  });

  describe("Abenezer's assistant", () => {
    const me = () => demoBusiness('abenezer')!;

    it('answers skills from his list', async () => {
      expect((await ask('do you know laravel?', WEDNESDAY, me())).text).toBe('Yes, Abenezer works with Laravel (Gym Capo backend).');
    });

    it('does not read "reach" as React', async () => {
      expect(await ask('how do I reach him', WEDNESDAY, me())).toMatchObject({ questionId: 'contact' });
    });

    it('hands rates to him', async () => {
      expect(await ask('what is your hourly rate', WEDNESDAY, me())).toMatchObject({ handoff: 'needs_person', questionId: 'rates' });
    });
  });
});
