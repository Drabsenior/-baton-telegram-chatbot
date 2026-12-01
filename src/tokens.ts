export const MATCHER = Symbol('MATCHER');
export const CLOCK = Symbol('CLOCK');

export interface Clock {
  now(): Date;
}
