import { parseVnd } from '../src/money';

describe('parseVnd', () => {
  it.each([
    ['2.500.000', 2_500_000],
    ['2,5tr', 2_500_000],
    ['2tr5', 2_500_000],
    ['1tr250', 1_250_000],
    ['3 triệu', 3_000_000],
    ['50k', 50_000],
    ['35 000 đ', 35_000],
    ['3', 3],
  ])('%s → %d', (text, n) => expect(parseVnd(text)).toBe(n));

  // "2tr50" có người hiểu là 2.050.000, có người 2.500.000: báo chưa hiểu còn hơn đoán sai.
  it.each(['2tr50', 'tr', '2tr5k', 'rẻ', ''])('"%s" → chưa hiểu', (text) => expect(parseVnd(text)).toBeNull());
});
