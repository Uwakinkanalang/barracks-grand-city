/** Something to watch: a YouTube video or playlist, a Vimeo video, a Twitch channel, recording or clip, a video on one of a few other sites, a video file somewhere on the internet, or a film on the device of whoever put it on. */
export interface Show { k: 'youtube' | 'vimeo' | 'twitch' | 'tiktok' | 'streamable' | 'facebook' | 'drive' | 'archive' | 'file' | 'device'; v: string; list?: string; /** The videos of a mix in order. YouTube shuffles it anew for every viewer, so whoever puts it on shares theirs. */ ids?: string[]; /** The key of an unlisted Vimeo video. */ h?: string }
export function tune(text: string): { show: Show; at: number; why?: undefined } | { why: string; show?: undefined; at?: undefined };
export function isPublic(inst: string): boolean;
export function cleanShow(o: unknown): Show | null;
export function siteOf(s: Show): string;
export function quiet(s: Show): boolean;
export function frameOf(s: Show, o?: { at?: number; host?: string; origin?: string }): string;
export function moment(o: { pos: number; paused: boolean; since: number }, now: number): number;
