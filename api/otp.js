// Vercel serverless function: /api/otp
// OPTIONAL. The site works without this — it falls back to send-to-verify,
// which costs nothing and needs no key. Deploy this only if you want true
// one-click email OTP.
//
// Uses Resend's free tier (3,000 emails/month, no card required).
//   1. Sign up at resend.com, verify your sending domain.
//   2. Add RESEND_API_KEY and OTP_FROM as Vercel environment variables.
//      OTP_FROM must be an address on your verified domain,
//      e.g. "CUETPedia <noreply@cuetpedia.in>"
//   3. Redeploy. The site auto-detects this endpoint and switches modes.
//
// Codes live in memory with a 10-minute expiry. Serverless instances are
// recycled, so a code can be lost if the instance cycles between send and
// verify — acceptable for a mailing-list signup, not acceptable for auth.
// For anything security-sensitive, store codes in Upstash Redis or Vercel KV
// (both have free tiers) instead of the Map below.

const codes = new Map(); // email -> { code, exp, tries }
const TTL = 10 * 60 * 1000;
const MAX_TRIES = 5;
const sent = new Map();  // email -> last send timestamp (rate limit)
const COOLDOWN = 60 * 1000;

function clean() {
  const now = Date.now();
  for (const [k, v] of codes) if (v.exp < now) codes.delete(k);
  for (const [k, t] of sent) if (now - t > COOLDOWN * 5) sent.delete(k);
}

const validEmail = (e) =>
  typeof e === 'string' && e.length < 255 && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(e);

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  clean();
  const { action, email, code, probe } = req.body || {};

  // the front end probes this endpoint to decide which verification mode to show
  if (probe) {
    return res.status(200).json({ ok: true, configured: !!process.env.RESEND_API_KEY });
  }

  if (!validEmail(email)) return res.status(400).json({ error: 'Invalid email address' });
  const key = email.toLowerCase();

  if (action === 'send') {
    if (!process.env.RESEND_API_KEY) {
      return res.status(503).json({ error: 'OTP service not configured on this deployment' });
    }
    const last = sent.get(key);
    if (last && Date.now() - last < COOLDOWN) {
      const wait = Math.ceil((COOLDOWN - (Date.now() - last)) / 1000);
      return res.status(429).json({ error: `Please wait ${wait}s before requesting another code` });
    }
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    codes.set(key, { code: otp, exp: Date.now() + TTL, tries: 0 });
    sent.set(key, Date.now());

    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: process.env.OTP_FROM || 'CUETPedia <noreply@example.com>',
          to: [email],
          subject: `${otp} is your CUETPedia verification code`,
          text:
`Your CUETPedia verification code is ${otp}

It expires in 10 minutes. Enter it on the subscribe form to confirm this address.

If you did not request this, ignore this email — no list was joined.`,
          html:
`<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#0f1729">
  <h2 style="margin:0 0 6px;font-size:18px">CUETPedia verification</h2>
  <p style="margin:0 0 18px;color:#45536b;font-size:14px">Enter this code on the subscribe form to confirm your email address.</p>
  <div style="font-size:30px;font-weight:800;letter-spacing:7px;text-align:center;padding:16px;background:#f4f6f9;border:2px dashed #0b57d0;border-radius:8px">${otp}</div>
  <p style="margin:18px 0 0;color:#424a53;font-size:13px">Expires in 10 minutes. If you did not request this, ignore this email — no list was joined.</p>
</div>`
        })
      });
      if (!r.ok) {
        const t = await r.text();
        console.error('Resend error:', t);
        return res.status(502).json({ error: 'Could not send the email. Check the sending domain.' });
      }
      return res.status(200).json({ sent: true });
    } catch (e) {
      console.error(e);
      return res.status(500).json({ error: 'Mail provider unreachable' });
    }
  }

  if (action === 'verify') {
    const rec = codes.get(key);
    if (!rec) return res.status(400).json({ error: 'No code pending for that address. Request a new one.' });
    if (rec.exp < Date.now()) { codes.delete(key); return res.status(400).json({ error: 'That code expired. Request a new one.' }); }
    rec.tries += 1;
    if (rec.tries > MAX_TRIES) { codes.delete(key); return res.status(429).json({ error: 'Too many attempts. Request a new code.' }); }
    if (String(code) !== rec.code) return res.status(400).json({ error: 'Incorrect code' });
    codes.delete(key);
    return res.status(200).json({ verified: true });
  }

  return res.status(400).json({ error: 'Unknown action' });
}
