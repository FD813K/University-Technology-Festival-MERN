const path = require('path');
const express = require('express');
const cors = require('cors');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
const configuredOrigins = (process.env.CLIENT_ORIGIN || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173'))
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const allowedOrigins = new Set(configuredOrigins);

app.use((req, res, next) => {
  const origin = req.get('Origin');
  const forwardedProto = (req.get('x-forwarded-proto') || req.protocol).split(',')[0].trim();
  const forwardedHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
  const requestOrigin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : '';
  const isSameOrigin = Boolean(origin && origin === requestOrigin);

  // Same-origin production requests are always accepted. Cross-origin browser
  // requests must match the explicit CLIENT_ORIGIN allowlist.
  if (origin && !isSameOrigin && !allowedOrigins.has(origin)) {
    return res.status(403).json({ message: 'This origin is not allowed by the server CORS policy.' });
  }

  return cors({ origin: origin || false, credentials: true })(req, res, next);
});
app.use(express.json({ limit: '1mb' }));

app.use('/api', routes);

// In production the Express server also serves the built React client,
// including SPA fallback for direct URL access and refresh.
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
app.use(express.static(clientDist));
app.get('*', (req, res, next) => {
  if (req.path === '/api' || req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(clientDist, 'index.html'), (err) => {
    if (err) next();
  });
});

app.use(notFound);
app.use(errorHandler);

module.exports = app;
