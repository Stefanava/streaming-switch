// Orders the platforms table. No scores or weights: the facts are shown side by side and you judge them.
//
// The dashboard pins your current platform as the first row instead (it has all your music by definition).
// Order: your current platform first if given, then platforms whose catalogue was checked against your music, most of it available first,
// then the ones not checked yet. Within each, cheapest first. Unknown prices go last.
export function sortPlatforms(platforms, { coverage = () => null, price = () => null } = {}) {
  const key = (p) => [p.isSource ? 0 : coverage(p) === null ? 2 : 1, -(coverage(p) ?? 0), price(p) ?? Infinity];
  return [...platforms].sort((a, b) => {
    const [ka, kb] = [key(a), key(b)];
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
    return 0;
  });
}
