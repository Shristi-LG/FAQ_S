/** Socket.io bridge. server.js installs the io instance; tests run without one. */
let io = null;

function setIO(instance) { io = instance; }
function emitToUser(userId, event, payload) {
  if (io && userId) io.to(`user:${userId}`).emit(event, payload);
}
function emitToAdmins(event, payload) {
  if (io) io.to('admins').emit(event, payload);
}
function broadcast(event, payload) {
  if (io) io.emit(event, payload);
}

module.exports = { setIO, emitToUser, emitToAdmins, broadcast };
