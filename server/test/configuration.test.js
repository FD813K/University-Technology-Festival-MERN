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

test('Vercel API function restores nested routes and reports missing production database safely', () => {
  const environment = {
    ...process.env,
    NODE_ENV: 'production',
    JWT_SECRET: 'a'.repeat(48),
  };
  delete environment.MONGO_URI;

  const result = runNode(
    [
      "const handler = require('./api');",
      "const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { console.log(JSON.stringify({ status: this.statusCode, body })); } };",
      "const request = { url: '/api/index?__apiPath=events%2FCL707&apiPath=events%2FCL707&filter=upcoming' };",
      "handler(request, response).then(() => console.log(JSON.stringify({ url: request.url }))).catch((error) => { console.error(error); process.exitCode = 1; });",
    ].join('\n'),
    environment,
  );

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\"status\":503/);
  assert.match(result.stdout, /Database connection is unavailable/);
  assert.match(result.stdout, /\/api\/events\/CL707\?filter=upcoming/);
  assert.equal(result.stdout.includes('apiPath='), false);
});
