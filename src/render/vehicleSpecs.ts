// Plain data only, so the sculpting tool can read it too.
export type VehicleKind = 'sedan' | 'sports' | 'muscle' | 'suv' | 'pickup' | 'van' | 'moto' | 'hatch';
export interface VehicleSpec {
  id: string; name: string; kind: VehicleKind; price: number; len: number; wid: number; ht: number; base: number; wr: number; ww: number; clear: number;
  mass: number; power: number; top: number; brake: number; grip: number; drift: number; colors: string[]; role?: 'police' | 'taxi' | 'swat' | 'medic'; hp: number; blurb: string;
}
const COMMON = ['#b9bdc1', '#1c1e22', '#e9e8e4', '#7a1f22', '#23415f', '#4d5a4a', '#8a7a62', '#5a5f66'];
const V = (s: Partial<VehicleSpec> & Pick<VehicleSpec, 'id' | 'name' | 'kind'>): VehicleSpec => ({ price: 6000, len: 4.7, wid: 1.84, ht: 1.44, base: 2.8, wr: 0.335, ww: 0.23, clear: 0.2, mass: 1450, power: 7.2, top: 46, brake: 15, grip: 1.28, drift: 0.72, colors: COMMON, hp: 100, blurb: '', ...s });
/** All makes and models are invented for Grand City. */
export const VEHICLES: VehicleSpec[] = [
  V({ id: 'marlowe', name: 'Coronel Marlowe', kind: 'sedan', price: 6500, blurb: 'Four doors, no questions.' }),
  V({ id: 'pip', name: 'Tansy Pip', kind: 'hatch', price: 3200, len: 3.85, wid: 1.7, ht: 1.47, base: 2.45, wr: 0.3, mass: 1050, power: 6.2, top: 40, colors: ['#d9a32b', '#c9544a', '#58a0a8', '#e9e8e4', '#7fae6a', '#3d6fa3'], blurb: 'Tiny car. Huge confidence.' }),
  V({ id: 'vanta', name: 'Halcyon Vanta', kind: 'sports', price: 48000, len: 4.5, wid: 1.98, ht: 1.17, base: 2.68, wr: 0.345, ww: 0.3, clear: 0.12, mass: 1350, power: 13, top: 74, brake: 22, grip: 1.62, drift: 0.7, colors: ['#e0531f', '#0f6f8a', '#e2b714', '#17181b', '#6a2ca0', '#d8dadd'], blurb: 'Wakes up three districts at a time.' }),
  V({ id: 'brawler', name: 'Dunmore Brawler', kind: 'muscle', price: 21000, len: 4.95, wid: 1.93, ht: 1.35, base: 2.9, wr: 0.35, ww: 0.28, clear: 0.17, mass: 1600, power: 11, top: 60, brake: 16, grip: 1.3, drift: 0.58, colors: ['#c2491d', '#1d2b4a', '#2f5d3a', '#17181b', '#8a1c22', '#d6a52c'], blurb: 'All torque, no manners.' }),
  V({ id: 'ridgeback', name: 'Terrane Ridgeback', kind: 'suv', price: 16500, len: 4.85, wid: 1.98, ht: 1.82, base: 2.85, wr: 0.4, ww: 0.27, clear: 0.27, mass: 2150, power: 7.8, top: 48, brake: 14, grip: 1.22, drift: 0.74, hp: 140, blurb: 'Built for trails. Used for brunch.' }),
  V({ id: 'haulmark', name: 'Dunmore Haulmark', kind: 'pickup', price: 11500, len: 5.35, wid: 1.98, ht: 1.8, base: 3.3, wr: 0.4, ww: 0.27, clear: 0.28, mass: 2050, power: 7.6, top: 46, brake: 13.5, grip: 1.16, drift: 0.66, hp: 135, blurb: 'Carries lumber, regrets, and lumber.' }),
  V({ id: 'parcel', name: 'Tansy Parcel', kind: 'van', price: 9000, len: 5.3, wid: 2.0, ht: 2.25, base: 3.25, wr: 0.36, ww: 0.24, clear: 0.24, mass: 2250, power: 6.4, top: 40, brake: 12.5, grip: 1.12, drift: 0.74, hp: 130, colors: ['#e9e8e4', '#d8dadd', '#5f7f9a', '#8a7a62', '#3c4a3a'], blurb: 'Nobody ever looks twice.' }),
  V({ id: 'wasp', name: 'Kiyora Wasp 750', kind: 'moto', price: 8800, len: 2.15, wid: 0.75, ht: 1.15, base: 1.45, wr: 0.32, ww: 0.15, clear: 0.2, mass: 330, power: 12.5, top: 64, brake: 17, grip: 1.42, drift: 0.74, hp: 60, colors: ['#e2b714', '#c2281d', '#17181b', '#1f6fae', '#e9e8e4'], blurb: 'Two wheels and a bad idea.' }),
  V({ id: 'taxi', name: 'Gridline Cab', kind: 'sedan', price: 7000, role: 'taxi', colors: ['#e8a91c'], blurb: 'Start a shift from the driver seat.' }),
  V({ id: 'cruiser', name: 'GCPD Cruiser', kind: 'sedan', price: 0, role: 'police', power: 10.6, top: 60, brake: 19, grip: 1.46, mass: 1650, hp: 130, colors: ['#e9ebee'] }),
  V({ id: 'bulwark', name: 'GCPD Bulwark', kind: 'van', price: 0, role: 'swat', len: 5.5, wid: 2.15, ht: 2.35, base: 3.3, wr: 0.44, ww: 0.3, clear: 0.3, mass: 3400, power: 8.8, top: 52, brake: 16, grip: 1.3, hp: 260, colors: ['#23272d'] }),
  V({ id: 'medic', name: 'St. Brannock Ambulance', kind: 'van', price: 0, role: 'medic', ht: 2.4, power: 7.6, top: 48, colors: ['#eef0ef'] }),
];
export const specOf = (id: string) => VEHICLES.find((v) => v.id === id) || VEHICLES[0];
