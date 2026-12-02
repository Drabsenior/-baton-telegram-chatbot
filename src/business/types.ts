import { BusinessType } from '../bank/types';
import { Closure, WeeklyHours } from '../matcher/time';

/** Something the business sells or does: a menu item, a service, a skill. */
export interface Offering {
  name: string;
  price?: string;
  note?: string;
  /** Other names people use for it. */
  aliases?: string[];
  /** false = on the list but not available right now. */
  available?: boolean;
}

export interface Delivery {
  available: boolean;
  areas?: string[];
  anywhere?: boolean;
  fee?: string;
  time?: string;
  minimum?: string;
  note?: string;
}

export interface Contact {
  phone?: string;
  email?: string;
  whatsapp?: string;
  telegram?: string;
  instagram?: string;
  linkedin?: string;
  github?: string;
  website?: string;
}

export interface Place {
  address: string;
  directions?: string;
  mapUrl?: string;
}

/** The owner's answer to a bank question. `handoff` brings a person in after answering. */
export type OwnerAnswer = string | { text?: string; handoff?: boolean };

/** A question the owner added themselves. */
export interface CustomQa {
  id: string;
  question: string;
  label?: string;
  variants: string[];
  answer: string;
}

export interface Business {
  id: string;
  name: string;
  type: BusinessType;
  timeZone: string;
  /** Who the bot hands over to: "someone from the team", or a name. */
  team?: string;
  hours?: WeeklyHours;
  hoursNote?: string;
  closures?: Closure[];
  offerings?: Offering[];
  /** What the offerings list is called: "menu", "price list", "skills". */
  offeringsLabel?: string;
  delivery?: Delivery;
  place?: Place;
  contact?: Contact;
  /** Answers by bank question id. */
  answers: Partial<Record<string, OwnerAnswer>>;
  custom?: CustomQa[];
  /** Wordings learned from "Did you mean" taps, by question id. */
  learned?: Record<string, string[]>;
  /** The owner's Telegram group, where chats appear as topics. */
  telegram?: { chatId: number };
  /** Questions offered as buttons when a chat starts. */
  quickReplies?: string[];
  templates?: {
    greeting?: string;
    /** {item} and {details} are filled in. */
    offeringYes?: string;
    offeringNo?: string;
  };
}
