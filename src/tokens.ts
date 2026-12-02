export const MATCHER = Symbol('MATCHER');
export const CLOCK = Symbol('CLOCK');
/** The Telegram API client, or null when no bot token is set. */
export const TELEGRAM = Symbol('TELEGRAM');
/** Where answers taught from Telegram are kept (a LessonStore). */
export const LESSONS = Symbol('LESSONS');

export interface Clock {
  now(): Date;
}
