# @minahasa.js/socket.io

Mount Socket.IO on a Minahasa application, virtual host, or router.

[Documentation](https://minahasajs.bintvn.com/guide/plugins/socket.io) · [npm](https://www.npmjs.com/package/@minahasa.js/socket.io) · [Changelog](./CHANGELOG.md)

[![npm version](https://img.shields.io/npm/v/@minahasa.js/socket.io.svg?style=flat-square)](https://www.npmjs.com/package/@minahasa.js/socket.io)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](./LICENSE)

Public APIs may change between `0.x` releases.

Run this command once the exact versions are available on npm. For candidate archives, install the matching core and plugin tarballs in the same command and keep any transport versions shown here.

```sh
npm install --strict-peer-deps --save-exact minahasa@0.0.14 "@minahasa.js/socket.io@0.0.2" socket.io@4.8.4 engine.io@6.6.13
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

To mount on a virtual host, add `"@minahasa.js/virtual-host@0.0.1"` to the install command and follow the [virtual-host example](https://minahasajs.bintvn.com/guide/plugins/socket.io).

## Compatibility with Minahasa 0.0.12

Plugin 0.0.2 also accepts core 0.0.12. Use that core version’s `VirtualHost` import and CLI entry in existing applications. The repository example uses the current candidate versions.

Once plugin 0.0.1 is in the registry, the compatible upgrade command for that core version is below.

```sh
npm install --strict-peer-deps --save-exact minahasa@0.0.12 "@minahasa.js/socket.io@0.0.1" socket.io@4.8.4 engine.io@6.6.13
```

For released CLI commands with core 0.0.14, install `@minahasa.js/cli` separately. Use a regular dependency when production runs `minahasa start`; otherwise a dev dependency is sufficient. The repository example uses the unreleased global CLI workflow; see the [migration preview](https://github.com/bintvn/minahasa/blob/main/docs/next/global-cli.md). This plugin retains its core peer requirement.
