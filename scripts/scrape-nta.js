// scripts/scrape-nta.js
// Runs daily in GitHub Actions. Scrapes the official NTA CUET pages,
// extracts new notice titles and links, and writes:
//   data/notifications.json  — the Live Updates feed
//   data/content.json        — site-wide live content the page reads on load
// No API key. No cost. Free tier of GitHub Actions is ample (~10s per run).

const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const SOURCES = [
  { name: 'NTA CUET', url: 'https://nta.gov.in/exams/cuet' },
  { name: 'CUET UG Portal', url: 'https://cuet.nta.nic.in' },
  { name: 'NTA main', url: 'https://nta.ac.in' }
];

const DATA = path.join(__dirname, '..', 'data');
const OUT_NOTIF = path.join(DATA, 'notifications.json');
const OUT_CONTENT = path.join(DATA, 'content.json');

function istDate() {
  return new Date().toLocaleDateString('en-GB', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric'
  });
}

// Words that mark a link as a genuine CUET notice rather than site furniture
const SIGNAL = [
  'cuet', 'public notice', 'information bulletin', 'bulletin',
  'registration', 'application', 'admit card', 'city intimation',
  'answer key', 'result', 'scorecard', 'schedule', 'correction',
  'exam date', 'advisory', 'press release'
];
const NOISE = [
  'login', 'sign in', 'contact', 'privacy', 'disclaimer', 'sitemap',
  'screen reader', 'accessibility', 'feedback', 'rti', 'tender', 'career'
];

async function scrapeOne(src) {
  const out = [];
  try {
    const r = await fetch(src.url, {
      headers: { 'User-Agent': 'CUETPedia-bot/1.0 (+contact: your@email.com)' },
      redirect: 'follow'
    });
    if (!r.ok) { console.warn(`${src.name}: HTTP ${r.status}`); return out; }
    const $ = cheerio.load(await r.text());

    $('a').each((_, el) => {
      const text = ($(el).text() || '').trim().replace(/\s+/g, ' ');
      const href = $(el).attr('href') || '';
      if (!text || text.length < 14 || text.length > 230) return;

      const low = (text + ' ' + href).toLowerCase();
      if (NOISE.some(n => low.includes(n))) return;
      if (!SIGNAL.some(s => low.includes(s))) return;
      // require a CUET signal somewhere, so we don't pull in other NTA exams
      if (!low.includes('cuet')) return;

      let abs;
      try { abs = new URL(href, src.url).href; } catch { return; }

      out.push({
        tag: 'NEW',
        t: text.slice(0, 200),
        d: istDate(),
        body: `Picked up automatically from ${src.name}.`,
        url: abs,
        isnew: 1,
        _key: text.slice(0, 70).toLowerCase().replace(/[^a-z0-9]+/g, '_')
      });
    });
  } catch (e) {
    console.error(`${src.name} failed: ${e.message}`);
  }
  return out;
}

function loadJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}

async function main() {
  const scraped = (await Promise.all(SOURCES.map(scrapeOne))).flat();

  // de-dupe within this run
  const seen = new Set();
  const fresh = scraped.filter(i => {
    if (seen.has(i._key)) return false;
    seen.add(i._key);
    return true;
  }).slice(0, 12);

  // merge with what we already had, demoting old NEW entries to ARCHIVE
  const prev = loadJson(OUT_NOTIF, { notifications: [] });
  const prevKeys = new Set(fresh.map(f => f._key));
  const carried = (prev.notifications || [])
    .filter(n => {
      const k = (n.t || '').slice(0, 70).toLowerCase().replace(/[^a-z0-9]+/g, '_');
      return !prevKeys.has(k);
    })
    .map(n => ({ ...n, tag: n.tag === 'NEW' ? 'ARCHIVE' : (n.tag || 'ARCHIVE'), isnew: 0 }));

  const merged = [...fresh.map(({ _key, ...r }) => r), ...carried].slice(0, 30);

  const notif = {
    lastSync: istDate(),
    lastSyncISO: new Date().toISOString(),
    sources: SOURCES.map(s => s.url),
    freshCount: fresh.length,
    notifications: merged
  };
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(OUT_NOTIF, JSON.stringify(notif, null, 2));

  // content.json — what the page reads for its live banner and status
  const content = {
    lastSync: istDate(),
    lastSyncISO: new Date().toISOString(),
    sources: SOURCES.map(s => s.url),
    notifications: merged,
    banner: fresh.length
      ? `<b>${fresh.length} new NTA notice${fresh.length > 1 ? 's' : ''} detected</b> on ${istDate()}. See the Live Updates tab.`
      : `No new NTA notices detected as of ${istDate()}.`
  };
  fs.writeFileSync(OUT_CONTENT, JSON.stringify(content, null, 2));

  console.log(`Wrote ${merged.length} notifications (${fresh.length} fresh) at ${istDate()}.`);
}

main().catch(e => { console.error(e); process.exit(1); });
