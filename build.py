#!/usr/bin/env python3
"""
Build real pages out of the single-file app.

src/app.html stays the one place you edit. This splits it into one
HTML document per section, each with its own URL, title, description,
canonical and structured data, sharing one cached CSS and JS bundle.

Why separate documents rather than a rewrite rule: serving the same
document at fifteen addresses is duplicate content. Fifteen documents
that each contain only their own section are fifteen pages that can
each rank for their own query.

    python3 build.py        # writes public/
"""
import hashlib
import re, json, os, shutil, sys

SRC  = 'src/app.html'
OUT  = 'public'
BASE = 'https://cuetpedia.vercel.app'

# Set by build() once the stylesheet is hashed; helpers below read it.
CSS_NAME = 'app.css'

# slug, nav label (en/hi come from the source), title, description
PAGES = [
 ('home', '', 'CUETPedia: CUET 2027 Course Predictor, DU Cutoffs and Full Guide',
  'Find the best CUET course for your score. Verified DU CSAS 2026 cutoffs, 142 courses across 52 colleges, CUET 2027 dates and a bilingual assistant.'),
 ('predictor', 'cuet-course-predictor', 'CUET Course Predictor 2027: Best Course and College for Your Score',
  'Enter your subjects, score, category and quota to see which of 142 CUET courses across 52 colleges you can realistically get, with probability and fees.'),
 ('cuet2027', 'cuet-2027', 'CUET 2027: Exam Date, Registration, Notification and Latest Updates',
  'Everything confirmed so far about CUET UG 2027 from NTA: registration window, exam dates, result timeline and what has changed from 2026.'),
 ('cuet2026', 'cuet-2026-data', 'CUET 2026 Data: Registrations, Result Statistics and Cutoff Trends',
  'What actually happened in CUET UG 2026. Registration figures, result statistics and the cutoff movement that tells you what to expect in 2027.'),
 ('pattern', 'cuet-exam-pattern-syllabus', 'CUET Exam Pattern and Syllabus 2027: Sections, Marks, Marking Scheme',
  'CUET UG exam pattern and syllabus: section structure, question count, duration, marking scheme and normalisation, with what changed this cycle.'),
 ('du', 'du-csas-cutoffs', 'DU CSAS Cutoffs 2026: Verified College and Course Wise CUET Marks',
  'Verified Delhi University CSAS 2026 closing scores by college and course, with category gaps and how far the cutoff moved between rounds.'),
 ('bhu', 'bhu-cuet-admission', 'BHU CUET Admission: PSMS Process, Courses and Cutoffs',
  'How admission to Banaras Hindu University works through CUET: the PSMS process, available courses, category rules and what the cutoffs looked like.'),
 ('universities', 'cuet-participating-universities', 'CUET Participating Universities: Full List with Courses and Seats',
  'Which universities accept CUET UG scores, what they offer, and how their admission processes differ. Central, state, deemed and private.'),
 ('compare', 'compare-cuet-colleges', 'Compare CUET Colleges Side by Side: Cutoffs, Fees and Courses',
  'Put CUET colleges next to each other on closing score, annual fee, course and seats, so the trade-off is visible instead of guessed.'),
 ('kyc', 'know-your-college', 'Know Your College: Verified CUET College Details, Courses and Fees',
  'Verified detail on CUET colleges: courses offered, published fees, seats and admission route. Figures are labelled verified or estimated, never mixed.'),
 ('faqs', 'cuet-faqs', 'CUET FAQs: 31 Questions on Eligibility, Pattern, Cutoffs and CSAS',
  '31 CUET questions answered in English and Hindi: eligibility, attempts, exam mode, marking, DU CSAS, category cutoffs, fees and reservation.'),
 ('chatbot', 'cuet-assistant', 'CUET Assistant: Ask Any CUET Question in Hindi or English',
  'Ask about CUET eligibility, cutoffs, colleges or the application process and get an answer in Hindi or English, grounded in verified data.'),
 ('news', 'cuet-news', 'CUET News and Official NTA Notifications',
  'CUET updates as NTA publishes them, with the official source named for every item and nothing reported as confirmed before it is.'),
 ('blog', 'cuet-guides', 'CUET Guides and Articles: Subject Choice, Cutoffs and CSAS Explained',
  'Practical CUET guides on choosing subjects, reading cutoffs, filling CSAS preferences and deciding between colleges.'),
 ('sources', 'sources', 'Sources and Data Audit: Where Every CUETPedia Figure Comes From',
  'Every figure on CUETPedia with the source it came from and the date it was checked, including what is verified, what is estimated and what is disputed.'),
]

def read(p):
    with open(p, encoding='utf-8') as f: return f.read()

def main():
    if not os.path.exists(SRC):
        sys.exit('missing %s — the single-file app is the build input' % SRC)
    d = read(SRC)

    # ---- 1. pull the shared bundles out ----
    css = '\n'.join(re.findall(r'<style>(.*?)</style>', d, re.S))
    js_blocks = [m.group(1) for m in re.finditer(r'<script>(.*?)</script>', d, re.S)]
    js = '\n'.join(js_blocks)

    # ---- 2. the page chrome ----
    head_src = d[d.index('<head>')+6 : d.index('</head>')]
    nav = re.search(r'<nav class="nav">.*?</nav>', d, re.S).group(0)
    footer = re.search(r'<div class="footer">.*?</div>\s*</main>', d, re.S).group(0)
    footer = footer.replace('</main>', '').rstrip()
    header = ''
    m = re.search(r'<header.*?</header>', d, re.S)
    if m: header = m.group(0)

    # Everything between </main> and the first <script> — the subscribe
    # modal overlay, the floating Predict button, the print target. These
    # sit outside <main>, so assembling a page from header+nav+panel+footer
    # dropped them: the Subscribe button shipped on all 15 pages while the
    # #subOv overlay it opens shipped on none, leaving the CTA dead.
    after_main = ''
    _mi = d.index('</main>') + len('</main>')
    _si = d.index('<script>', _mi)
    after_main = d[_mi:_si].strip()

    # per-panel markup
    panels = {}
    for pm in re.finditer(r'<section id="([a-zA-Z0-9_-]+)" class="panel[^"]*">', d):
        pid = pm.group(1)
        start = pm.start()
        depth = 0; i = start
        while True:
            nxt = re.search(r'</?section\b', d[i:])
            if not nxt: break
            pos = i + nxt.start()
            if d[pos:pos+2] == '</':
                depth -= 1
                i = pos + 10          # len('</section>') is 10, not 9:
                                      # a short count truncates the closing
                                      # tag and the parser silently recovers
                if depth == 0:
                    panels[pid] = d[start:i]; break
            else:
                depth += 1; i = pos + 8
    missing = [p[0] for p in PAGES if p[0] not in panels]
    if missing: sys.exit('panels not found in source: %s' % missing)

    # nav with real links instead of go() calls
    slug_of = {pid: slug for pid, slug, _t, _d in PAGES}
    def navfor(cur):
        out = nav
        for pid, slug in slug_of.items():
            out = out.replace('onclick="go(\'%s\')"' % pid, 'href="/%s"' % slug if slug else 'href="/"')
        out = out.replace('<button class="tab on"', '<button class="tab"')
        out = re.sub(r'<button ([^>]*?)href="([^"]*)"([^>]*)>(.*?)</button>',
                     r'<a \1href="\2"\3>\4</a>', out, flags=re.S)
        cs = slug_of.get(cur, '')
        out = out.replace('href="/%s"' % cs if cs else 'href="/"',
                          ('href="/%s"' % cs if cs else 'href="/"') + ' aria-current="page"', 1)
        return out

    global CSS_NAME
    if os.path.isdir(OUT + '/assets'):
        shutil.rmtree(OUT + '/assets')   # drop hashed files from earlier builds
    os.makedirs(OUT + '/assets', exist_ok=True)
    js_out = patch_js(js, slug_of)
    # /assets/* is served immutable for a year, so a fixed filename would
    # pin every returning visitor to the JS they first downloaded. Put a
    # content hash in the name: the URL changes whenever the bytes do.
    css_name = 'app.%s.css' % hashlib.sha256(css.encode('utf-8')).hexdigest()[:10]
    js_name = 'app.%s.js' % hashlib.sha256(js_out.encode('utf-8')).hexdigest()[:10]
    CSS_NAME = css_name
    open(OUT + '/assets/' + css_name, 'w', encoding='utf-8').write(css)
    open(OUT + '/assets/' + js_name, 'w', encoding='utf-8').write(js_out)

    # keep non-generated assets that live in public/
    # Copy unconditionally. The old guard skipped the copy whenever the
    # destination already existed, so data/ was published once and never
    # again: the daily NTA sync wrote 16 fresh notices into data/ while
    # the site kept serving the 4 placeholders from the first build, and
    # the Live Updates page has never shown live data in production.
    # static/ holds files served as-is, such as the offline handbook.
    for extra in ('data', 'static'):
        if not os.path.isdir(extra):
            continue
        dest = OUT + '/' + extra if extra == 'data' else OUT
        if extra == 'data':
            if os.path.isdir(dest):
                shutil.rmtree(dest)
            shutil.copytree(extra, dest)
        else:
            # Remove files a previous build copied from static/ that are no
            # longer there. Without this a renamed asset lingers in the
            # output and stays live: the single bilingual handbook sat in
            # public/ after being replaced by the two language editions.
            generated = {'sitemap.xml', 'robots.txt'}
            keep = set(os.listdir(extra))
            for f in os.listdir(OUT):
                path = os.path.join(OUT, f)
                if not os.path.isfile(path) or f.endswith('.html'):
                    continue
                if f in generated or f in keep:
                    continue
                os.remove(path)
            for f in sorted(keep):
                src_f = os.path.join(extra, f)
                if os.path.isfile(src_f):
                    shutil.copy2(src_f, os.path.join(OUT, f))

    ld_faq = extract_faq_ld(d)
    for pid, slug, title, desc in PAGES:
        url = BASE + '/' + slug if slug else BASE + '/'
        head = build_head(head_src, title, desc, url, pid, slug, ld_faq)
        body = ('<body>\n' + header + '\n' + navfor(pid) + '\n<main>\n'
                + panels[pid].replace('class="panel"', 'class="panel on"', 1)
                + '\n' + footer + '\n</main>\n'
                + after_main + '\n'
                + '<script src="/assets/' + js_name + '" charset="utf-8" defer></script>\n</body>')
        html = ('<!DOCTYPE html>\n<html lang="en" data-theme="light">\n<head>\n'
                + head + '\n</head>\n' + body + '\n</html>\n')
        html = harden(html)
        name = (slug or 'index') + '.html'
        open(OUT + '/' + name, 'w', encoding='utf-8').write(html)

    write404(OUT, BASE, 'CUETPedia' if 'cuetpedia' in BASE else 'ContentForge')

    sm = ['<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for pid, slug, _t, _d in PAGES:
        loc = BASE + '/' + slug if slug else BASE + '/'
        pr = '1.0' if not slug else ('0.9' if pid in ('predictor', 'du', 'cuet2027') else '0.7')
        freq = 'daily' if pid in ('news', 'cuet2027') else 'weekly'
        sm.append(' <url><loc>%s</loc><changefreq>%s</changefreq><priority>%s</priority></url>' % (loc, freq, pr))
    # Anything served from static/ is a real URL people can land on, so
    # list it too. Written here rather than edited into public/sitemap.xml,
    # which this function overwrites on every build.
    if os.path.isdir('static'):
        for f in sorted(os.listdir('static')):
            if os.path.isfile(os.path.join('static', f)):
                sm.append(' <url><loc>%s/%s</loc><changefreq>monthly</changefreq>'
                          '<priority>0.6</priority></url>' % (BASE, f))
    sm.append('</urlset>')
    open(OUT + '/sitemap.xml', 'w', encoding='utf-8').write('\n'.join(sm) + '\n')
    open(OUT + '/robots.txt', 'w', encoding='utf-8').write(
        'User-agent: *\nAllow: /\n\nSitemap: %s/sitemap.xml\n' % BASE)

    print('built %d pages into %s/' % (len(PAGES), OUT))
    print('  app.css %d KB   app.js %d KB' % (len(css)//1024, len(js)//1024))

    if '--no-prerender' not in sys.argv:
        prerender([(p[1] or 'index') for p in PAGES])


def prerender(names):
    """Bake the JS-rendered DOM into the HTML.

    Without this the FAQ page ships 488 characters and grows to 31
    answers only after the bundle runs. Google renders JavaScript, but
    it queues rendering and AI answer engines frequently do not, so
    anything that only exists after JS is content you may not be
    credited for. The bundle still loads and re-renders on top, which
    keeps the live data fresh; this only changes what arrives in the
    first response.
    """
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print('  prerender skipped: playwright not installed')
        return
    import http.server, functools, threading, os as _os

    class H(http.server.SimpleHTTPRequestHandler):
        def translate_path(self, path):
            p = super().translate_path(path.split('?')[0])
            if _os.path.isdir(p):
                i = _os.path.join(p, 'index.html')
                if _os.path.exists(i): return i
            if not _os.path.exists(p) and _os.path.exists(p + '.html'): return p + '.html'
            return p
        def log_message(self, *a): pass

    srv = http.server.HTTPServer(('127.0.0.1', 0), functools.partial(H, directory=OUT))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    done = 0
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        pg = br.new_page()
        for name in names:
            url = 'http://127.0.0.1:%d/%s' % (port, '' if name == 'index' else name)
            pg.goto(url, wait_until='networkidle')
            pg.wait_for_timeout(500)
            # Elements carrying data-en/data-hi are owned by the i18n and
            # live-sync code, so whatever they happen to say at this
            # instant is a snapshot of build time, not content: one run
            # baked "live, last synced 6 Dec 2026 (cached)" into the
            # served HTML, where it would have stayed until the next
            # deploy and been indexed as fact. Put them back to their
            # declared placeholder so the output is the same whenever
            # and wherever the build runs.
            pg.evaluate("""()=>{
              document.querySelectorAll('main [data-en]').forEach(el=>{
                if(el.children.length) return;        // leave containers alone
                const en = el.getAttribute('data-en');
                if(en !== null) el.innerHTML = en;
              });
            }""")
            main_html = pg.evaluate("()=>{const m=document.querySelector('main');return m?m.innerHTML:null}")
            if not main_html: continue
            path = _os.path.join(OUT, name + '.html')
            src = read(path)
            # match the opening tag by pattern: harden() adds attributes
            # to it, and a literal '<main>' lookup broke the moment it did
            mo = re.search(r'<main\b[^>]*>', src)
            if not mo: continue
            a, b_ = mo.end(), src.index('</main>')
            before = len(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', src[a:b_])).strip())
            # harden again: links the page builds with JavaScript did not
            # exist when the file was first written, so they never passed
            # through harden() the first time
            out = harden(src[:a] + main_html + src[b_:])
            after = len(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', main_html)).strip())
            open(path, 'w', encoding='utf-8').write(out)
            if after > before * 1.2:
                print('  prerendered %-34s %d -> %d chars' % (name, before, after))
            done += 1
        br.close()
    srv.shutdown()
    print('  prerendered %d pages' % done)



def harden(html):
    """Fixes applied to every generated page.

    noopener: a target=_blank link without it hands the opened page a
    window.opener handle back to yours. Modern browsers imply it, older
    and in-app browsers do not, and a chunk of this audience is on
    exactly those. Cheap to be explicit.

    skip link: keyboard and screen-reader users otherwise tab through
    the whole nav on every page before reaching content.
    """
    html = re.sub(r"<a ([^>]*?)target='_blank'((?:(?!rel=)[^>])*?)>",
                  lambda m: ("<a %starget='_blank' rel='noopener noreferrer'%s>"
                             % (m.group(1), m.group(2))), html)
    html = re.sub(r'<a ([^>]*?)target="_blank"((?:(?!rel=)[^>])*?)>',
                  lambda m: ('<a %starget="_blank" rel="noopener noreferrer"%s>'
                             % (m.group(1), m.group(2))), html)
    # harden() runs twice on a prerendered page: once when the file is
    # written and again after the JS-built DOM is baked in. Inserting
    # unconditionally gave those pages two skip links, so a keyboard user
    # tabbed past the same link twice. Insert only when absent.
    if 'class="skip"' not in html:
        html = html.replace('<body>',
            '<body>\n<a class="skip" href="#main">Skip to content</a>', 1)
    if 'id="main"' not in html:
        html = html.replace('<main>', '<main id="main" tabindex="-1">', 1)
    html = fix_heading_levels(html)
    return html



def fix_heading_levels(html):
    """Close gaps in the heading outline without changing how it looks.

    Several pages jumped h1 straight to h4, or h2 to h4. Assistive
    technology builds its document outline from these levels, so a gap
    reads as a missing section, and the h4s here are never nested under
    an h3 -- every one of them skips a level.

    Two earlier attempts went wrong and were reverted: a blanket h4->h3
    promotion changed the visual weight of 72 headings, and the next
    tried to keep the look by editing JavaScript string literals, which
    injected double quotes into double-quoted strings and broke the
    bundle on every page. This runs on finished HTML only -- no
    JavaScript source is touched -- and carries the original tag's
    appearance across in a class.
    """
    out = []
    pos = 0
    prev = 0
    for m in re.finditer(r'<(h[1-6])\b([^>]*)>', html):
        lvl = int(m.group(1)[1])
        attrs = m.group(2)
        want = lvl if prev == 0 or lvl <= prev + 1 else prev + 1
        if want != lvl:
            cls = 'as-h%d' % lvl
            if re.search(r'\bclass="', attrs):
                attrs = re.sub(r'\bclass="', 'class="%s ' % cls, attrs, count=1)
            else:
                attrs = ' class="%s"%s' % (cls, attrs)
            close = html.index('</%s>' % m.group(1), m.end())
            out.append(html[pos:m.start()])
            out.append('<h%d%s>' % (want, attrs))
            out.append(html[m.end():close])
            out.append('</h%d>' % want)
            pos = close + 5
        prev = want
    out.append(html[pos:])
    return ''.join(out)


def write404(outdir, base, title):
    body = ('<!DOCTYPE html>\n<html lang="en" data-theme="light">\n<head>\n'
            '<meta charset="UTF-8">\n'
            '<meta name="viewport" content="width=device-width,initial-scale=1">\n'
            '<title>Page not found &mdash; ' + title + '</title>\n'
            '<meta name="robots" content="noindex,follow">\n'
            '<link rel="stylesheet" href="/assets/' + CSS_NAME + '">\n</head>\n<body>\n'
            '<main id="main" style="max-width:760px;margin:12vh auto;padding:0 20px">\n'
            '<h1>That page is not here</h1>\n'
            '<p class="muted">The address may have changed, or the link that brought you '
            'here may be out of date. Nothing is broken on your side.</p>\n'
            '<p>Start from the <a href="/">home page</a>, or pick a section:</p>\n'
            '<ul class="bl">%s</ul>\n'
            '<p class="muted" style="margin-top:2rem">If you followed a link from inside this '
            'site, it is our mistake and worth reporting.</p>\n'
            '</main>\n</body>\n</html>\n')
    links = '\n'.join('<li><a href="/%s">%s</a></li>' % (s, t.split(':')[0])
                      for _i, s, t, _d in PAGES if s)
    open(outdir + '/404.html', 'w', encoding='utf-8').write(body % links)

def extract_faq_ld(d):
    """FAQPage schema generated from the page's own FAQS data, so the
    schema and the visible answers cannot drift apart."""
    m = re.search(r'const FAQS?\s*=\s*\[', d)
    if not m: return None
    i = m.end()-1; depth = 0
    for j in range(i, len(d)):
        if d[j] == '[': depth += 1
        elif d[j] == ']':
            depth -= 1
            if depth == 0: break
    body = d[i:j+1]
    pairs = []
    for mm in re.finditer(r"q:(['\"])((?:(?!\1)[^\\]|\\.)*)\1.*?,a:(['\"])((?:(?!\3)[^\\]|\\.)*)\3", body, re.S):
        q = re.sub(r'<[^>]+>', '', mm.group(2)).replace('\\"', '"').replace("\\'", "'").strip()
        a = re.sub(r'<[^>]+>', '', mm.group(4)).replace('\\"', '"').replace("\\'", "'").strip()
        if q and a and len(a) > 40: pairs.append((q, a))
    if not pairs: return None
    return {"@context": "https://schema.org", "@type": "FAQPage",
            "mainEntity": [{"@type": "Question", "name": q,
                            "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in pairs]}


def build_head(head_src, title, desc, url, pid, slug, ld_faq):
    keep = []
    for tag in re.findall(r'<(?:meta|link)[^>]*>', head_src):
        if re.search(r'name="(description|robots|twitter:[^"]*)"|property="og:[^"]*"|rel="canonical"', tag):
            continue
        if 'rel="icon"' in tag or 'charset' in tag or 'viewport' in tag or 'theme-color' in tag:
            keep.append(tag)
    # charset first, always, and before any other tag. Without it the
    # browser guesses, mis-decodes the Devanagari, and a character-class
    # regex in the bundle throws before init ever runs.
    h = ['<meta charset="UTF-8">']
    h += [k for k in keep if 'charset' not in k]
    h += ['<title>%s</title>' % esc(title),
          '<meta name="description" content="%s">' % esc(desc),
          '<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">',
          '<link rel="canonical" href="%s">' % url,
          '<meta property="og:type" content="website">',
          '<meta property="og:site_name" content="CUETPedia">',
          '<meta property="og:locale" content="en_IN">',
          '<meta property="og:title" content="%s">' % esc(title),
          '<meta property="og:description" content="%s">' % esc(desc),
          '<meta property="og:url" content="%s">' % url,
          '<meta name="twitter:card" content="summary_large_image">',
          '<meta name="twitter:title" content="%s">' % esc(title),
          '<meta name="twitter:description" content="%s">' % esc(desc),
          '<link rel="stylesheet" href="/assets/' + CSS_NAME + '">']

    lds = []
    if pid == 'home':
        lds.append({"@context": "https://schema.org", "@type": "WebSite", "name": "CUETPedia",
                    "url": BASE + '/', "inLanguage": ["en-IN", "hi-IN"], "description": desc})
        lds.append({"@context": "https://schema.org", "@type": "EducationalOrganization",
                    "name": "CUETPedia", "url": BASE + '/',
                    "description": "CUET course predictor and verified cutoff reference"})
    else:
        lds.append({"@context": "https://schema.org", "@type": "BreadcrumbList",
                    "itemListElement": [
                        {"@type": "ListItem", "position": 1, "name": "CUETPedia", "item": BASE + '/'},
                        {"@type": "ListItem", "position": 2, "name": title.split(':')[0], "item": url}]})
    if pid == 'faqs' and ld_faq:
        lds.append(ld_faq)
    for l in lds:
        h.append('<script type="application/ld+json">%s</script>'
                 % json.dumps(l, separators=(',', ':'), ensure_ascii=False))
    return '\n'.join(x for x in h if x)


def patch_js(js, slug_of):
    """Three changes the split needs:
       1. go() leaves the page when the section lives elsewhere
       2. init survives elements that are not on this page
       3. the active tab comes from the URL, not from a click"""
    mapping = json.dumps(slug_of, separators=(',', ':'))
    head = ('/* generated by build.py — edit src/app.html, not this file */\n'
            'const PAGE_SLUG=%s;\n'
            'function pageUrl(id){const s=PAGE_SLUG[id];return s===undefined?null:(s?"/"+s:"/")}\n' % mapping)

    # go(): navigate when the target section is not in this document
    js = re.sub(r'function go\(([a-zA-Z0-9_]+)\)\{',
                lambda m: ('function go(%s){\n'
                           ' if(!document.getElementById(%s)){const u=pageUrl(%s);'
                           'if(u){location.href=u;return}}\n'
                           % (m.group(1), m.group(1), m.group(1))), js, count=1)

    # init: never let one missing element stop the rest
    js = js.replace(
        'renderSubs();renderQ();renderUnis();renderFaqs();renderBlog();renderCmp();renderNotif();renderKyc();applyLang();startSync();flushQueue();',
        'function safe(f){try{f()}catch(e){}}\n'
        '[renderSubs,renderQ,renderUnis,renderFaqs,renderBlog,renderCmp,renderNotif,renderKyc,'
        'applyLang,startSync,flushQueue].forEach(safe);')

    # Elements that used to be guaranteed are now page-specific. Optional
    # chaining turns "not on this page" into a no-op instead of a thrown
    # error that stops the rest of the bundle. Only method calls and
    # classList are chained: `a?.b = c` is a syntax error, so assignment
    # targets are left alone.
    js = re.sub(r"document\.getElementById\((['\"][^'\"]+['\"])\)\.(addEventListener|classList|scrollIntoView|focus|click|remove|setAttribute|querySelector|querySelectorAll)\b",
                r"document.getElementById(\1)?.\2", js)

    # Assignment targets cannot be optional-chained (`a?.b = c` is a
    # syntax error), so page-specific write targets get an empty-object
    # fallback instead. Writing to a discarded object is a no-op.
    js = re.sub(r"document\.getElementById\((['\"][^'\"]+['\"])\)\.(textContent|innerHTML|innerText|value|checked|src|href)\s*=",
                r"(document.getElementById(\1)||{}).\2=", js)

    # hash routing is replaced by real URLs. Matched by shape rather than
    # exact text: the two sites spell this line with different variable
    # names, and an exact-string replace silently did nothing on one.
    nav_init = (
      "(function(){const p=location.pathname.replace(/^\\//,'').replace(/\\.html$/,'').replace(/\\/$/,'');\n"
      " const id=Object.keys(PAGE_SLUG).find(k=>PAGE_SLUG[k]===p);\n"
      " document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('on',t.dataset.tab===id));\n"
      " const hs=location.hash.slice(1);const el=hs&&document.getElementById(hs);\n"
      " if(el) el.scrollIntoView({behavior:'smooth'});})();")
    js, n = re.subn(r"const (\w+)=location\.hash\.slice\(1\);if\(\1&&document\.getElementById\(\1\)\)go\(\1\);",
                    lambda m: nav_init, js)
    if n == 0:
        js += '\n' + nav_init      # never leave the active tab unmarked
    return head + js


def esc(s):
    return s.replace('&', '&amp;').replace('"', '&quot;').replace('<', '&lt;').replace('>', '&gt;')


if __name__ == '__main__':
    main()
