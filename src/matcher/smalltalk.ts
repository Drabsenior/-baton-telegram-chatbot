import { isStop } from './text';

export type SmallTalkKind = 'greeting' | 'thanks' | 'bye' | 'ack' | 'how_are_you' | 'bot' | 'empty';

const GREETING =
  /^(hi|hello|hey|hiya|howdy|greetings|yo|sup|good (morning|afternoon|evening|day)|morning|evening|what is up)( there| guys| team| all| everyone| folks)?\b/;
const THANKS = /\b(thanks|thank you|cheers|much appreciated|appreciate it)\b/;
const BYE = /\b(bye|goodbye|see you|see ya|that is all|that is it|nothing else|no thanks|all good)\b/;
const ACK = /^(ok|cool|great|perfect|nice|awesome|got it|alright|sounds good|brilliant|lovely|fine|yes|no|sure)\b/;
const HOW_ARE_YOU = /\bhow are (you|things)\b|\bhow is it going\b/;
const BOT =
  /\b(are|r) you (a |an )?(bot|robot|human|real|ai|machine|person)\b|\b(talking|speaking|chatting) (to|with) (a |an )?(bot|robot|human|real person|person|machine|ai)\b/;

/**
 * Sign-offs with real words in them ("we'll be in touch", "talk soon"). Without this, "in touch"
 * reads like "how do I get in touch?" and the goodbye gets the contact details.
 * Text is normalised first, so "we'll" is "we will".
 */
const SIGN_OFF = new RegExp(
  [
    '\\b(will|shall) (be|get|keep|stay) in touch\\b',
    '^(keep|stay) in touch\\b',
    '\\b(will|shall) (get back to|reach out to|contact|call|email|message|text) you\\b',
    '\\b(will|shall) (let you know|think about it)\\b',
    '\\b(talk|speak|chat) (to you |with you )?(soon|later|tomorrow)\\b',
    '\\b(see|catch) you (soon|later|tomorrow|around)\\b',
    '\\btake care\\b',
    '\\bhave a (good|great|nice|lovely|wonderful) (day|night|evening|weekend|week|one)\\b',
    '\\buntil next time\\b',
  ].join('|'),
  'g',
);
const THANKS_ALL = new RegExp(/\b(thanks|thank you|cheers|much appreciated|appreciate it)\b/.source, 'g');
/** What may be left around a sign-off for it to still be only a goodbye ("okay, thanks again, …"). */
const AROUND_SIGN_OFF = new Set(['ok', 'okay', 'again', 'so', 'then', 'yes', 'well', 'alright', 'sure', 'great', 'cool', 'perfect']);

/** Words that only pad small talk ("good morning everyone", "cool, got it"). */
const PADDING = new Set([
  'there', 'guys', 'team', 'everyone', 'folks', 'morning', 'afternoon', 'evening', 'day', 'good', 'cheers',
  'appreciated', 'appreciate', 'great', 'cool', 'perfect', 'nice', 'awesome', 'got', 'alright', 'sounds',
  'brilliant', 'lovely', 'fine', 'sure', 'bye', 'goodbye', 'see', 'ya', 'nothing', 'else', 'going', 'things',
  'up', 'sup', 'greetings', 'howdy', 'hiya', 'much',
]);

/**
 * Greetings, thanks and goodbyes are answered by rules. A greeting in front of a
 * real question ("hi, are you open?") is dropped and the question goes on.
 */
export function smallTalk(words: string[]): { kind?: SmallTalkKind; rest: string[] } {
  const s = words.join(' ');
  if (!s) return { kind: 'empty', rest: [] };
  if (BOT.test(s)) return { kind: 'bot', rest: [] };

  // "Okay thanks, we'll be in touch" is a goodbye, unless a question is left once the sign-off is
  // taken out ("thanks, we'll be in touch. what's your email?").
  const unsigned = s.replace(SIGN_OFF, ' ');
  if (unsigned !== s) {
    const left = unsigned.replace(THANKS_ALL, ' ').split(' ').filter(Boolean);
    if (left.every((w) => isStop(w) || PADDING.has(w) || AROUND_SIGN_OFF.has(w))) return { kind: 'bye', rest: [] };
  }

  const greeting = s.match(GREETING);
  const rest = greeting ? words.slice(greeting[0].split(' ').length) : words;
  if (rest.some((w) => !isStop(w) && !PADDING.has(w))) return { rest };

  if (greeting) return { kind: 'greeting', rest: [] };
  if (HOW_ARE_YOU.test(s)) return { kind: 'how_are_you', rest: [] };
  // "Thanks, bye!" is a goodbye: asking "anything else?" would keep them.
  if (BYE.test(s)) return { kind: 'bye', rest: [] };
  if (THANKS.test(s)) return { kind: 'thanks', rest: [] };
  if (ACK.test(s)) return { kind: 'ack', rest: [] };
  return { kind: 'empty', rest: [] };
}
