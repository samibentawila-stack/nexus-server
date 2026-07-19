const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors({ origin: '*' }));
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

const rooms = {};

function getRoom(id) {
  if (!rooms[id]) rooms[id] = { messages: [], members: {} };
  return rooms[id];
}

io.on('connection', (socket) => {
  const { username, role, color } = socket.handshake.auth;
  socket.username = username;
  socket.role = role;
  socket.color = color;

  socket.on('room:join', ({ roomId }) => {
    socket.roomId = roomId;
    socket.join(roomId);
    const room = getRoom(roomId);
    room.members[socket.id] = { id: socket.id, username, color, role, online: true };
    socket.emit('history', room.messages.slice(-100));
    socket.to(roomId).emit('user:joined', { username, color, role });
    io.to(roomId).emit('room:members', {
      count: Object.keys(room.members).length,
      list: Object.values(room.members)
    });
  });

  socket.on('message:send', (msg) => {
    const room = getRoom(socket.roomId);
    room.messages.push(msg);
    if (room.messages.length > 500) room.messages = room.messages.slice(-500);
    socket.to(socket.roomId).emit('message:new', msg);
  });

  socket.on('message:delete', ({ id }) => {
    if (socket.role !== 'admin') return;
    const room = getRoom(socket.roomId);
    room.messages = room.messages.filter(m => m.id !== id);
    io.to(socket.roomId).emit('message:delete', { id });
  });

  socket.on('message:clear', () => {
    if (socket.role !== 'admin') return;
    getRoom(socket.roomId).messages = [];
    io.to(socket.roomId).emit('message:clear', {});
  });

  socket.on('admin:kick', ({ targetId, targetName }) => {
    if (socket.role !== 'admin') return;
    io.to(socket.roomId).emit('user:kicked', { targetId, targetName });
  });

  socket.on('user:typing', () => {
    socket.to(socket.roomId).emit('user:typing', { username });
  });

  socket.on('disconnect', () => {
    if (!socket.roomId) return;
    const room = getRoom(socket.roomId);
    delete room.members[socket.id];
    io.to(socket.roomId).emit('user:left', { username, id: socket.id });
    io.to(socket.roomId).emit('room:members', {
      count: Object.keys(room.members).length,
      list: Object.values(room.members)
    });
  });
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log('NEXUS Server running on port ' + PORT);
});
