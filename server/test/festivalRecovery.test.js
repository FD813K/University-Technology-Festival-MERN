const test = require('node:test');
const assert = require('node:assert/strict');
const { karachiToInstant } = require('../src/utils/time');
const { dateResetViolation, resetClock, resetFirstDate, resetEntireFestival, RESET_CONFIRMATION } = require('../src/controllers/festivalRecoveryController');
const { isFestivalRecoveryEnabled } = require('../src/services/festivalRecoveryService');

function instant(value) {
  const parsed = karachiToInstant(value);
  assert.ok(parsed);
  return parsed;
}

function runWithoutConfirmation(handler, body) {
  return new Promise((resolve) => {
    handler({ body }, {}, resolve);
  });
}

test('recovery controls are enabled only in explicit development and test environments', () => {
  const originalEnvironment = process.env.NODE_ENV;
  try {
    for (const environment of ['development', 'test']) {
      process.env.NODE_ENV = environment;
      assert.equal(isFestivalRecoveryEnabled(), true);
    }
    for (const environment of ['production', 'staging', '']) {
      process.env.NODE_ENV = environment;
      assert.equal(isFestivalRecoveryEnabled(), false);
    }
    delete process.env.NODE_ENV;
    assert.equal(isFestivalRecoveryEnabled(), false);
  } finally {
    if (originalEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnvironment;
  }
});

test('recovery API routes are not mounted outside development/testing', () => {
  const originalEnvironment = process.env.NODE_ENV;
  const routesPath = require.resolve('../src/routes');
  const pathsFor = (environment) => {
    process.env.NODE_ENV = environment;
    delete require.cache[routesPath];
    const router = require(routesPath);
    const paths = router.stack
      .filter((layer) => layer.route)
      .map((layer) => layer.route.path);
    delete require.cache[routesPath];
    return paths;
  };

  try {
    const productionPaths = pathsFor('production');
    assert.equal(productionPaths.some((path) => path.includes('/recovery/')), false);
    for (const environment of ['development', 'test']) {
      const paths = pathsFor(environment);
      assert.equal(paths.some((path) => path === '/admin/festival/recovery/clock'), true);
      assert.equal(paths.some((path) => path === '/admin/festival/recovery/first-date'), true);
      assert.equal(paths.some((path) => path === '/admin/festival/recovery/entire'), true);
    }
  } finally {
    delete require.cache[routesPath];
    if (originalEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnvironment;
  }
});

test('first-date recovery validates registration closing and complete event schedules', () => {
  const validEvent = {
    code: 'SAFE1',
    closing: instant('2026-12-17T23:59'),
    eventDate: '2026-12-19',
    eventStartTime: '09:00',
    eventEndTime: '10:00',
  };
  assert.equal(dateResetViolation([validEvent], '2026-12-19'), null);
  assert.match(
    dateResetViolation([validEvent], '2026-12-17'),
    /registration must close before the festival starts/
  );
  assert.match(
    dateResetViolation([validEvent], '2026-12-20'),
    /scheduled event date/
  );
  assert.match(
    dateResetViolation([{ ...validEvent, eventEndTime: '08:59' }], '2026-12-19'),
    /occurrence schedule/
  );
  assert.equal(
    dateResetViolation([{ code: 'LEGACY1', closing: instant('2026-12-17T23:59') }], '2026-12-19'),
    null
  );
});

test('clock, first-date, and entire-festival resets require explicit confirmation', async () => {
  const originalEnvironment = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  try {
    const clockError = await runWithoutConfirmation(resetClock, { time: '2026-12-18T09:00' });
    assert.equal(clockError.status, 400);
    assert.match(clockError.message, /confirm/i);

    const dateError = await runWithoutConfirmation(resetFirstDate, { firstDate: '2026-12-19' });
    assert.equal(dateError.status, 400);
    assert.match(dateError.message, /confirm/i);

    const festivalError = await runWithoutConfirmation(resetEntireFestival, { confirmation: 'no' });
    assert.equal(festivalError.status, 400);
    assert.match(festivalError.message, new RegExp(RESET_CONFIRMATION));
  } finally {
    if (originalEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnvironment;
  }
});
