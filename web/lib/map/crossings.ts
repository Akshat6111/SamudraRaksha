/** How many pairs of edges of a closed outline cross: 0 for an outline that is not tangled. */
export function crossings(loop: [number, number][]): number {
  const side = (a: [number, number], b: [number, number], c: [number, number]) =>
    Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const n = loop.length;
  let found = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // neighbours across the join
      const [a, b, c, d] = [loop[i], loop[(i + 1) % n], loop[j], loop[(j + 1) % n]];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) found++;
    }
  }
  return found;
}
