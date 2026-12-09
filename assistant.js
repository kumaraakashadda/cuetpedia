/* ===== ASSISTANT RETRIEVAL =====

   The assistant used to search KB alone — 17 entries — while the site
   holds roughly 250 answerable records across courses, colleges,
   universities, cutoffs, subject codes, quotas and the FAQ. Half of a
   sample of ordinary student questions missed, and every miss was
   answerable from data already shipped: the NIRF rank of Miranda House,
   the hostel position at Gargi, the subject code for Physics.

   So this searches everything, answers from the verified record, names
   the dataset it came from and its last-verified date, and links to the
   page on the site that shows it in full. Nothing here invents: if no
   record scores high enough, it says so rather than producing a
   confident sentence out of a weak match. */

const STOP = new Set(('a an the is are was were do does did of for in on at to from '
  + 'what which who whom whose how when where why can could should would will shall '
  + 'i me my we us our you your it its and or but if then than that this these those '
  + 'tell give show about with have has had be been being get got need want me please '
  + 'kya hai hain kaise kab kaun kitna kitni konsa konsi mujhe mera meri ka ki ke ko '
  + 'me mein se par aur ya nahi hoga hogi kare karen bata batao').split(' '));

/* The words a student actually uses, mapped onto the words the data uses. */
const SYN = {
  fee: ['fee', 'fees', 'cost', 'costs', 'price', 'tuition', 'expensive', 'cheap',
        'cheapest', 'affordable', 'शुल्क', 'फीस', 'लागत', 'सस्ता'],
  cutoff: ['cutoff', 'cutoffs', 'closing', 'score', 'marks', 'merit', 'कटऑफ',
           'कटऑफ़', 'क्लोज़िंग', 'अंक', 'मेरिट'],
  rank: ['rank', 'ranking', 'nirf', 'best', 'top', 'rated', 'रैंक', 'रैंकिंग', 'सर्वश्रेष्ठ'],
  hostel: ['hostel', 'accommodation', 'residence', 'stay', 'हॉस्टल', 'छात्रावास'],
  code: ['code', 'codes', 'subject code', 'कोड'],
  women: ['women', 'girls', 'female', 'womens', 'ladies', 'महिला', 'छात्रा', 'लड़कियों'],
  quota: ['quota', 'reservation', 'category', 'relaxation', 'कोटा', 'आरक्षण', 'श्रेणी', 'छूट'],
  hindi: ['hindi medium', 'hindi-medium', 'hindi', 'हिंदी माध्यम', 'हिंदी'],
  campus: ['campus', 'north', 'south', 'कैंपस', 'परिसर'],
  eligible: ['eligible', 'eligibility', 'require', 'required', 'need', 'needed',
             'पात्रता', 'ज़रूरी', 'आवश्यक'],
};

/* Hindi-medium students type college and university names in Devanagari
   while the data stores them in Latin, as official lists do. Without a
   bridge "मिरांडा हाउस रैंक" matched nothing at all, which made the
   assistant look broken to exactly the audience the Hindi edition of the
   site is for. The query is expanded, not the data, so the records stay
   as published. */
const HI_ALIAS = {
  'हिंदू': 'Hindu College', 'हिन्दू': 'Hindu College',
  'मिरांडा': 'Miranda House', 'मिराण्डा': 'Miranda House',
  'हंसराज': 'Hans Raj College', 'हंस राज': 'Hans Raj College',
  'किरोड़ीमल': 'Kirori Mal College', 'किरोड़ी': 'Kirori Mal College',
  'स्टीफंस': "St. Stephen's College", 'स्टीफन': "St. Stephen's College",
  'रामजस': 'Ramjas College', 'गार्गी': 'Gargi College',
  'दौलत राम': 'Daulat Ram College', 'दौलतराम': 'Daulat Ram College',
  'वेंकटेश्वर': 'Sri Venkateswara College', 'वेंकटेश्वरा': 'Sri Venkateswara College',
  'जाकिर': 'Zakir Husain Delhi College', 'ज़ाकिर': 'Zakir Husain Delhi College',
  'भगत सिंह': 'Shaheed Bhagat Singh College',
  'सुखदेव': 'Shaheed Sukhdev College of Business Studies',
  'दीन दयाल': 'Deen Dayal Upadhyaya College',
  'दीनदयाल': 'Deen Dayal Upadhyaya College',
  'आत्माराम': 'Atma Ram Sanatan Dharma College', 'एआरएसडी': 'Atma Ram Sanatan Dharma College',
  'लेडी श्रीराम': 'Lady Shri Ram College', 'एलएसआर': 'Lady Shri Ram College',
  'श्रीराम': 'Shri Ram College of Commerce', 'एसआरसीसी': 'Shri Ram College of Commerce',
  'वोकेशनल': 'College of Vocational Studies',
  'दिल्ली विश्वविद्यालय': 'DU University of Delhi', 'डीयू': 'DU',
  'बीएचयू': 'BHU', 'काशी': 'BHU', 'बनारस': 'BHU',
  'जेएनयू': 'JNU', 'जामिया': 'JMI', 'जेएमआई': 'JMI',
  'एएमयू': 'AMU', 'अलीगढ़': 'AMU',
  'हैदराबाद': 'HCU', 'इलाहाबाद': 'AU', 'प्रयागराज': 'AU',
  'विश्व भारती': 'VB', 'विश्वभारती': 'VB', 'शांतिनिकेतन': 'VB',
  'अर्थशास्त्र': 'Economics', 'राजनीति': 'Political Science',
  'मनोविज्ञान': 'Psychology', 'गणित': 'Mathematics', 'भौतिकी': 'Physics',
  'रसायन': 'Chemistry', 'अंग्रेज़ी': 'English', 'अंग्रेजी': 'English',
  'इतिहास': 'History', 'समाजशास्त्र': 'Sociology', 'वाणिज्य': 'Commerce',
  'संस्कृत': 'Sanskrit', 'सांख्यिकी': 'Statistics',
  'कंप्यूटर': 'Computer Science', 'विधि': 'Law', 'कानून': 'Law',
};

/* Append the Latin equivalent of any Devanagari name in the query. */
function expandHi(q) {
  const extra = [];
  for (const k in HI_ALIAS) {
    if (q.indexOf(k) !== -1) extra.push(HI_ALIAS[k]);
  }
  return extra.length ? q + ' ' + extra.join(' ') : q;
}

function normQ(q) {
  return expandHi(String(q || '')).toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ').trim();
}

function toks(q) {
  return normQ(q).split(' ').filter(t => t && t.length > 1 && !STOP.has(t));
}

function hasAny(q, list) {
  const n = ' ' + normQ(q) + ' ';
  return list.some(w => n.includes(' ' + w + ' ') || n.includes(w));
}

/* How much of the query's meaningful words a text contains. Short fields
   are not rewarded for being short, and an exact phrase beats scattered
   word hits, which is what keeps "BA Programme" from matching every
   programme row on the site. */
function score(text, ts, q) {
  if (!text) return 0;
  const t = normQ(text);
  let s = 0;
  ts.forEach(w => {
    if (t.includes(w)) s += w.length >= 5 ? 3 : 2;
  });
  const phrase = normQ(q);
  if (phrase.length > 6 && t.includes(phrase)) s += 12;
  return s;
}

const VKEY = {
  COLLEGES: 'kyc', COURSES: 'duCutoff', UNIV_DEEP: 'unis',
  COURSE_INFO: 'courses', CODES: 'cuet2026', FAQS: 'cuet2026',
};

function stampFor(ds) {
  const v = (typeof VERIFIED !== 'undefined' && VERIFIED[VKEY[ds]]) || null;
  if (!v || !v.on) return '';
  const d = new Date(v.on + 'T00:00:00');
  const m = (lang === 'hi'
    ? ['जनवरी','फ़रवरी','मार्च','अप्रैल','मई','जून','जुलाई','अगस्त','सितंबर','अक्टूबर','नवंबर','दिसंबर']
    : ['January','February','March','April','May','June','July','August',
       'September','October','November','December'])[d.getMonth()];
  return `${d.getDate()} ${m} ${d.getFullYear()}`;
}

/* Every answer says where it came from and offers the page that holds it,
   so the claim can be checked without leaving the site. */
function cite(ds, pageId, label) {
  const on = stampFor(ds);
  const when = on ? ` &middot; ${L('verified', 'सत्यापित')} ${on}` : '';
  const go = pageId
    ? ` &middot; <a href="#" onclick="go('${pageId}');return false">${
        L('open ' + label, label + ' खोलें')}</a>`
    : '';
  return `<div class="src"><span class="tg v">${
    L('From CUETPedia data', 'CUETPedia डेटा से')}</span> ${
    L('Source', 'स्रोत')}: ${label}${when}${go}</div>`;
}

const money = n => '₹' + Math.round(n).toLocaleString('en-IN');
const cutS = v => (v == null ? '—' : String(v));

/* ---- answer builders, one per kind of record ---- */

function ansCollege(c) {
  const rows = [
    [L('University', 'विश्वविद्यालय'), c.u],
    [L('Campus', 'कैंपस'), c.campus],
    [L('Type', 'प्रकार'), c.type],
    [L('NIRF 2026', 'NIRF 2026'),
     c.nirf ? `${L('Rank', 'रैंक')} ${c.nirf}${c.nirfScore ? ` &middot; ${L('score', 'स्कोर')} ${c.nirfScore}` : ''} ${DQ(c.vq)}`
            : L('Not in a band I could confirm', 'पुष्ट बैंड में नहीं')],
    [L('Streams', 'स्ट्रीम'), (c.streams || []).join(' &middot; ')],
    [L('Fees', 'शुल्क'), c.fee],
    [L('Hostel', 'हॉस्टल'), c.hostel],
  ].filter(r => r[1]);
  const cuts = c.cuts && Object.keys(c.cuts).length
    ? `<p class="muted" style="margin-top:6px">${L('Closing scores', 'क्लोज़िंग स्कोर')}: ${
        Object.entries(c.cuts).map(([k, v]) => `${k} ${cutS(v)}`).join(' &middot; ')}</p>` : '';
  return `<h4>${c.n}</h4><p>${c.known || ''}</p>
    <div class="tw"><table class="tight"><tbody>${rows.map(r =>
      `<tr><th scope="row">${r[0]}</th><td>${r[1]}</td></tr>`).join('')}</tbody></table></div>
    ${cuts}${c.note ? `<p class="muted">${c.note}</p>` : ''}
    ${cite('COLLEGES', 'kyc', L('College profiles', 'कॉलेज प्रोफ़ाइल'))}`;
}

function ansCourse(ci) {
  return `<h4>${ci.n}</h4><p>${ci.about || ''}</p>
    <div class="tw"><table class="tight"><tbody>
      <tr><th scope="row">${L('Duration', 'अवधि')}</th><td>${ci.dur || ''}</td></tr>
      <tr><th scope="row">${L('Stream', 'स्ट्रीम')}</th><td>${ci.stream || ''}</td></tr>
      <tr><th scope="row">${L('CUET subjects', 'CUET विषय')}</th><td>${ci.req || ''}</td></tr>
    </tbody></table></div>
    ${ci.leads ? `<p><b>${L('Where it leads', 'आगे कहाँ')}:</b> ${ci.leads}</p>` : ''}
    ${ci.note ? `<p class="muted">${ci.note}</p>` : ''}
    ${cite('COURSE_INFO', 'kyc', L('Course guide', 'कोर्स मार्गदर्शिका'))}`;
}

function ansUni(u) {
  const rows = [
    [L('Type', 'प्रकार'), u.type], [L('City', 'शहर'), u.city],
    [L('Admission route', 'प्रवेश प्रक्रिया'), u.route],
    [L('Merit basis', 'मेरिट का आधार'), u.merit],
    [L('Hindi medium', 'हिंदी माध्यम'), u.hi],
    [L('Fees', 'शुल्क'), u.fee],
  ].filter(r => r[1]);
  return `<h4>${u.n} (${u.ab})</h4>
    <div class="tw"><table class="tight"><tbody>${rows.map(r =>
      `<tr><th scope="row">${r[0]}</th><td>${r[1]}</td></tr>`).join('')}</tbody></table></div>
    ${u.extra ? `<p class="muted">${u.extra}</p>` : ''}
    ${cite('UNIV_DEEP', 'unis', L('University profiles', 'विश्वविद्यालय प्रोफ़ाइल'))}`;
}

function rowsTable(head, rows) {
  return `<div class="tw"><table class="tight"><thead><tr>${
    head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${
    rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function ansCutoffs(list, title) {
  const rows = list.slice(0, 12).map(c => [
    `<b>${c.p}</b>`, c.c, c.u, cutS(c.cut), c.fee3 ? money(c.fee3) : '—']);
  return `<h4>${title}</h4>${rowsTable(
    [L('Programme', 'कार्यक्रम'), L('College', 'कॉलेज'), L('Univ', 'विवि'),
     L('Closing', 'क्लोज़िंग'), L('Fees 3yr', 'शुल्क 3वर्ष')], rows)}
    ${cite('COURSES', 'du', L('Cutoff data', 'कटऑफ डेटा'))}`;
}

/* ---- the search itself ---- */

function searchAll(q) {
  const ts = toks(q);
  if (!ts.length) return [];
  const out = [];

  COLLEGES.forEach(c => {
    let s = score(c.n, ts, q) * 2 + score(c.known, ts, q) * 0.5
          + score(c.campus, ts, q) + score((c.streams || []).join(' '), ts, q) * 0.5;
    if (hasAny(q, SYN.women) && c.type === 'Women only') s += 6;
    if (hasAny(q, SYN.hostel) && c.hostel) s += 2;
    if (hasAny(q, SYN.rank) && c.nirf) s += 2;
    if (s > 0) out.push({ s, kind: 'college', rec: c });
  });

  COURSE_INFO.forEach(ci => {
    let s = score(ci.n, ts, q) * 2.5 + score(ci.about, ts, q) * 0.5
          + score(ci.stream, ts, q);
    if (hasAny(q, SYN.eligible) && ci.req) s += 2;
    if (s > 0) out.push({ s, kind: 'course', rec: ci });
  });

  UNIV_DEEP.forEach(u => {
    let s = score(u.n, ts, q) * 2 + score(u.ab, ts, q) * 3
          + score(u.city, ts, q) + score(u.extra, ts, q) * 0.4;
    if (hasAny(q, SYN.hindi) && u.hi) s += 5;
    if (s > 0) out.push({ s, kind: 'uni', rec: u });
  });

  FAQS.forEach(f => {
    const s = score(f.q, ts, q) * 2 + score(f.a, ts, q) * 0.6
            + score(f.qh, ts, q) * 2 + score(f.ah, ts, q) * 0.6;
    if (s > 0) out.push({ s, kind: 'faq', rec: f });
  });

  CODES.forEach(c => {
    const s = score(c[1], ts, q) * 2 + (hasAny(q, SYN.code) ? 4 : 0);
    if (s > 3) out.push({ s, kind: 'code', rec: c });
  });

  QUOTAS.forEach(qa => {
    const s = score(qa.en, ts, q) * 2 + score(qa.hi, ts, q) * 2
            + (hasAny(q, SYN.quota) ? 3 : 0);
    if (s > 3) out.push({ s, kind: 'quota', rec: qa });
  });

  out.sort((a, b) => b.s - a.s);
  return out;
}

/* Questions that want a list or an extreme, not a single record. */
/* A list question usually names the university it is about. Without
   this, "cheapest college in DU" answered with JNU and BHU programmes —
   a correct list of the wrong thing, which is worse than no answer
   because it reads as authoritative. */
function uniFilter(q) {
  const n = normQ(q);
  const abbrs = [...new Set(COURSES.map(c => c.u))];
  const named = abbrs.filter(ab => new RegExp('\\b' + ab.toLowerCase() + '\\b').test(n));
  if (!named.length) return null;
  return list => list.filter(c => named.includes(c.u));
}

function aggregate(q) {
  const wantFee = hasAny(q, SYN.fee), wantCut = hasAny(q, SYN.cutoff);
  const only = uniFilter(q);
  const pick = l => (only ? only(l) : l);
  const inWhat = only ? ' — ' + [...new Set(pick(COURSES).map(c => c.u))].join(', ') : '';
  const cheap = /cheap|lowest fee|least fee|affordable|सस्त|कम शुल्क/i.test(q);
  const high = /highest|top|maximum|best cutoff|सबसे ऊँच|सर्वाधिक|सबसे अधिक/i.test(q);
  const low = /lowest cutoff|minimum cutoff|easiest|सबसे कम कटऑफ/i.test(q);

  if (cheap && wantFee) {
    const l = pick(COURSES.filter(c => c.fee3)).sort((a, b) => a.fee3 - b.fee3);
    if (l.length) return ansCutoffs(l, L('Lowest programme fees', 'सबसे कम कार्यक्रम शुल्क') + inWhat);
  }
  if (low) {
    const l = pick(COURSES.filter(c => c.cut)).sort((a, b) => a.cut - b.cut);
    if (l.length) return ansCutoffs(l, L('Lowest closing scores', 'सबसे कम क्लोज़िंग स्कोर') + inWhat);
  }
  if (high && wantCut) {
    const l = pick(COURSES.filter(c => c.cut)).sort((a, b) => b.cut - a.cut);
    if (l.length) return ansCutoffs(l, L('Highest closing scores', 'सर्वाधिक क्लोज़िंग स्कोर') + inWhat);
  }
  if (hasAny(q, SYN.women) && /college/i.test(q)) {
    const l = COLLEGES.filter(c => c.type === 'Women only');
    return `<h4>${L('Women-only colleges', 'केवल छात्राओं के कॉलेज')}</h4>${
      rowsTable([L('College', 'कॉलेज'), L('Campus', 'कैंपस'), 'NIRF'],
        l.map(c => [`<b>${c.n}</b>`, c.campus, c.nirf || '—']))}
      ${cite('COLLEGES', 'kyc', L('College profiles', 'कॉलेज प्रोफ़ाइल'))}`;
  }
  /* "can I get X with <marks>" — a score with a subject in the question */
  const m = q.match(/\b(\d{3,4})(?:\s*(?:marks|score|अंक))?\b/);
  if (m && (wantCut || /can i get|मुझे मिलेगा|मिल सकता/i.test(q))) {
    const sc = parseInt(m[1], 10);
    if (sc >= 100 && sc <= 1000) {
      const ts = toks(q.replace(m[0], ''));
      let l = pick(COURSES.filter(c => c.cut && c.cut <= sc));
      if (ts.length) {
        const scored = l.map(c => ({ c, s: score(c.p, ts, q) + score(c.c, ts, q) * 0.5 }))
          .filter(x => x.s > 0).sort((a, b) => b.s - a.s || b.c.cut - a.c.cut);
        if (scored.length) l = scored.map(x => x.c);
      } else {
        l.sort((a, b) => b.cut - a.cut);
      }
      if (l.length) {
        return `<h4>${L('Within reach at ' + sc, sc + ' पर पहुँच में')}</h4>
          <p class="muted">${L('Programmes whose 2026 closing score was at or below ' + sc + '. A closing score is last year\u2019s lowest admitted score, not a guarantee.',
            '2026 में जिनका क्लोज़िंग स्कोर ' + sc + ' या उससे कम था। क्लोज़िंग स्कोर पिछले वर्ष का न्यूनतम प्रवेश स्कोर है, गारंटी नहीं।')}</p>
          ${ansCutoffs(l, '')}`;
      }
      return null;
    }
  }
  return null;
}

/* ---- the local tier ---- */

function localAnswer(q) {
  const agg = aggregate(q);
  if (agg) return agg;

  const hits = searchAll(q);
  if (!hits.length) return null;
  const top = hits[0];
  /* A weak top hit is a miss. Answering from it would mean dressing a bad
     guess in the same verified styling as a good one. */
  if (top.s < 5) return null;

  let body;
  if (top.kind === 'college') body = ansCollege(top.rec);
  else if (top.kind === 'course') body = ansCourse(top.rec);
  else if (top.kind === 'uni') body = ansUni(top.rec);
  else if (top.kind === 'faq') {
    const f = top.rec;
    body = `<h4>${lang === 'hi' ? f.qh : f.q}</h4><p>${lang === 'hi' ? f.ah : f.a}</p>
      ${cite('FAQS', 'faq', L('FAQ', 'FAQ'))}`;
  } else if (top.kind === 'code') {
    const c = top.rec;
    body = `<h4>${c[1]}</h4><p>${L('NTA subject code', 'NTA विषय कोड')}: <b>${c[0]}</b>${
      c[2] ? ` &middot; ${c[2]}` : ''}</p>
      ${cite('CODES', 'syllabus', L('Subject codes', 'विषय कोड'))}`;
  } else if (top.kind === 'quota') {
    const qa = top.rec;
    body = `<h4>${lang === 'hi' ? qa.hi : qa.en}</h4>
      <p>${L('Modelled relaxation', 'मॉडल की गई छूट')}: <b>${qa.r}</b> ${L('marks', 'अंक')}</p>
      <p class="muted">${L('A modelling figure, not a legal entitlement. Your own certificates and the university bulletin decide any claim.',
        'यह मॉडलिंग का आँकड़ा है, कानूनी अधिकार नहीं। किसी भी दावे का निर्णय आपके प्रमाणपत्र और विश्वविद्यालय बुलेटिन करते हैं।')}</p>
      ${cite('QUOTAS', 'predictor', L('Quota data', 'कोटा डेटा'))}`;
  }
  if (!body) return null;

  /* Near-miss alternatives, so a slightly-off question still lands. */
  const alts = hits.slice(1, 4).filter(h => h.s >= top.s * 0.5)
    .map(h => {
      const r = h.rec;
      const label = h.kind === 'faq' ? (lang === 'hi' ? r.qh : r.q)
        : h.kind === 'code' ? r[1]
        : h.kind === 'quota' ? (lang === 'hi' ? r.hi : r.en)
        : (r.n || r.ab);
      return `<span class="sugc-in" onclick="ask('${String(label).replace(/'/g, "\\'")}')">${label}</span>`;
    });
  if (alts.length) {
    body += `<div class="alsoask"><span class="muted">${
      L('Also on the site', 'साइट पर यह भी')}:</span> ${alts.join(' ')}</div>`;
  }
  return body;
}
