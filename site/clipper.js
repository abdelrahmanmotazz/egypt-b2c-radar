// Event clipper. Reads the page a team member already has open: Facebook events in full,
// and on any other page the event data it publishes, or its title, link and the selected text.
// Must stay one self-contained function: it is turned into a bookmark with toString(),
// and Facebook's security policy may block loading a second script from our site.
function radarClip(radarUrl) {
  const id = (location.pathname.match(/^\/events\/(?!explore\/)(?:.*\/)?(\d{6,})(?:\/|$)/) || [])[1];
  const send = (event) => {
    if (radarUrl) open(radarUrl + '#add=' + encodeURIComponent(JSON.stringify(event)), '_blank');
    return event;
  };
  if (/(^|\.)facebook\.com$/.test(location.hostname) && !id && /^\/events\/?/.test(location.pathname)) {
    alert('Open one Facebook event first, then click this bookmark.');
    return null;
  }
  if (!/(^|\.)facebook\.com$/.test(location.hostname) || !id) {
    const short = (v, n) => (typeof v === 'string' && v.trim() ? [...v.trim()].slice(0, n).join('') : null);
    const meta = (k) => (document.querySelector('meta[property="' + k + '"], meta[name="' + k + '"]') || {}).content;
    const events = [];
    const find = (o) => {
      if (!o || typeof o !== 'object') return;
      if (!Array.isArray(o) && [].concat(o['@type']).some((t) => /Event$/.test(t)) && o.name && o.startDate) events.push(o);
      for (const k in o) find(o[k]);
    };
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try { find(JSON.parse(s.textContent)); } catch (e) { /* not JSON we can read */ }
    }
    const link = new URL(location.href);
    link.hash = '';
    for (const k of [...link.searchParams.keys()]) if (/^(utm_|fbclid|igsh|gclid)/.test(k)) link.searchParams.delete(k);
    const selected = short(String(getSelection()), 1500);
    // A list page carries many events. Only a page about one event fills in its date.
    const e = events.length === 1 ? events[0] : {};
    const at = [].concat(e.location || [])[0] || {};
    const address = at.address && typeof at.address === 'object'
      ? [at.address.streetAddress, at.address.addressLocality, at.address.addressRegion].filter((x) => typeof x === 'string').join(', ') : at.address;
    return send({
      url: link.href,
      // A post has no event title, only a caption, so the title stays empty there.
      title: short(e.name, 200) || (/(^|\.)(instagram|facebook)\.com$/.test(link.hostname) ? null : short(meta('og:title') || document.title, 200)),
      start: short(e.startDate, 40), end: short(e.endDate, 40), when_text: null,
      place: short(at.name, 200), address: short(address, 300),
      is_online: /Online/.test(e.eventAttendanceMode || ''), is_canceled: /Cancel/.test(e.eventStatus || ''), registration_url: null,
      description: selected || short(e.description, 1500) || short(meta('og:description') || meta('description'), 1500),
      hosts: [...new Set([].concat(e.organizer || []).map((h) => short(h && h.name, 200)).filter(Boolean))],
      found: events.length,
    });
  }

  // 1) Data Facebook embeds in the page. Only objects carrying this event's id are used,
  //    because the page also embeds "suggested events".
  const own = [], times = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (!Array.isArray(o)) {
      if (o.id === id) own.push(o);
      if (o.start_timestamp && o.end_timestamp) times.push(o);
    }
    for (const k in o) walk(o[k]);
  };
  for (const s of document.querySelectorAll('script[type="application/json"]')) {
    if (!s.textContent.includes(id) && !s.textContent.includes('end_timestamp')) continue;
    try { walk(JSON.parse(s.textContent)); } catch (e) { /* not JSON we can read */ }
  }
  const pick = (k) => (own.find((o) => o[k] !== undefined && o[k] !== null) || {})[k];
  const start = pick('start_timestamp');
  const end = pick('end_timestamp') || (times.find((t) => t.start_timestamp === start) || {}).end_timestamp;
  const iso = (t) => (t ? new Date(t * 1000).toISOString() : null);
  const place = pick('event_place') || {};

  // 2) What is visible on screen. Position based, so it does not depend on the page language:
  //    the line above the title is the date, the line below it is the place.
  const main = document.querySelector('[role="main"]');
  const heading = main && main.querySelector('h1, h2, [role="heading"]');
  const shown = heading ? heading.innerText.trim() : '';
  const lines = main ? main.innerText.split('\n').map((l) => l.trim()).filter(Boolean) : [];
  const at = shown ? lines.indexOf(shown) : -1;

  return send({
    url: 'https://www.facebook.com/events/' + id + '/',
    title: pick('name') || shown || null,
    start: iso(start),
    end: iso(end),
    when_text: pick('day_time_sentence') || (at > 0 ? lines[at - 1] : null),
    place: place.contextual_name || place.name || (at >= 0 ? lines[at + 1] : null) || null,
    address: pick('one_line_address') || null,
    is_online: pick('is_online') ?? null,
    is_canceled: pick('is_canceled') ?? null,
    registration_url: pick('event_buy_ticket_url') || null,
    description: [...((pick('event_description') || {}).text || '')].slice(0, 1500).join('') || null,
    hosts: (pick('event_hosts_that_can_view_guestlist') || []).map((h) => h.name).filter(Boolean),
  });
}
