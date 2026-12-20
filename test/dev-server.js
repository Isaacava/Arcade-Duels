// Local stand-in for Vercel: serves /public and routes POST /api/match to the serverless handler.
const http = require('http'), fs = require('fs'), path = require('path');
const handler = require('../api/match.js');
const types = { '.html': 'text/html', '.js': 'text/javascript' };
http.createServer((req, res) => {
  if (req.url.startsWith('/api/match')) {
    let b = ''; req.on('data', d => b += d); req.on('end', () => {
      try { req.body = b ? JSON.parse(b) : {}; } catch { req.body = {}; }
      res.status = c => { res.statusCode = c; return res; };
      res.json = o => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
      handler(req, res);
    });
  } else {
    const f = path.join(__dirname, '../public', req.url === '/' ? 'index.html' : req.url.split('?')[0]);
    fs.readFile(f, (e, d) => e ? (res.statusCode = 404, res.end()) : (res.setHeader('Content-Type', types[path.extname(f)] || 'text/plain'), res.end(d)));
  }
}).listen(process.env.PORT || 3000, () => console.log('dev server up'));
