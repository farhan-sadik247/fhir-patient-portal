/**
 * Round numbers for an axis that covers these values: (96, 108) → 95, 100, 105,
 * 110. The first and last tick are the ends of the axis.
 */
export function niceTicks(min: number, max: number, wanted = 4): number[] {
  // One flat line still needs an axis with some height.
  const padding = min === max ? Math.abs(min) * 0.1 || 1 : 0;
  const low = min - padding;
  const high = max + padding;

  const rough = (high - low) / wanted;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 5].find((n) => n * power >= rough) ?? 10) * power;

  const first = Math.floor(low / step);
  const last = Math.ceil(high / step);
  return Array.from({ length: last - first + 1 }, (_, index) =>
    // 0.1 + 0.2 is 0.30000000000000004; cut that off.
    Number(((first + index) * step).toPrecision(12)),
  );
}
