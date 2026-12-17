/**
 * Integration-test harness: in-memory MongoDB + the real Express app.
 *   const h = await setup(); ... await teardown();
 */
process.env.NODE_ENV = 'test';
process.env.JWT_STUDENT_SECRET ||= 'test-student-secret';
process.env.JWT_ADMIN_SECRET ||= 'test-admin-secret';
process.env.CLIENT_URL ||= 'http://localhost:5173';
process.env.EMBEDDINGS_DISABLED ||= '1'; // keyword-only search in tests (no model download)

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongod;

async function setup() {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const { createApp } = require('../app');
  return { app: createApp() };
}

async function teardown() {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
}

async function clearDb() {
  const cols = await mongoose.connection.db.collections();
  await Promise.all(cols.map((c) => c.deleteMany({})));
}

let seq = 0;
async function makeUser(overrides = {}) {
  const User = require('../models/User');
  seq += 1;
  const password = overrides.password || 'password123';
  const user = await User.create({
    name: overrides.name || `Student ${seq}`,
    email: overrides.email || `student${seq}@test.dev`,
    passwordHash: await bcrypt.hash(password, 4),
    ...Object.fromEntries(Object.entries(overrides).filter(([k]) => k !== 'password')),
  });
  return { user, password };
}

async function makeAdmin() {
  const Admin = require('../models/Admin');
  seq += 1;
  const admin = await Admin.create({ name: 'Admin', email: `admin${seq}@test.dev`, passwordHash: await bcrypt.hash('adminpass123', 4) });
  return { admin, password: 'adminpass123' };
}

/** A supertest agent (keeps cookies) logged in as the given student. */
async function studentAgent(app, overrides = {}) {
  const { user, password } = await makeUser(overrides);
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email: user.email, password });
  if (res.status !== 200) throw new Error(`student login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, user };
}

async function adminAgent(app) {
  const { admin, password } = await makeAdmin();
  const agent = request.agent(app);
  const res = await agent.post('/api/admin/auth/login').send({ email: admin.email, password });
  if (res.status !== 200) throw new Error(`admin login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, admin };
}

async function makeCategory(name = 'General') {
  const Category = require('../models/Category');
  return Category.create({ name, slug: `${name.toLowerCase().replace(/\s+/g, '-')}-${++seq}` });
}

async function makeFaq(overrides = {}) {
  const FAQ = require('../models/FAQ');
  seq += 1;
  return FAQ.create({
    question: `Question ${seq}?`,
    answer: `Answer ${seq}.`,
    category: 'GENERAL',
    moduleNumber: 1,
    questionNumber: seq,
    sectionId: `q-1-${seq}`,
    displayNumber: `1.${seq}`,
    ...overrides,
  });
}

module.exports = { setup, teardown, clearDb, makeUser, makeAdmin, studentAgent, adminAgent, makeCategory, makeFaq, request };
