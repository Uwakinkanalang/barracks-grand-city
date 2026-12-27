/** How a face map is wrapped around the head: finer at the front, where the features are. The shader in people.ts does the same sum. */
export const W = 96, H = 160, Y0 = 1.52, Y1 = 1.8, AXIS = -0.015, FINE = 1.5;
/** Column of the map for a spot on the head. The left and right half share it. */
export const across = (x: number, z: number) => { const a = Math.atan2(Math.abs(x), z - AXIS) / Math.PI; return (((1 + FINE) * a) / (1 + FINE * a)) * (W - 1); };
/** Row of the map for a height. */
export const down = (y: number) => ((y - Y0) / (Y1 - Y0)) * (H - 1);
