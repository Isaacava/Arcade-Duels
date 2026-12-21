// Thin entry point: loads the real handler inside try/catch so a load-time failure
// returns a readable JSON error instead of Vercel's generic "A server error has occurred".
let impl;
module.exports = async (req, res) => {
  try { impl = impl || require('../lib/handler'); }
  catch (e) { return res.status(500).json({ error: 'server failed to load: ' + e.message }); }
  return impl(req, res);
};
