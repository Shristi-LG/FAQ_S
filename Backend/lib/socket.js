/**
 * Socket.io server: authenticates with the same httpOnly cookies as the API
 * and puts each connection in its room (user:<id>, or "admins").
 */
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { setIO } = require('./realtime');
const { isRevoked } = require('./tokens');

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map((p) => p.trim().split('=')).filter((kv) => kv.length >= 2).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}

function attach(server) {
  const origins = (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map((s) => s.trim());
  const io = new Server(server, { cors: { origin: [...origins, 'http://localhost:5173'], credentials: true } });

  io.use(async (socket, next) => {
    const cookies = parseCookies(socket.handshake.headers.cookie);
    try {
      if (cookies.adminToken) {
        const p = jwt.verify(cookies.adminToken, process.env.JWT_ADMIN_SECRET);
        if (!p.pending2fa && !(await isRevoked(p.jti))) { socket.data.admin = p.adminId; return next(); }
      }
      if (cookies.studentToken) {
        const p = jwt.verify(cookies.studentToken, process.env.JWT_STUDENT_SECRET);
        if (!(await isRevoked(p.jti))) { socket.data.userId = p.userId; return next(); }
      }
    } catch { /* fall through */ }
    next(new Error('unauthorized'));
  });

  io.on('connection', (socket) => {
    if (socket.data.userId) socket.join(`user:${socket.data.userId}`);
    if (socket.data.admin) socket.join('admins');
  });

  setIO(io);
  return io;
}

module.exports = { attach, parseCookies };
