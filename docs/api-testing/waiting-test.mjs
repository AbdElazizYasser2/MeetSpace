import { io } from 'socket.io-client';

const [, , mode, token, meetingId] = process.argv;

const socket = io(`${process.env.API ?? 'http://localhost:3000'}/meetings`, {
  auth: { token },
  transports: ['websocket'],
});

const emit = (event, payload) =>
  new Promise((resolve) =>
    socket
      .timeout(5000)
      .emit(event, payload, (err, res) =>
        resolve(err ? { ok: false, error: { code: 'TIMEOUT' } } : res),
      ),
  );

for (const event of [
  'waiting:requested',
  'waiting:removed',
  'waiting:admitted',
  'waiting:denied',
  'waiting:status',
  'meeting:ended',
  'meeting:role',
  'meeting:settings',
]) {
  socket.on(event, (data) => console.log(`<- ${event}`, data));
}

socket.on('connect_error', (e) => console.log('connect_error:', e.message));
socket.on('disconnect', (reason) => console.log('disconnected:', reason));

socket.on('connect', async () => {
  if (mode === 'guest') {
    console.log('waiting:join', await emit('waiting:join', { meetingId }));
  } else {
    console.log('meeting:join', await emit('meeting:join', { meetingId }));
    console.log('waiting:list', await emit('waiting:list'));
  }
});

process.stdin.on('data', async (chunk) => {
  const [command, id] = chunk.toString().trim().split(/\s+/);
  const event = {
    admit: 'waiting:admit',
    deny: 'waiting:deny',
    all: 'waiting:admit-all',
  }[command];

  if (event) {
    console.log(
      event,
      await emit(event, id ? { participantId: id } : undefined),
    );
  }
});
