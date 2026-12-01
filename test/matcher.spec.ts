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
  });

  describe('answers worked out from the owner\'s data', () => {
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
