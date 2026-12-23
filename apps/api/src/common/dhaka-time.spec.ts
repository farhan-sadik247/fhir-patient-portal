import { addDays, dayInDhaka, dhakaMoment } from './dhaka-time.js';

describe('dhakaMoment', () => {
  it('Dhaka is 6 hours ahead of UTC', () => {
    expect(dhakaMoment('2026-12-23', '08:00:00')).toEqual(
      new Date('2026-12-23T02:00:00Z'),
    );
  });

  it('early morning is still the day before in UTC', () => {
    expect(dhakaMoment('2026-12-23', '01:00:00')).toEqual(
      new Date('2026-12-22T19:00:00Z'),
    );
  });
});

describe('dayInDhaka', () => {
  it.each([
    ['2026-12-22T17:59:59Z', '2026-12-22'], // 23:59:59 in Dhaka
    ['2026-12-22T18:00:00Z', '2026-12-23'], // midnight in Dhaka
  ])('%s is %s', (moment, day) => {
    expect(dayInDhaka(new Date(moment))).toBe(day);
  });
});

describe('addDays', () => {
  it.each([
    ['2026-12-23', 0, '2026-12-23'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2027-01-01', -1, '2026-12-31'],
    ['2028-02-28', 1, '2028-02-29'], // leap year
    ['2027-02-28', 1, '2027-03-01'],
  ])('%s + %d = %s', (day, days, expected) => {
    expect(addDays(day, days)).toBe(expected);
  });
});
