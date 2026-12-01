export type BusinessType =
  | 'restaurant'
  | 'salon'
  | 'clinic'
  | 'hotel'
  | 'education'
  | 'retail'
  | 'freelancer';

/** How an answer is produced. Only `text` and `human` use the owner's words as-is. */
export type AnswerKind =
  | 'text' // the owner's own answer
  | 'hours' // weekly hours, or one day's
  | 'open_now' // worked out from the hours and the business's clock
  | 'prices' // the price list, or one item's price
  | 'offering' // "do you have X?", checked against the offerings list
  | 'delivery' // delivery areas, fee and time
  | 'location' // address, directions, map
  | 'contact' // phone, email, socials
  | 'human'; // always a person: quotes, complaints, "talk to someone"

/**
 * A question customers ask a business. Variants are other ways people ask it;
 * `{item}`, `{area}` and `{day}` stand for things found in the message.
 */
export interface BankQuestion {
  id: string;
  topic: string;
  kind: AnswerKind;
  /** Plain wording, shown to owners and in "Did you mean" buttons. */
  question: string;
  /** Short button label. */
  label: string;
  variants: string[];
  /** Words that point at this question, including ones the variants miss. */
  keywords: string[];
  /** Questions in one group answer overlapping things, so a near tie between them needs no "Did you mean". */
  group?: string;
  /** Said when the owner hasn't written an answer. `{team}` and `{name}` are filled in. */
  defaultAnswer?: string;
  /** Always bring a person in, even after answering. */
  handoff?: boolean;
}

export interface BankModule {
  type: BusinessType;
  label: string;
  questions: BankQuestion[];
  /** Core questions that don't apply to this kind of business, or that it asks better itself. */
  excludes?: string[];
  /** Extra ways people in this trade ask core questions. */
  extend?: Record<string, string[]>;
}
