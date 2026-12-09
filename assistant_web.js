/* ===== ASSISTANT: WEB TIER =====

   What this is and is not.

   There is no free, key-less, CORS-accessible Google search API, and
   scraping Google from a browser is both blocked and against its terms,
   so this cannot be "Google results". Pretending otherwise would mean
   shipping something that looks like search and silently is not.

   What it is: Wikipedia's REST and action APIs, which are free, need no
   key, send `Access-Control-Allow-Origin: *`, and are a reasonable
   source for the general-knowledge half of what students ask — what a
   university is, where a city is, what an entrance exam covers. The
   answer is rendered on the page with the source named, dated and
   linked, so nobody has to leave the site to see where it came from.

   It is deliberately a second tier. CUETPedia's own verified data
   answers first; Wikipedia is not an authority on this year's cutoffs
   and is labelled so that nobody mistakes it for one. */

const WEB_SOURCES = [
  {
    id: 'wikipedia',
    name: 'Wikipedia',
    home: 'https://en.wikipedia.org',
    async run(q, hi) {
      const wiki = hi ? 'hi.wikipedia.org' : 'en.wikipedia.org';
      /* Search first, then pull the summary of the best title: going
         straight to a summary needs an exact page name, which a typed
         question almost never is. */
      const sr = await fetchJSON(
        `https://${wiki}/w/api.php?action=query&list=search&srsearch=`
        + encodeURIComponent(q) + '&srlimit=3&format=json&origin=*');
      const hits = sr && sr.query && sr.query.search;
      if (!hits || !hits.length) return null;

      const title = hits[0].title;
      const sum = await fetchJSON(
        `https://${wiki}/api/rest_v1/page/summary/` + encodeURIComponent(title));
      if (!sum || !sum.extract) return null;

      const url = (sum.content_urls && sum.content_urls.desktop
        && sum.content_urls.desktop.page)
        || `https://${wiki}/wiki/` + encodeURIComponent(title);
      const more = hits.slice(1).map(h =>
        `<li><a href="https://${wiki}/wiki/${encodeURIComponent(h.title)}" target="_blank" rel="noopener noreferrer">${esc0(h.title)}</a></li>`).join('');

      return {
        source: 'Wikipedia',
        title: sum.title || title,
        text: esc0(sum.extract),
        url,
        more: more ? `<ul class="webmore">${more}</ul>` : '',
      };
    },
  },
];

function esc0(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function fetchJSON(url, ms) {
  /* A tier that hangs is worse than one that fails: the student is left
     watching a spinner with no way to tell whether anything is coming. */
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms || 7000);
  try {
    const r = await fetch(url, { signal: ac.signal, credentials: 'omit' });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function webAnswer(q) {
  const hi = isHi(q);
  for (const src of WEB_SOURCES) {
    let r = null;
    try { r = await src.run(q, hi); } catch (e) { r = null; }
    if (r && r.text && r.text.length > 60) {
      return `<h4>${esc0(r.title)}</h4><p>${r.text}</p>${r.more || ''}
        <div class="src src-web"><span class="tg b">${
          L('From the web', 'वेब से')}</span> ${L('Source', 'स्रोत')}:
        <a href="${r.url}" target="_blank" rel="noopener noreferrer">${esc0(r.source)}</a>
        &middot; ${L('not CUETPedia verified data', 'CUETPedia का सत्यापित डेटा नहीं')}</div>
        <p class="muted small">${L(
          'Wikipedia is general background, not an authority on CUET dates, cutoffs or eligibility. For anything you will act on, check the official bulletin.',
          'विकिपीडिया सामान्य पृष्ठभूमि है, CUET तिथियों, कटऑफ या पात्रता पर प्रमाण नहीं। जिस पर निर्णय लेना हो, उसे आधिकारिक बुलेटिन से मिलाएँ।')}</p>`;
    }
  }
  return null;
}
