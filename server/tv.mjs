// What the televisions in people's homes can show. The game reads pasted links with it, and the server checks what one player sends to another.
const VIDEO = /^[\w-]{11}$/, /* playlists, everything from one channel, albums, and the mixes that go on forever */ LIST = /^(PL|UU|FL|OLAK|RD)[\w-]{8,60}$/, LONG = 500;
const KINDS = 'YouTube, Vimeo, Twitch, TikTok, Facebook and Google Drive links work, and so do links to video files.', NONE = 'That page has no video. Open the video first, then copy its link.', SHORT = 'Open the video first, then copy the full address from the top of the browser.';
/** Sites that only play their videos on their own pages. */
const SHUT = { 'netflix.com': 'Netflix', 'disneyplus.com': 'Disney+', 'primevideo.com': 'Prime Video', 'max.com': 'HBO Max', 'hbomax.com': 'HBO Max', 'hulu.com': 'Hulu', 'tv.apple.com': 'Apple TV', 'iwanttfc.com': 'iWantTFC', 'viu.com': 'Viu', 'wetv.vip': 'WeTV', 'iq.com': 'iQIYI', 'crunchyroll.com': 'Crunchyroll', 'dailymotion.com': 'Dailymotion', 'dai.ly': 'Dailymotion', 'instagram.com': 'Instagram', 'x.com': 'X', 'twitter.com': 'X' };
/** Sites for adults. Guests and passers-by of any age can see a television. */
const ADULT = /porn|xvideos|xnxx|xhamster|redtube|tube8|phncdn|hentai|chaturbate|stripchat|onlyfans|brazzers|spankbang|livejasmin|bongacams|rule34|motherless|\.(xxx|porn|adult|sex)$/i;
/** 95, 95s or 1h2m3s, in seconds. */
const clock = (t) => { const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t || ''); return m ? Math.min(86400, (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)) : 0; };
/** Only sites with a real name. A bare number or a name without a dot would point into the viewer's own network. */
const named = (h) => /^[a-z0-9.-]+\.[a-z][a-z0-9-]*[a-z0-9]$/i.test(h) && !/\.(local|localhost|internal|lan|home|arpa|test)$/i.test(h);
const film = (v) => { let u; try { u = new URL(v); } catch { return 'That is not a link.'; } if (u.protocol !== 'https:') return 'Only links that start with https can play here.'; if (u.username || u.password) return 'That link has a password in it. Use one without.'; if (!named(u.hostname)) return 'That address only works on your own computer or network.'; if (ADULT.test(u.hostname)) return 'That site is not on the TV. Try another link.'; return u.href.length > LONG ? 'That link is too long.' : ''; };

/** Turn whatever someone pasted into something to watch, or say in `why` what is wrong with it. */
export function tune(text) {
  const s = String(text || '').trim(), no = (why) => ({ why }); if (!s) return no('Paste a link first.');
  const full = /^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[a-z0-9.-]+:\d+(\/|$)/i.test(s) ? s : 'https://' + s; let u; try { u = new URL(full); } catch { return no('That is not a link. Copy the address of a video and paste it here.'); }
  if (!/^https?:$/.test(u.protocol) || !(u.hostname.includes('.') || u.hostname.includes(':') || u.hostname === 'localhost')) return no('That is not a link. Copy the address of a video and paste it here.');
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, ''), path = u.pathname.split('/').filter(Boolean), q = u.searchParams, at = clock(q.get('t') || q.get('start') || u.hash.replace(/^#t=/, '')), ok = (show, from = at) => ({ show, at: from });
  if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    const v = host === 'youtu.be' ? path[0] : path[0] === 'watch' ? q.get('v') : ['shorts', 'live', 'embed', 'v'].includes(path[0]) ? path[1] : '', l = LIST.test(q.get('list') || '') ? { list: q.get('list') } : {}; if (VIDEO.test(v || '')) return ok({ k: 'youtube', v, ...l }); if (/^(WL|LL|LM)$/.test(q.get('list') || '')) return no('That playlist is private, so only you can see it. Use a public one.'); return l.list ? ok({ k: 'youtube', v: '', ...l }, 0) : no(NONE);
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') { const i = path.findIndex((p) => /^\d{5,12}$/.test(p)); if (i < 0) return no(NONE); const h = q.get('h') || path[i + 1] || ''; return ok({ k: 'vimeo', v: path[i], ...(/^[0-9a-f]{6,20}$/i.test(h) ? { h } : {}) }); }
  if (host === 'twitch.tv' || host === 'clips.twitch.tv') { const v = host === 'clips.twitch.tv' ? 'clip/' + (path[0] || '') : path[0] === 'videos' ? 'videos/' + (path[1] || '') : path[1] === 'clip' ? 'clip/' + (path[2] || '') : (path[0] || '').toLowerCase(), s2 = cleanShow({ k: 'twitch', v }); return s2 ? ok(s2) : no('That page has no video. Open the channel or video first, then copy its link.'); }
  const of = (site) => host === site || host.endsWith('.' + site), some = (k, v, why = NONE, from = at) => { const show = cleanShow({ k, v: v || '' }); return show ? ok(show, from) : no(why); };
  if (of('tiktok.com')) return some('tiktok', path[path.indexOf('video') + 1]?.match(/^\d+/)?.[0] || (path[0] === 'v' ? path[1]?.match(/^\d+/)?.[0] : ''), SHORT);
  if (of('streamable.com')) return some('streamable', ['e', 'o', 's'].includes(path[0]) ? path[1] : path[0]);
  if (of('facebook.com') || of('fb.watch')) return some('facebook', q.get('v') || (path[0] === 'reel' ? path[1] : path.includes('videos') ? path.findLast((p) => /^\d+$/.test(p)) : ''), SHORT);
  if (of('drive.google.com')) return some('drive', path[0] === 'file' ? path[2] : q.get('id'), 'Open the file in Google Drive first, then copy its link. It has to be shared with anyone who has the link.', 0);
  if (of('archive.org') && path[0] !== 'download') return some('archive', ['details', 'embed'].includes(path[0]) ? path[1] : '');
  if (of('dropbox.com')) { q.delete('dl'); q.set('raw', '1'); }
  const shut = Object.keys(SHUT).find(of); if (shut) return no(`${SHUT[shut]} only plays its videos on its own pages. ${KINDS}`);
  const why = film(u.href); return why ? no(why) : ok({ k: 'file', v: u.href });
}
/** Rebuild what a client says it is watching, field by field. */
export function cleanShow(o) {
  const v = o?.v, k = o?.k; if (typeof v !== 'string' || v.length > LONG) return null;
  if (k === 'youtube') { const list = o.list === undefined ? '' : o.list; if (list !== '' && !(typeof list === 'string' && LIST.test(list))) return null; const ids = list && Array.isArray(o.ids) ? [...new Set(o.ids.slice(0, 100).filter((i) => typeof i === 'string' && VIDEO.test(i)))] : []; return VIDEO.test(v) || (v === '' && list) ? { k, v, ...(list ? { list } : {}), ...(ids.length > 1 ? { ids } : {}) } : null; }
  if (k === 'vimeo') return /^\d{5,12}$/.test(v) ? { k, v, ...(typeof o.h === 'string' && /^[0-9a-f]{6,20}$/i.test(o.h) ? { h: o.h } : {}) } : null;
  if (k === 'twitch') return /^(\w{3,25}|videos\/\d{2,14}|clip\/[\w-]{2,100})$/.test(v) ? { k, v } : null;
  if (k in IDS && Object.hasOwn(IDS, k)) return IDS[k].test(v) ? { k, v } : null;
  if (k === 'file') return film(v) ? null : { k, v }; return null;
}
/** What the number of a video looks like on each site. A film from someone's own device only has a made-up number, so nobody else learns its name. */
const IDS = { tiktok: /^\d{8,24}$/, streamable: /^[a-z0-9]{2,12}$/i, facebook: /^\d{6,24}$/, drive: /^[\w-]{20,80}$/, archive: /^[a-z0-9][\w.-]{2,99}$/i, device: /^[\w-]{6,24}$/ };
/** Places with a television that anyone can walk into: the shops, the gym, the businesses and the lobbies of hotels. */
export const isPublic = (inst) => /^(store|gun|clothes|food|gym|salon|pets|biz:[a-z]{2,20}|lobby:[a-z0-9]{2,20})$/.test(inst);
/** Where the picture comes from, for people to read. */
export const siteOf = (s) => (s.k === 'file' ? new URL(s.v).hostname : { youtube: 'YouTube', vimeo: 'Vimeo', twitch: 'Twitch', tiktok: 'TikTok', streamable: 'Streamable', facebook: 'Facebook', drive: 'Google Drive', archive: 'Internet Archive', device: 'Your own device' }[s.k]);
/** Players that never say how far they are and take no orders. Everyone uses the buttons in the picture itself. */
export const quiet = (s) => ['twitch', 'facebook', 'drive', 'archive'].includes(s.k);
/** The address of the player to show, starting `at` seconds in. */
export function frameOf(s, { at = 0, host = 'localhost', origin = '' } = {}) {
  const t = Math.floor(at), q = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')).toString();
  if (s.k === 'youtube') { const i = s.ids ? s.ids.indexOf(s.v) : -1; return `https://www.youtube-nocookie.com/embed/${s.v || 'videoseries'}?${q({ ...(i < 0 ? { list: s.list } : { playlist: [...s.ids.slice(i), ...s.ids.slice(0, i)].join() }), start: t || undefined, autoplay: 1, playsinline: 1, rel: 0, enablejsapi: 1, origin })}`; }
  if (s.k === 'vimeo') return `https://player.vimeo.com/video/${s.v}?${q({ h: s.h, autoplay: 1, playsinline: 1, dnt: 1 })}${t ? `#t=${t}s` : ''}`;
  if (s.k === 'twitch') { const [a, b] = s.v.split('/'); return a === 'clip' ? `https://clips.twitch.tv/embed?${q({ clip: b, parent: host, autoplay: true })}` : `https://player.twitch.tv/?${q({ ...(b ? { video: b, time: t ? `${Math.floor(t / 3600)}h${Math.floor(t / 60) % 60}m${t % 60}s` : undefined } : { channel: a }), parent: host, autoplay: true })}`; }
  if (s.k === 'tiktok') return `https://www.tiktok.com/player/v1/${s.v}?${q({ autoplay: 1, rel: 0, description: 0, music_info: 0 })}`;
  if (s.k === 'streamable') return `https://streamable.com/e/${s.v}?${q({ autoplay: 1, loop: 0 })}`;
  if (s.k === 'facebook') return `https://www.facebook.com/plugins/video.php?${q({ href: `https://www.facebook.com/watch/?v=${s.v}`, show_text: false, autoplay: true, t: t || undefined, width: 1280 })}`;
  if (s.k === 'drive') return `https://drive.google.com/file/d/${s.v}/preview`;
  if (s.k === 'archive') return `https://archive.org/embed/${s.v}?${q({ autoplay: 1, start: t || undefined })}`;
  return s.v;
}
/** How far in everyone should be by now. */
export const moment = (o, now) => o.pos + (o.paused ? 0 : Math.max(0, now - o.since) / 1000);
