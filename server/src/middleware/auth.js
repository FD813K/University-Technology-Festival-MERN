const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const configuredSecret = process.env.JWT_SECRET;
const normalizedSecret = typeof configuredSecret === 'string' ? configuredSecret.trim() : '';
const isPlaceholderSecret = /^(?:change[-_ ]?me|replace[-_ ]?with|your[-_ ]|<)/i.test(normalizedSecret);
if (
  process.env.NODE_ENV === 'production' &&
  (!normalizedSecret || isPlaceholderSecret || normalizedSecret.length < 32)
) {
  throw new Error('A unique, non-placeholder JWT_SECRET of at least 32 characters is required in production.');
}
// In development, use a per-process random secret instead of a predictable
// hard-coded signing key. Set JWT_SECRET to keep local tokens valid across restarts.
const JWT_SECRET = normalizedSecret || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL = '12h';

function signToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), role: user.role, ver: Number(user.tokenVersion || 0) },
    JWT_SECRET,
    { expiresIn: TOKEN_TTL }
  );
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Verifies the Bearer JWT and loads the current user and token version. */
async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new HttpError(401, 'Authentication required. Please sign in.');

    let payload;
    try {
      payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    } catch (error) {
      throw new HttpError(401, 'Your session has expired or the token is invalid. Please sign in again.');
    }

    const user = await User.findById(payload.sub).select('+tokenVersion');
    if (!user) throw new HttpError(401, 'Account no longer exists. Please sign in again.');
    if (Number(payload.ver || 0) !== Number(user.tokenVersion || 0)) {
      throw new HttpError(401, 'This session has been signed out. Please sign in again.');
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

/** Role-based authorization — enforced on the backend, never only in the UI. */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new HttpError(401, 'Authentication required. Please sign in.'));
    if (!roles.includes(req.user.role)) {
      return next(new HttpError(403, `Access denied: this action requires the ${roles.join(' or ')} role.`));
    }
    next();
  };
}

/** Attaches a current user when a valid, non-revoked token is present. */
async function optionalAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (token) {
      const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
      const user = await User.findById(payload.sub).select('+tokenVersion');
      if (user && Number(payload.ver || 0) === Number(user.tokenVersion || 0)) req.user = user;
    }
  } catch (error) {
    req.user = null;
  }
  next();
}

module.exports = { signToken, requireAuth, requireRole, optionalAuth, HttpError, JWT_SECRET };
