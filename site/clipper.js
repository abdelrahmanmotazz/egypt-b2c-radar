// Facebook event clipper. Reads the event page a team member already has open.
// Must stay one self-contained function: it is turned into a bookmark with toString(),
// and Facebook's security policy may block loading a second script from our site.
function radarClip(radarUrl) {
  const id = (location.pathname.match(/^\/events\/(?!explore\/)(?:.*\/)?(\d{6,})(?:\/|$)/) || [])[1];
  if (!/(^|\.)facebook\.com$/.test(location.hostname) || !id) {
    alert('Open a Facebook event page first, then click this bookmark.');
    return null;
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

  const event = {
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
  };
  if (radarUrl) open(radarUrl + '#add=' + encodeURIComponent(JSON.stringify(event)), '_blank');
  return event;
}
