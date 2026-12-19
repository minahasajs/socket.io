import { defineApp } from 'minahasa';
import { VirtualHost } from '@minahasa.js/virtual-host';
import { socketIO } from '@minahasa.js/socket.io';

const localhost = new VirtualHost({
  default: true,
});

localhost.get('/', (_request, response) => {
  response.status(200).json({
    success: true,
    message: `Welcome to ${process.env['APP_NAME']}`,
  });
});

localhost.realtime(
  '/chat',
  socketIO((io) => {
    io.on('connection', (socket) => {
      socket.on('message', (text) => {
        if (typeof text === 'string' && text.toLowerCase().includes('halo')) {
          io.emit('message', 'Halo juga!');
        }

        console.log('text', text);
      });
    });
  }),
);

export default defineApp({
  vhosts: { localhost },
});
