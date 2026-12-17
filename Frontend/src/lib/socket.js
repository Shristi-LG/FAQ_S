import { io } from 'socket.io-client';

let socket = null;

/** Shared Socket.io connection (cookie-authenticated). */
export function getSocket() {
  if (!socket) {
    const base = (import.meta.env.VITE_API_URL || 'http://localhost:5002/api').replace(/\/api\/?$/, '');
    socket = io(base, { withCredentials: true, autoConnect: true, reconnectionDelayMax: 30000 });
  }
  return socket;
}

export function closeSocket() {
  socket?.disconnect();
  socket = null;
}
