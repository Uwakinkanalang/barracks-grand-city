/** How close someone must be for the finest level, the next and the third, and how many at most get the first two. */
const REACH = [3.8, 6.8, 25], MOST = [2, 5];
/** Chooses how finely each person is drawn. In a crowd only the closest few get every fold and finger, going by who was closest in the frame before. */
export class Detail {
  private cut = [Infinity, Infinity]; private seen: number[] = [];
  begin() { const s = this.seen.sort((a, b) => a - b); this.cut = MOST.map((n) => (s.length > n ? (s[n - 1] + s[n]) / 2 : Infinity)); this.seen = []; }
  of(far: number) { if (far < REACH[1]) this.seen.push(far); return far < Math.min(REACH[0], this.cut[0]) ? 0 : far < Math.min(REACH[1], this.cut[1]) ? 1 : far < REACH[2] ? 2 : 3; }
}
