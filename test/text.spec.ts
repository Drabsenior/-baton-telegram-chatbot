import { correct, normalize, stem } from '../src/matcher/text';

describe('normalize', () => {
  it('spells out contractions and chat shorthand', () => {
    expect(normalize("What's ur ADDRESS?!")).toBe('what is your address');
    expect(normalize("I can't come, u open tmrw?")).toBe('i can not come you open tomorrow');
  });

  it('joins compounds and drops accents and possessives', () => {
    expect(normalize('Do you do take-away? Wi-Fi?')).toBe('do you do takeaway wifi');
    expect(normalize('Résumé')).toBe('resume');
    expect(normalize("today's hours, King's Cross")).toBe('today hours king cross');
  });
});

describe('stem', () => {
  it('brings word forms together', () => {
    expect(['open', 'opens', 'opened', 'opening'].map(stem)).toEqual(['open', 'open', 'open', 'open']);
    expect(['close', 'closed', 'closing'].map(stem)).toEqual(['clos', 'clos', 'clos']);
    expect(stem('deliveries')).toBe('delivery');
    expect(stem('shipping')).toBe('ship');
  });
});

describe('correct', () => {
  const vocab = new Set(['delivery', 'address', 'open', 'cold']);

  it('fixes typos against known words', () => {
    expect(correct(['delivry', 'adress', 'opne'], vocab)).toEqual(['delivery', 'address', 'open']);
  });

  it('leaves everyday words, short words and different first letters alone', () => {
    expect(correct(['could'], vocab)).toEqual(['could']); // not "cold"
    expect(correct(['opn'], vocab)).toEqual(['opn']);
    expect(correct(['elivery'], vocab)).toEqual(['elivery']);
  });
});
