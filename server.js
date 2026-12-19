const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.static(__dirname));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

const rooms = new Map();

io.on('connection', (socket) => {
    socket.on('joinRoom', ({ roomId, userName }) => {
        socket.join(roomId);
        socket.roomId = roomId;

        if (!rooms.has(roomId)) {
            rooms.set(roomId, {
                white: null,
                black: null,
                fenState: null,
                turn: 'w',
                timers: { w: 600, b: 600 },
                movesHistory: [],
                interval: null
            });
        }

        const room = rooms.get(roomId);
        let role = 'spectator';

        if (!room.white || room.white.id === socket.id) {
            room.white = { id: socket.id, name: userName || 'اللاعب الأبيض' };
            role = 'w';
        } else if (!room.black || room.black.id === socket.id) {
            room.black = { id: socket.id, name: userName || 'اللاعب الأسود' };
            role = 'b';
        }

        socket.emit('assignedRole', {
            role,
            white: room.white,
            black: room.black,
            fenState: room.fenState,
            turn: room.turn,
            timers: room.timers,
            movesHistory: room.movesHistory
        });

        io.to(roomId).emit('playersUpdate', {
            white: room.white,
            black: room.black
        });

        if (room.white && room.black && !room.interval) {
            room.interval = setInterval(() => {
                if (room.timers[room.turn] > 0) {
                    room.timers[room.turn]--;
                    io.to(roomId).emit('timerSync', room.timers);
                }
            }, 1000);
        }
    });

    socket.on('syncMove', ({ roomId, boardState, lastMove, turn, movesHistory, statusText, isCheck, isGameOver }) => {
        const room = rooms.get(roomId);
        if (!room) return;

        room.fenState = boardState;
        room.turn = turn;
        room.movesHistory = movesHistory;

        if (isGameOver && room.interval) {
            clearInterval(room.interval);
            room.interval = null;
        }

        socket.to(roomId).emit('opponentMove', {
            boardState,
            lastMove,
            turn,
            movesHistory,
            statusText,
            isCheck,
            isGameOver
        });
    });

    socket.on('resetRequest', ({ roomId }) => {
        const room = rooms.get(roomId);
        if (!room) return;
        room.fenState = null;
        room.turn = 'w';
        room.timers = { w: 600, b: 600 };
        room.movesHistory = [];
        io.to(roomId).emit('gameReset');
    });

    socket.on('resignGame', ({ roomId, loserColor }) => {
        const room = rooms.get(roomId);
        if (room && room.interval) {
            clearInterval(room.interval);
            room.interval = null;
        }
        io.to(roomId).emit('playerResigned', { loserColor });
    });

    socket.on('disconnect', () => {
        const roomId = socket.roomId;
        if (!roomId || !rooms.has(roomId)) return;
        const room = rooms.get(roomId);

        if (room.white && room.white.id === socket.id) room.white = null;
        if (room.black && room.black.id === socket.id) room.black = null;

        io.to(roomId).emit('playersUpdate', {
            white: room.white,
            black: room.black
        });

        if (!room.white && !room.black) {
            if (room.interval) clearInterval(room.interval);
            rooms.delete(roomId);
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Chess Socket Server running on port ${PORT}`));
