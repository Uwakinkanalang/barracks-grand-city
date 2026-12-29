import { FOODS } from '../../server/pantry.mjs';
import { money } from '../core/math';
import { OUTFITS } from '../render/characters';
import type { Mark } from '../ui/marks';
import type { RoomKind } from '../world/interiors';
import { WEAPONS } from './combat';
import { DAY_PASS, MEMBERSHIP } from './economy';
import { CUT, DYE } from './salon';

/** What the television in a shop shows while nobody has put anything on. */
export interface Advert { big: string; small: string; mark: Mark; color: string }
const outfit = (id: string, line: string, color: string): Advert => { const o = OUTFITS.find((q) => q.id === id)!; return { big: o.name, small: `${line} ${money(o.price)}`, mark: 'shirt', color }; }, yours = (color: string): Advert => ({ big: 'Your turn', small: 'Anyone here can put a video on this screen.', mark: 'smile', color });
export const ADS: Partial<Record<RoomKind, Advert[]>> = {
  store: [{ big: FOODS.cola.name, small: `Ice cold and wide awake. ${money(FOODS.cola.price)}`, mark: 'drink', color: '#e0563a' }, { big: 'Feed the fridge', small: `Rice ${money(FOODS.ricebag.price)}. Eggs ${money(FOODS.eggs.price)}. Noodles ${money(FOODS.noodlepack.price)}.`, mark: 'cart', color: '#7fe0a0' }, { big: 'Open. Always.', small: 'Suki 24 has never found the key to the door.', mark: 'key', color: '#ffc53a' }, yours('#6fd0f0')],
  gun: [{ big: WEAPONS.bat.name, small: `Never needs reloading. ${money(WEAPONS.bat.price)}`, mark: 'gun', color: '#d9a25a' }, { big: WEAPONS.pistol.name, small: `Small. Loud. Yours for ${money(WEAPONS.pistol.price)}`, mark: 'gun', color: '#c9cfae' }, { big: 'Wear the vest', small: 'Our armor customers keep coming back. That is the point.', mark: 'badge', color: '#e8745a' }, yours('#e8d27a')],
  clothes: [outfit('track', 'Fast even when you are not.', '#c79bff'), outfit('suit', 'For the meeting after the meeting.', '#e8d27a'), outfit('tank', 'It is thirty-six degrees out.', '#ff9a7a'), yours('#8fd8c8')],
  food: [{ big: 'House special', small: 'Nobody has ever finished one quietly.', mark: 'burger', color: '#ffb04a' }, { big: 'Smash burger', small: 'Smashed with feeling, twice.', mark: 'burger', color: '#ff7a55' }, { big: 'Bottomless coffee', small: 'We looked. There is no bottom.', mark: 'drink', color: '#d8b98a' }, yours('#7fe0a0')],
  salon: [{ big: 'Two Block', small: `Everyone's cousin has one. ${money(CUT)}`, mark: 'scissors', color: '#ff9ab0' }, { big: 'New color', small: `Your lola will have opinions. ${money(DYE)}`, mark: 'drop', color: '#8fd8ff' }, { big: 'No appointment', small: 'Sit down. We will talk about basketball.', mark: 'ball', color: '#ffc06a' }, yours('#8fd8c8')],
  pets: [{ big: 'Alaga Pet Shop', small: 'They choose you. We only do the paperwork.', mark: 'bone', color: '#ffc46a' }, { big: 'Ask for the black cat', small: 'Good luck, and only a little mischief.', mark: 'smile', color: '#d8b23a' }, { big: 'Baby carabao', small: 'Free parking for the first ten years.', mark: 'home', color: '#8fd8c8' }, yours('#ff9a7a')],
  gym: [{ big: 'Bakal Gym', small: `Day pass ${money(DAY_PASS)}. The mirrors are free.`, mark: 'weights', color: '#e2b714' }, { big: 'Members for life', small: `${money(MEMBERSHIP)} once, and no more excuses.`, mark: 'person', color: '#ff7a55' }, { big: 'Six good sets', small: 'After that, go home and eat.', mark: 'bolt', color: '#6fd0f0' }, yours('#d8d2c2')],
  kitchen: [{ big: 'Pancit Republic', small: 'Open late. Very, very late.', mark: 'bowl', color: '#ffb04a' }, { big: 'Long noodles', small: 'For a long life. No refunds on the second part.', mark: 'bowl', color: '#ff6a4a' }, { big: 'The wok never rests', small: 'Neither does the cook.', mark: 'drop', color: '#ffd98a' }, yours('#7fe0a0')],
  lobby: [{ big: 'Three hours', small: 'Or the whole night. Nobody at the desk is counting. The computer is.', mark: 'bed', color: '#ff9a7a' }, { big: 'Room service', small: 'Pick up the phone. Tapsilog at three in the morning is a human right.', mark: 'bowl', color: '#ffc06a' }, { big: 'Lost your key card?', small: 'It is in your other pocket. It always is.', mark: 'key', color: '#8fd8c8' }, yours('#e8d27a')],
  club: [{ big: 'Club Magdamag', small: 'Until morning means until morning.', mark: 'drink', color: '#ff5aa8' }, { big: 'Last call', small: 'There is no last call.', mark: 'bolt', color: '#5ae0ff' }, { big: 'On the floor', small: 'Dance now. Explain later.', mark: 'person', color: '#b98aff' }, yours('#ffe14a')],
};
const TURN = 8000;
/** The advert on now. It follows the clock, so everyone in the shop sees the same one. */
export function advertAt(kind: RoomKind, now: number): Advert | null { const l = ADS[kind]; return l ? l[Math.floor(now / TURN) % l.length] : null; }
