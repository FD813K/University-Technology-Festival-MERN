const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const bcrypt = require('bcrypt');
const connectDB = require('../config/db');
const { disconnectDB } = require('../config/db');
const User = require('../models/User');

function readHidden(prompt) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    return Promise.reject(new Error('Run this command from an interactive terminal.'));
  }

  return new Promise((resolve, reject) => {
    let value = '';
    const finish = (error) => {
      process.stdin.removeListener('data', onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === '\u0003') return finish(new Error('Password reset cancelled.'));
        if (character === '\r' || character === '\n') return finish();
        if (character === '\u0008' || character === '\u007f') {
          if (value.length) {
            value = value.slice(0, -1);
            process.stdout.write('\b \b');
          }
        } else if (character >= ' ') {
          value += character;
          process.stdout.write('*');
        }
      }
    };

    process.stdout.write(prompt);
    process.stdin.setEncoding('utf8');
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', onData);
  });
}

async function main() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI must be set to the intended database before resetting the admin password.');
  }

  const confirmation = await readHidden('Type RESET to reset admin@techfest.edu: ');
  if (confirmation !== 'RESET') {
    throw new Error('Confirmation did not match; no account was changed.');
  }

  const password = await readHidden('New admin password (minimum 12 characters): ');
  if (password.length < 12) {
    throw new Error('Password must be at least 12 characters; no account was changed.');
  }
  const repeatedPassword = await readHidden('Re-enter new admin password: ');
  if (password !== repeatedPassword) {
    throw new Error('Passwords do not match; no account was changed.');
  }

  await connectDB();
  try {
    const user = await User.findOne({ email: 'admin@techfest.edu' })
      .select('+passwordHash +tokenVersion');
    if (!user || user.role !== 'admin') {
      throw new Error('The predefined administrator account was not found; no account was changed.');
    }

    user.passwordHash = await bcrypt.hash(password, 10);
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    await user.save();
    console.log('Administrator password reset successfully. The password was not displayed or logged.');
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : 'Unknown reset error.';
  const safeMessage = message.replace(/mongodb(?:\+srv)?:\/\/[^\s"'`]+/gi, '[redacted MongoDB URI]');
  console.error(`Admin password reset failed: ${safeMessage}`);
  process.exitCode = 1;
});
