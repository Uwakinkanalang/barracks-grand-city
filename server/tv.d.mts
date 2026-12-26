/** Something to watch: a YouTube video or playlist, a Vimeo video, a Twitch channel, recording or clip, or a video file. */
export interface Show { k: 'youtube' | 'vimeo' | 'twitch' | 'file'; v: string; list?: string; /** The key of an unlisted Vimeo video. */ h?: string }
export function tune(text: string): { show: Show; at: number; why?: undefined } | { why: string; show?: undefined; at?: undefined };
export function cleanShow(o: unknown): Show | null;
export function siteOf(s: Show): string;
export function frameOf(s: Show, o?: { at?: number; host?: string; origin?: string }): string;
export function moment(o: { pos: number; paused: boolean; since: number }, now: number): number;
