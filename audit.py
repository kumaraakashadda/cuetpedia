#!/usr/bin/env python3
"""Walk the built site the way a student would and report what breaks.

Serves public/ locally and drives it with Chromium, so this exercises the
same files Vercel serves. It looks for the things that actually lose a
user — a control that does nothing, an empty result with no explanation,
a layout that overflows on a phone — rather than for HTML validity.
"""

import functools
import http.server
import json
import os
import re
import sys
import threading

from playwright.sync_api import sync_playwright

OUT = 'public'
PAGES = [p[:-5] for p in sorted(os.listdir(OUT))
         if p.endswith('.html') and p != '404.html']

PHONE = {'width': 390, 'height': 844}
DESK = {'width': 1280, 'height': 900}

findings = []


def note(sev, page, what):
    findings.append((sev, page, what))


def serve():
    class H(http.server.SimpleHTTPRequestHandler):
        def translate_path(self, path):
            p = super().translate_path(path.split('?')[0])
            if os.path.isdir(p):
                i = os.path.join(p, 'index.html')
                if os.path.exists(i):
                    return i
            if not os.path.exists(p) and os.path.exists(p + '.html'):
                return p + '.html'
            return p

        def log_message(self, *a):
            pass

    srv = http.server.HTTPServer(('127.0.0.1', 0),
                                 functools.partial(H, directory=OUT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


OVERFLOW = """
() => {
  const w = document.documentElement.clientWidth;
  const bad = [];
  document.querySelectorAll('body *').forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    if (r.right > w + 1.5 || r.left < -1.5) {
      const st = getComputedStyle(el);
      if (st.position === 'fixed') return;
      // An element wider than the viewport is only a problem if nothing
      // above it scrolls: the nav strip and table wrappers are meant to
      // run off the edge and be swiped. Walk the ancestors and check the
      // computed value, not just an inline style attribute.
      let p = el;
      while (p && p !== document.body) {
        const ps = getComputedStyle(p);
        if (ps.overflowX === 'auto' || ps.overflowX === 'scroll'
            || ps.overflow === 'auto' || ps.overflow === 'scroll') return;
        p = p.parentElement;
      }
      // Off-canvas-until-focused skip links sit far to the left by design.
      if (st.position === 'absolute' && r.right < 0) return;
      bad.push((el.tagName.toLowerCase()
               + (el.id ? '#' + el.id : '')
               + (el.className && typeof el.className === 'string'
                  ? '.' + el.className.trim().split(/\\s+/)[0] : ''))
               + ' → ' + Math.round(r.right - w) + 'px');
    }
  });
  return bad.slice(0, 4);
}
"""

# Every control a user can press, and whether pressing it is wired to
# anything at all.
DEAD_CONTROLS = """
() => {
  const dead = [];
  document.querySelectorAll('button, [role=button], a.btn').forEach(el => {
    if (el.disabled) return;
    const oc = el.getAttribute('onclick');
    const href = el.getAttribute('href');
    const txt = (el.textContent || '').trim().slice(0, 40);
    if (!oc && !href && !el.type) dead.push(txt || el.outerHTML.slice(0, 50));
  });
  return dead.slice(0, 6);
}
"""

TINY_TAP = """
() => {
  const small = [];
  document.querySelectorAll('button, a.btn, [role=button]').forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    if (r.height < 32) small.push(((el.textContent||'').trim().slice(0,28)
      || el.id) + ' ' + Math.round(r.height) + 'px');
  });
  return small.slice(0, 5);
}
"""


def main():
    srv, port = serve()
    base = 'http://127.0.0.1:%d/' % port
    with sync_playwright() as pw:
        br = pw.chromium.launch()

        for vp, label in ((DESK, 'desktop'), (PHONE, 'phone')):
            # has_touch makes `@media (pointer: coarse)` apply, which is
            # what the enlarged tap targets are gated on.
            ctx = br.new_context(viewport=vp, has_touch=(label == 'phone'),
                                 is_mobile=(label == 'phone'),
                                 device_scale_factor=2 if label == 'phone' else 1)
            pg = ctx.new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append('console: ' + m.text)
                  if m.type == 'error' else None)

            for name in PAGES:
                del errs[:]
                url = base + ('' if name == 'index' else name)
                pg.goto(url, wait_until='networkidle')
                pg.wait_for_timeout(450)

                for e in errs:
                    note('BUG', name, '%s: JS error — %s' % (label, e[:140]))

                for o in pg.evaluate(OVERFLOW):
                    note('LAYOUT', name, '%s: overflows viewport — %s'
                         % (label, o))

                if label == 'phone':
                    for t in pg.evaluate(TINY_TAP):
                        note('TOUCH', name, 'tap target under 32px — %s' % t)

                for d in pg.evaluate(DEAD_CONTROLS):
                    note('DEAD', name, '%s: control with no handler — %s'
                         % (label, d))
            ctx.close()

        # ---- behaviour: the predictor is the whole product ----
        ctx = br.new_context(viewport=DESK)
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(base + 'cuet-course-predictor', wait_until='networkidle')
        pg.wait_for_timeout(400)

        # press Predict with nothing filled in
        del errs[:]
        pg.evaluate("()=>{ if(typeof predict==='function') predict(); }")
        pg.wait_for_timeout(400)
        empty = pg.evaluate(
            "()=>((document.getElementById('pOut')||{}).innerText||'').trim()")
        if errs:
            note('BUG', 'predictor', 'empty submit throws — %s' % errs[0][:120])
        if len(empty) < 15:
            note('UX', 'predictor',
                 'pressing Predict with nothing entered produces no message '
                 '(%d chars) — the user cannot tell what went wrong' % len(empty))

        # absurd marks
        for bad, why in ((-50, 'negative'), (9999, 'above maximum')):
            del errs[:]
            pg.evaluate("""(v)=>{
              document.querySelectorAll('input[type=number]').forEach(n=>{
                n.value=v; n.dispatchEvent(new Event('input',{bubbles:true}));
              });
              if(typeof predict==='function') predict();
            }""", bad)
            pg.wait_for_timeout(350)
            txt = pg.evaluate(
                "()=>((document.getElementById('pOut')||{}).innerText||'')")
            if errs:
                note('BUG', 'predictor', '%s marks throw — %s'
                     % (why, errs[0][:110]))
            elif 'not' not in txt.lower() and 'check' not in txt.lower() \
                    and 'between' not in txt.lower() and len(txt) > 400:
                note('UX', 'predictor',
                     '%s marks (%s) are accepted and produce a full '
                     'prediction with no warning' % (why, bad))

        # impossible marks must be refused, not answered
        for v in (9999, -50, 251):
            pg.goto(base + 'cuet-course-predictor', wait_until='networkidle')
            pg.wait_for_timeout(300)
            del errs[:]
            pg.evaluate("""(v)=>{
              const ins=document.querySelectorAll('#subList input[type=number]');
              if(ins[0]){ ins[0].value=v;
                ins[0].dispatchEvent(new Event('input',{bubbles:true})); }
              if(typeof predict==='function') predict();
            }""", v)
            pg.wait_for_timeout(300)
            txt = pg.evaluate(
                "()=>((document.getElementById('pOut')||{}).innerText||'')")
            if errs:
                note('BUG', 'predictor', 'marks=%s throws — %s' % (v, errs[0][:110]))
            elif 'cannot be right' not in txt:
                note('UX', 'predictor',
                     'marks=%s still produces a prediction instead of a '
                     'correction (%d chars)' % (v, len(txt)))

        # a share link with a hand-edited payload must not break the page
        del errs[:]
        pg.goto(base + 'cuet-course-predictor?r=k9-99999~cNOPE~zzz',
                wait_until='networkidle')
        pg.wait_for_timeout(400)
        if errs:
            note('BUG', 'predictor',
                 'a malformed share link throws — %s' % errs[0][:120])

        # search boxes with a term that cannot match
        for page, box in (('cuet-faqs', 'fqS'), ('know-your-college', 'kySearch')):
            pg.goto(base + page, wait_until='networkidle')
            pg.wait_for_timeout(350)
            has = pg.evaluate("(id)=>!!document.getElementById(id)", box)
            if not has:
                continue
            del errs[:]
            pg.evaluate("""(id)=>{
              const el=document.getElementById(id);
              el.value='zzzqqqxx';
              el.dispatchEvent(new Event('input',{bubbles:true}));
            }""", box)
            pg.wait_for_timeout(350)
            body = pg.evaluate("()=>document.querySelector('main').innerText")
            if errs:
                note('BUG', page, 'search throws — %s' % errs[0][:110])
            elif not re.search(r"\bno\b[^.]{0,20}\b(match|matches|result|results|found)\b"
                               r"|nothing (found|here)|try (another|a different)",
                               body, re.I):
                note('UX', page,
                     'a search with no matches shows an empty area and no '
                     '"nothing found" message')

        ctx.close()
        br.close()
    srv.shutdown()

    order = {'BUG': 0, 'DEAD': 1, 'UX': 2, 'LAYOUT': 3, 'TOUCH': 4}
    findings.sort(key=lambda f: (order.get(f[0], 9), f[1]))
    print('%d findings\n' % len(findings))
    for sev, page, what in findings:
        print('%-7s %-28s %s' % (sev, page, what))
    json.dump([{'sev': s, 'page': p, 'what': w} for s, p, w in findings],
              open('/tmp/audit.json', 'w'), indent=1)


if __name__ == '__main__':
    main()
