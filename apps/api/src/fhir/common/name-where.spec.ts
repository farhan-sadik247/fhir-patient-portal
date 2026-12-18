import { escapeLike } from './name-where.js';

describe('escapeLike', () => {
  it.each([
    ['plain', 'plain'],
    ['%', '\\%'],
    ['a_b', 'a\\_b'],
    ['back\\slash', 'back\\\\slash'],
  ])('%s → %s', (input, expected) => {
    expect(escapeLike(input)).toBe(expected);
  });
});
