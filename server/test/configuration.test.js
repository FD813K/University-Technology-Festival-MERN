const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const serverDirectory = path.resolve(__dirname, '..');

function runNode(script, environment) {
  return spawnSync(process.execPath, ['-e', script], {
    cwd: serverDirectory,
    env: environment,
    encoding: 'utf8',
  });
}

test('production rejects missing, weak, and placeholder JWT secrets without echoing them', () => {
  const invalidSecrets = [
    '',
    'short',
    'change-me-in-production',
    'replace-with-a-random-secret-at-least-32-characters',
  ];
  for (const secret of invalidSecrets) {
    const environment = { ...process.env, NODE_ENV: 'production', JWT_SECRET: secret };
    const result = runNode("require('./src/middleware/auth')", environment);
    const output = `${result.stdout}${result.stderr}`;
    assert.notEqual(result.status, 0);
    assert.match(output, /non-placeholder JWT_SECRET of at least 32 characters/);
    if (secret) assert.equal(output.includes(secret), false);
  }

  const valid = runNode("require('./src/middleware/auth')", {
    ...process.env,
    NODE_ENV: 'production',
    JWT_SECRET: 'a'.repeat(48),
  });
  assert.equal(valid.status, 0, valid.stderr);
});

test('production reports missing and malformed MongoDB configuration safely', () => {
  const script = [
    "require('./src/config/db')()",
    ".catch((error) => { console.error(error.message); process.exitCode = 1; });",
  ].join('');
  const missingEnvironment = { ...process.env, NODE_ENV: 'production' };
  delete missingEnvironment.MONGO_URI;
  const missing = runNode(script, missingEnvironment);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /MONGO_URI is required in production/);

  const invalidUri = 'not-a-mongodb-uri';
  const malformed = runNode(script, {
    ...process.env,
    NODE_ENV: 'production',
    MONGO_URI: invalidUri,
  });
  assert.notEqual(malformed.status, 0);
  assert.match(malformed.stderr, /valid mongodb:\/\/ or mongodb\+srv:\/\/ connection string/);
  assert.equal(malformed.stderr.includes(invalidUri), false);
});
