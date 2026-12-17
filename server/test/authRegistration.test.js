const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const authController = require('../src/controllers/authController');
const userController = require('../src/controllers/userController');

async function withUserStubs(stubs, operation) {
  const original = {
    findOne: User.findOne,
    create: User.create,
  };
  Object.assign(User, stubs);
  try {
    await operation();
  } finally {
    Object.assign(User, original);
  }
}

function invoke(handler, body) {
  return new Promise((resolve) => {
    const response = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(value) {
        resolve({ statusCode: this.statusCode, body: value });
      },
    };
    const next = (error) => resolve({
      statusCode: error.status || 500,
      body: { message: error.message },
    });
    Promise.resolve(handler({ body, params: {}, query: {} }, response, next)).catch(next);
  });
}

function storedUser(data) {
  return {
    ...data,
    _id: new mongoose.Types.ObjectId(),
    tokenVersion: 0,
    toSafeJSON() {
      return { id: this._id, name: this.name, email: this.email, role: this.role };
    },
  };
}

test('public registration always creates a participant and rejects requested privileged roles', async () => {
  const created = [];
  await withUserStubs({
    findOne: async () => null,
    create: async (data) => {
      created.push(data);
      return storedUser(data);
    },
  }, async () => {
    const participant = await invoke(authController.register, {
      name: '  Test Participant ',
      email: '  Participant@Example.COM ',
      password: 'participant-password',
      university: '  Example University ',
      division: 'B',
    });

    assert.equal(participant.statusCode, 201);
    assert.equal(participant.body.user.role, 'participant');
    assert.equal(created[0].role, 'participant');
    assert.equal(created[0].email, 'participant@example.com');
    assert.equal(created[0].university, 'Example University');

    for (const role of ['organizer', 'judge', 'admin', 'organizer_pending']) {
      const rejected = await invoke(authController.register, {
        name: 'Attempted Privileged Account',
        email: `${role}@example.com`,
        password: 'participant-password',
        role,
      });
      assert.equal(rejected.statusCode, 400, `${role} must be rejected`);
    }
    assert.equal(created.length, 1, 'rejected roles must not create accounts');
  });
});

test('public registration detects existing emails after trimming and case normalization', async () => {
  let lookedUpEmail;
  let createCalled = false;
  await withUserStubs({
    findOne: async (query) => {
      lookedUpEmail = query.email;
      return { _id: 'existing' };
    },
    create: async () => {
      createCalled = true;
      return null;
    },
  }, async () => {
    const response = await invoke(authController.register, {
      name: 'Duplicate',
      email: '  Person@Example.com ',
      password: 'participant-password',
      university: 'Example University',
      division: 'A',
    });
    assert.equal(response.statusCode, 409);
    assert.equal(lookedUpEmail, 'person@example.com');
    assert.equal(createCalled, false);
  });
});

test('administrator account creation accepts organizers and judges only', async () => {
  const created = [];
  await withUserStubs({
    findOne: async () => null,
    create: async (data) => {
      created.push(data);
      return storedUser(data);
    },
  }, async () => {
    for (const role of ['organizer', 'judge']) {
      const response = await invoke(userController.createUser, {
        name: `Test ${role}`,
        email: `${role}@example.com`,
        password: 'administrator-created-password',
        role,
      });
      assert.equal(response.statusCode, 201);
      assert.equal(response.body.user.role, role);
    }

    for (const role of ['participant', 'admin', 'organizer_pending']) {
      const response = await invoke(userController.createUser, {
        name: 'Invalid Role',
        email: `${role}@example.com`,
        password: 'administrator-created-password',
        role,
      });
      assert.equal(response.statusCode, 400, `${role} must not be created here`);
    }
    assert.deepEqual(created.map((user) => user.role), ['organizer', 'judge']);
  });
});