// Turns platform facts and the user's weights into a 0 to 100 score. Pure, so it's unit tested.
//
// Each factor is put on a 0 to 1 scale before weighting:
// - a factor with a fixed `scale: [worst, best]` in factors.json uses it, so one platform's score
//   doesn't depend on which others happen to have data;
// - otherwise it's scaled between the lowest and highest known values, but only once at least
//   MIN_VALUES platforms have one. With two values, relative scaling can only give 0 or 100.
export const MIN_VALUES = 3;

export function scorePlatforms(platforms, factors, weights, valueFor) {
  const comparable = {};
  for (const f of factors) {
    if (f.scored === false) continue; // shown in the table only
    const vals = platforms.map((p) => valueFor(p, f)).filter((v) => v !== null && v !== undefined);
    if (f.scale) comparable[f.id] = { worst: f.scale[0], best: f.scale[1] };
    else if (vals.length >= MIN_VALUES && Math.min(...vals) !== Math.max(...vals)) {
      const [lo, hi] = [Math.min(...vals), Math.max(...vals)];
      comparable[f.id] = f.higherIsBetter ? { worst: lo, best: hi } : { worst: hi, best: lo };
    }
  }
  const out = {};
  for (const p of platforms) {
    let total = 0, weightUsed = 0;
    const unknown = [], skipped = [];
    for (const f of factors) {
      const w = +weights[f.id];
      if (!w || f.scored === false) continue;
      if (!comparable[f.id]) { skipped.push(f.label); continue; }
      const v = valueFor(p, f);
      if (v === null || v === undefined) { unknown.push(f.label); continue; }
      const { worst, best } = comparable[f.id];
      const s = Math.min(1, Math.max(0, (v - worst) / (best - worst)));
      total += s * w;
      weightUsed += w;
    }
    // A platform missing any scored fact gets no score, so it can't rank on the few facts it has.
    const score = weightUsed && !unknown.length ? Math.round((total / weightUsed) * 100) : null;
    out[p.id] = { score, unknown, skipped };
  }
  return out;
}
