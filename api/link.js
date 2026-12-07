/* Abre un link corto de Google Maps (maps.app.goo.gl/…) y devuelve el link largo,
   que trae las coordenadas. El navegador no puede hacerlo solo (Google no lo permite
   desde otra página), por eso lo hace Vercel. Solo acepta links de Google. */
const PERMITIDOS = /^(maps\.app\.goo\.gl|goo\.gl|g\.co|maps\.google\.com|(www\.)?google\.com(\.ar)?)$/i;

module.exports = async function (req, res) {
  res.setHeader('Cache-Control', 'no-store');
  let actual;
  try { actual = new URL(String((req.query && req.query.u) || '')); } catch (e) { return res.status(400).json({ error: 'link' }); }
  if (actual.protocol !== 'https:' || !PERMITIDOS.test(actual.hostname)) return res.status(400).json({ error: 'solo links de Google Maps' });
  try {
    for (let i = 0; i < 6; i++) {
      const r = await fetch(actual.href, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0' } });
      const loc = r.headers.get('location');
      if (!loc) break;
      const sig = new URL(loc, actual.href);
      if (!PERMITIDOS.test(sig.hostname) && !/(^|\.)google\.[a-z.]+$/i.test(sig.hostname)) break;
      actual = sig;
    }
    return res.status(200).json({ url: actual.href });
  } catch (e) {
    return res.status(502).json({ error: 'no se pudo abrir el link' });
  }
};
