/** How close someone must be for the finest level, the next and the third, and how many at most get the first two. */
const REACH = [3.8, 6.8, 25], MOST = [2, 5];
/** How finely a car is drawn, by how far it is. Open doors only exist in the close-up sculpt, so a car keeps it from further away while someone gets in or out. */
export const carLevel = (far: number, open: boolean, fine: number) => { far /= fine; return far < (open ? 44 : 14) ? 0 : far < 46 ? 1 : 2; };
/** Chooses how finely each person is drawn. In a crowd only the closest few get every fold and finger, going by who was closest in the frame before. */
export class Detail {
  /** 1 for all of it; less on devices that would struggle: people then keep their finest shapes only when closer, and fewer of them do. Below a half nobody gets the very finest. */ fine = 1;
  private cut = [Infinity, Infinity]; private seen: number[] = [];
  begin() { const s = this.seen.sort((a, b) => a - b); this.cut = MOST.map((m) => Math.max(1, Math.floor(m * this.fine))).map((n) => (s.length > n ? (s[n - 1] + s[n]) / 2 : Infinity)); this.seen = []; }
  of(far: number) { far /= this.fine; if (far < REACH[1]) this.seen.push(far); return far < Math.min(REACH[0], this.cut[0]) ? (this.fine < 0.5 ? 1 : 0) : far < Math.min(REACH[1], this.cut[1]) ? 1 : far < REACH[2] ? 2 : 3; }
}
