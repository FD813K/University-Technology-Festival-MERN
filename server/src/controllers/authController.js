const bcrypt = require('bcrypt');
const User = require('../models/User');
const { signToken, HttpError } = require('../middleware/auth');
const { DIVISIONS } = require('../models/User');

/** Public registration creates participant accounts only. */
async function register(req, res, next) {
  try {
    const { name, email, password, university, division } = req.body || {};
    if (!name || !String(name).trim()) throw new HttpError(400, 'Name is required.');
    if (!email || !String(email).trim()) throw new HttpError(400, 'Email is required.');
    if (!password || String(password).length < 8) {
      throw new HttpError(400, 'Password is required and must be at least 8 characters.');
    }
    if (req.body?.role !== undefined && req.body.role !== 'participant') {
      throw new HttpError(400, 'Public registration can only create participant accounts.');
    }
    if (!university || !String(university).trim()) throw new HttpError(400, 'University is required.');
    if (!DIVISIONS.includes(division)) {
      throw new HttpError(400, 'Academic division must be A, B or C.');
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      throw new HttpError(409, 'An account with this email address already exists.');
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      passwordHash,
      role: 'participant',
      university: String(university).trim(),
      division,
    });

    const token = signToken(user);
    res.status(201).json({
      token,
      user: user.toSafeJSON(),
      message: 'Participant account created.',
    });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) throw new HttpError(400, 'Email and password are required.');
    const user = await User.findOne({ email: String(email).trim().toLowerCase() }).select(
      '+passwordHash +tokenVersion'
    );
    if (!user) throw new HttpError(401, 'Invalid email or password.');
    const ok = await bcrypt.compare(String(password), user.passwordHash);
    if (!ok) throw new HttpError(401, 'Invalid email or password.');
    const token = signToken(user);
    res.json({ token, user: user.toSafeJSON() });
  } catch (err) {
    next(err);
  }
}

async function me(req, res, next) {
  try {
    res.json({ user: req.user.toSafeJSON() });
  } catch (err) {
    next(err);
  }
}

// Sign Out revokes existing tokens through the account token version.
async function logout(req, res, next) {
  try {
    // Incrementing the token version revokes every previously issued JWT for
    // this account, including copies replayed after the browser signs out.
    req.user.tokenVersion = Number(req.user.tokenVersion || 0) + 1;
    await req.user.save();
    res.json({ message: 'Signed out.' });
  } catch (err) {
    next(err);
  }
}

module.exports = { register, login, me, logout };
