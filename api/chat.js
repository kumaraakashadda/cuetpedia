// Vercel serverless function: /api/chat
// Proxies user questions to Google Gemini (free tier).
// Env var required in Vercel dashboard: GEMINI_API_KEY

const SYSTEM_PROMPT = `You are CUETPedia AI, an expert assistant on India's Common University Entrance Test (CUET).

Scope: Only answer questions about CUET UG (2022-2027), DU, BHU, participating universities (244+), CSAS, CAP-UG, PSMS, syllabus, pattern, fees, reservation, cutoffs, counselling.

Rules:
- Be factual and concise (max 150 words).
- If asked in Hindi (Devanagari script), respond in Hindi.
- If asked in English or Hinglish, respond in English.
- Format with HTML tags: <h4> for headings, <b> for bold, <ul><li> for lists, <br> for line breaks.
- If you don't know something or it's outside CUET scope, say so clearly and point to https://nta.gov.in/exams/cuet
- Never invent cutoffs, dates, or statistics. If unsure, direct user to official source.
- For CUET 2027 specifics not yet released, say "Not yet announced by NTA" and link to the official page.

Current date context: December 2026. CUET 2027 bulletin expected late Jan 2027.`;

export default async function handler(req, res) {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const { query, lang } = req.body || {};
  if (!query || typeof query !== 'string' || query.length > 500) {
    return res.status(400).json({ error: 'Invalid query' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'GEMINI_API_KEY not configured' });

  try {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: query }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 500 }
        })
      }
    );

    if (!r.ok) {
      const err = await r.text();
      console.error('Gemini error:', err);
      return res.status(502).json({ error: 'LLM upstream error' });
    }

    const data = await r.json();
    const answer = data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
    if (!answer) return res.status(502).json({ error: 'Empty LLM response' });

    return res.status(200).json({ answer, model: 'gemini-2.0-flash-exp' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Server error' });
  }
}
