// What the televisions in people's homes can show. The game reads pasted links with it, and the server checks what one player sends to another.
const VIDEO = /^[\w-]{11}$/, LIST = /^(PL|UU|FL|OLAK)[\w-]{8,60}$/, FILM = /\.(mp4|m4v|webm|ogv|mov)$/i, LONG = 500;
const KINDS = 'YouTube, Vimeo and Twitch links work, and so do links that end in .mp4 or .webm.';
/** 95, 95s or 1h2m3s, in seconds. */
const clock = (t) => { const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t || ''); return m ? Math.min(86400, (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)) : 0; };
/** Only sites with a real name. A bare number or a name without a dot would point into the viewer's own network. */
const named = (h) => /^[a-z0-9.-]+\.[a-z][a-z0-9-]*[a-z0-9]$/i.test(h) && !/\.(local|localhost|internal|lan|home|arpa|test)$/i.test(h);
const film = (v) => { let u; try { u = new URL(v); } catch { return 'That is not a link.'; } if (u.protocol !== 'https:') return 'Only links that start with https can play here.'; if (u.username || u.password) return 'That link has a password in it. Use one without.'; if (!named(u.hostname)) return 'That address only works on your own computer or network.'; if (!FILM.test(u.pathname)) return `That site does not let its videos play here. ${KINDS}`; return u.href.length > LONG ? 'That link is too long.' : ''; };

/** Turn whatever someone pasted into something to watch, or say in `why` what is wrong with it. */
export function tune(text) {
  const s = String(text || '').trim(), no = (why) => ({ why }); if (!s) return no('Paste a link first.');
  const full = /^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[a-z0-9.-]+:\d+(\/|$)/i.test(s) ? s : 'https://' + s; let u; try { u = new URL(full); } catch { return no('That is not a link. Copy the address of a video and paste it here.'); }
  if (!/^https?:$/.test(u.protocol) || !(u.hostname.includes('.') || u.hostname.includes(':') || u.hostname === 'localhost')) return no('That is not a link. Copy the address of a video and paste it here.');
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, ''), path = u.pathname.split('/').filter(Boolean), q = u.searchParams, at = clock(q.get('t') || q.get('start') || u.hash.replace(/^#t=/, '')), ok = (show, from = at) => ({ show, at: from });
  if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    const v = host === 'youtu.be' ? path[0] : path[0] === 'watch' ? q.get('v') : ['shorts', 'live', 'embed', 'v'].includes(path[0]) ? path[1] : '', l = LIST.test(q.get('list') || '') ? { list: q.get('list') } : {}; if (VIDEO.test(v || '')) return ok({ k: 'youtube', v, ...l }); return l.list ? ok({ k: 'youtube', v: '', ...l }, 0) : no('That page has no video. Open the video first, then copy its link.');
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') { const i = path.findIndex((p) => /^\d{5,12}$/.test(p)); if (i < 0) return no('That page has no video. Open the video first, then copy its link.'); const h = q.get('h') || path[i + 1] || ''; return ok({ k: 'vimeo', v: path[i], ...(/^[0-9a-f]{6,20}$/i.test(h) ? { h } : {}) }); }
  if (host === 'twitch.tv' || host === 'clips.twitch.tv') { const v = host === 'clips.twitch.tv' ? 'clip/' + (path[0] || '') : path[0] === 'videos' ? 'videos/' + (path[1] || '') : path[1] === 'clip' ? 'clip/' + (path[2] || '') : (path[0] || '').toLowerCase(), s2 = cleanShow({ k: 'twitch', v }); return s2 ? ok(s2) : no('That page has no video. Open the channel or video first, then copy its link.'); }
  const why = film(u.href); return why ? no(why) : ok({ k: 'file', v: u.href });
}
/** Rebuild what a client says it is watching, field by field. */
export function cleanShow(o) {
  const v = o?.v, k = o?.k; if (typeof v !== 'string' || v.length > LONG) return null;
  if (k === 'youtube') { const list = o.list === undefined ? '' : o.list; if (list !== '' && !(typeof list === 'string' && LIST.test(list))) return null; return VIDEO.test(v) || (v === '' && list) ? { k, v, ...(list ? { list } : {}) } : null; }
  if (k === 'vimeo') return /^\d{5,12}$/.test(v) ? { k, v, ...(typeof o.h === 'string' && /^[0-9a-f]{6,20}$/i.test(o.h) ? { h: o.h } : {}) } : null;
  if (k === 'twitch') return /^(\w{3,25}|videos\/\d{2,14}|clip\/[\w-]{2,100})$/.test(v) ? { k, v } : null;
  if (k === 'file') return film(v) ? null : { k, v }; return null;
}
/** Where the picture comes from, for people to read. */
export const siteOf = (s) => (s.k === 'file' ? new URL(s.v).hostname : { youtube: 'YouTube', vimeo: 'Vimeo', twitch: 'Twitch' }[s.k]);
/** The address of the player to show, starting `at` seconds in. */
export function frameOf(s, { at = 0, host = 'localhost', origin = '' } = {}) {
  const t = Math.floor(at), q = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')).toString();
  if (s.k === 'youtube') return `https://www.youtube-nocookie.com/embed/${s.v || 'videoseries'}?${q({ list: s.list, start: t || undefined, autoplay: 1, playsinline: 1, rel: 0, enablejsapi: 1, origin })}`;
  if (s.k === 'vimeo') return `https://player.vimeo.com/video/${s.v}?${q({ h: s.h, autoplay: 1, playsinline: 1, dnt: 1 })}${t ? `#t=${t}s` : ''}`;
  if (s.k === 'twitch') { const [a, b] = s.v.split('/'); return a === 'clip' ? `https://clips.twitch.tv/embed?${q({ clip: b, parent: host, autoplay: true })}` : `https://player.twitch.tv/?${q({ ...(b ? { video: b, time: t ? `${Math.floor(t / 3600)}h${Math.floor(t / 60) % 60}m${t % 60}s` : undefined } : { channel: a }), parent: host, autoplay: true })}`; }
  return s.v;
}
/** How far in everyone should be by now. */
export const moment = (o, now) => o.pos + (o.paused ? 0 : Math.max(0, now - o.since) / 1000);
