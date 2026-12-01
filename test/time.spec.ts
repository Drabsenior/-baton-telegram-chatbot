import { bluebirdCafe } from '../src/business/demo/bluebird-cafe';
import { formatTime, localTime, openStatus, weeklySummary } from '../src/matcher/time';

const { hours, closures } = bluebirdCafe;
const london = 'Europe/London';

describe('formatTime', () => {
  it('reads like people say it', () => {
    expect([450, 1080, 720, 0].map(formatTime)).toEqual(['7:30 am', '6 pm', '12 pm', '12 am']);
  });
});

describe('weeklySummary', () => {
  it('groups days with the same hours', () => {
    expect(weeklySummary(hours!)).toBe('Mon–Fri 7:30 am–6 pm · Sat 8:30 am–5 pm · Sun 9 am–3 pm');
    expect(weeklySummary({ mon: [['09:00', '17:00']] })).toBe('Mon 9 am–5 pm · Tue–Sun closed');
  });
});

describe('localTime', () => {
  it('uses the business time zone', () => {
    const now = new Date('2026-12-02T10:00:00Z');
    expect(localTime(now, london)).toEqual({ date: '2026-12-02', day: 2, minutes: 600 });
    expect(localTime(now, 'Africa/Addis_Ababa').minutes).toBe(13 * 60);
  });
});

describe('openStatus', () => {
  it('is open during hours', () => {
    expect(openStatus(hours!, closures, london, new Date('2026-12-02T10:00:00Z'))).toEqual({ open: true, until: 1080 });
  });

  it('knows when it opens next', () => {
    expect(openStatus(hours!, closures, london, new Date('2026-12-02T19:00:00Z'))).toEqual({
      open: false,
      closedToday: undefined,
      next: { offset: 1, day: 3, at: 450 },
    });
  });

  it('skips closure days', () => {
    // Christmas Day is a Friday; Boxing Day (Saturday) is closed too.
    const s = openStatus(hours!, closures, london, new Date('2026-12-25T10:00:00Z'));
    expect(s).toEqual({
      open: false,
      closedToday: { date: '2026-12-25', label: 'Christmas Day' },
      next: { offset: 2, day: 6, at: 540 },
    });
  });

  it('handles opening past midnight', () => {
    const bar = { fri: [['18:00', '02:00']] as Array<[string, string]> };
    // Saturday 01:00 in London (winter, so UTC).
    expect(openStatus(bar, [], london, new Date('2026-12-05T01:00:00Z'))).toEqual({ open: true, until: 120 });
  });
});
