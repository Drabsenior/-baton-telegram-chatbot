import { abenezer } from '../src/business/demo/abenezer';
import { bluebirdCafe } from '../src/business/demo/bluebird-cafe';
import { findEntities } from '../src/matcher/entities';
import { normalize, tokenize } from '../src/matcher/text';

const WEDNESDAY = new Date('2026-12-02T10:00:00Z');
const find = (text: string, b = bluebirdCafe, known?: Set<string>) =>
  findEntities(tokenize(normalize(text)), b, WEDNESDAY, known);

describe('findEntities', () => {
  it('finds menu items, longest name first', () => {
    expect(find('do you have oat milk').items.map((i) => i.name)).toEqual(['Oat milk']);
    expect(find('how much is a chai latte').items.map((i) => i.name)).toEqual(['Chai latte']);
    expect(find('two lattes and a croissant').items.map((i) => i.name)).toEqual(['Latte', 'Croissant']);
  });

  it('finds items by alias and by near-miss spelling', () => {
    expect(find('can I get a fry up').items.map((i) => i.name)).toEqual(['Full breakfast']);
    expect(find('capuccino please').items.map((i) => i.name)).toEqual(['Cappuccino']);
  });

  it('does not mistake a known word for a near-miss item', () => {
    expect(find('how do I reach him', abenezer, new Set(['reach'])).items).toEqual([]);
  });

  it('finds delivery areas', () => {
    expect(find('do you deliver to kings cross').areas).toEqual(["King's Cross"]);
  });

  it('turns day words into dates from today', () => {
    expect(find('are you open on sundays').days).toEqual([{ offset: 4, label: 'Sunday' }]);
    expect(find('open tomorrow?').days).toEqual([{ offset: 1, label: 'Tomorrow' }]);
    expect(find('what about the weekend').days.map((d) => d.label)).toEqual(['Saturday', 'Sunday']);
  });

  it('marks where each thing sits in the message', () => {
    expect(find('is soup of the day vegan').spans).toEqual([{ start: 1, end: 5, type: 'item' }]);
  });
});
