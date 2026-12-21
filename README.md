# @minahasa.js/socket.io

Mount Socket.IO on a Minahasa application, virtual host, or router.

[Documentation](https://minahasajs.bintvn.com/guide/plugins/socket.io) · [npm](https://www.npmjs.com/package/@minahasa.js/socket.io) · [Changelog](./CHANGELOG.md)

[![npm version](https://img.shields.io/npm/v/@minahasa.js/socket.io.svg?style=flat-square)](https://www.npmjs.com/package/@minahasa.js/socket.io)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](./LICENSE)

Public APIs may change between `0.x` releases.

## Installation

```sh
npm install minahasa "@minahasa.js/socket.io" socket.io@4.8.4 engine.io@6.6.13
```

```ts
import minahasa, { defineApp } from 'minahasa';
import { socketIO } from '@minahasa.js/socket.io';

const app = minahasa();

app.realtime(
  '/live',
  socketIO((io) => {
    io.of('/chat').on('connection', (socket) => {
      socket.on('chat:send', (text: unknown) => {
        if (typeof text === 'string') socket.emit('chat:received', text);
      });
    });
  }),
);

export default defineApp({ app });
```

Use `io('http://localhost:3000/chat', { path: '/live' })` from `socket.io-client`. Each mount handles polling and WebSocket upgrades on its own transport path. Declare namespace event schemas to document message contracts and validate inputs explicitly in native handlers.

See the [Minahasa realtime guide](https://minahasajs.bintvn.com/guide/realtime) for local setup, transport options, and AsyncAPI.
