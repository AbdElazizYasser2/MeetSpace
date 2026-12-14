import { randomUUID } from 'node:crypto';
import { io } from 'socket.io-client';

const [, , token, meetingId, dmUserId] = process.argv;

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
  'chat:message',
  'chat:deleted',
  'reaction:received',
  'hand:raised',
  'hand:lowered',
  'meeting:settings',
  'meeting:ended',
]) {
  socket.on(event, (data) => console.log(`<- ${event}`, data));
}

socket.on('connect_error', (e) => console.log('connect_error:', e.message));
socket.on('disconnect', (reason) => console.log('disconnected:', reason));

socket.on('connect', async () => {
  console.log('join      ', await emit('meeting:join', { meetingId }));

  console.log(
    'chat      ',
    await emit('chat:send', {
      content: 'Hello everyone',
      clientMessageId: randomUUID(),
    }),
  );

  if (dmUserId) {
    console.log(
      'dm        ',
      await emit('chat:send', { content: 'psst', to: dmUserId }),
    );
  }
  console.log('reaction  ', await emit('reaction:send', { reaction: 'CLAP' }));
  console.log('hand      ', await emit('hand:raise'));
  console.log('hands     ', await emit('hand:list'));
});
