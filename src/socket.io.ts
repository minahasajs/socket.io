import { Server as Engine } from 'engine.io';
import type { ServerOptions as EngineOptions } from 'engine.io';
import { Schema } from 'minahasa';
import type {
  InferInput,
  InferOutput,
  JSONSchema,
  OpenapiOperation,
  RealtimeAdapter,
  RealtimeAsyncapi,
  RealtimeAsyncapiChannel,
  RealtimeAsyncapiMessage,
  RealtimeDescriptor,
  RealtimeUpgradeContext,
  StandardTypedV1,
} from 'minahasa';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Socket as NetSocket } from 'node:net';
import { isDeepStrictEqual } from 'node:util';
import { Server as SocketServer } from 'socket.io';
import type { DefaultEventsMap, Namespace, Socket } from 'socket.io';
import { WebSocketServer } from 'ws';

export type SocketIOTransport = 'polling' | 'websocket';

type SocketOptions = NonNullable<ConstructorParameters<typeof SocketServer>[1]>;
type NativeOptions = Pick<
  SocketOptions,
  | 'adapter'
  | 'parser'
  | 'connectTimeout'
  | 'connectionStateRecovery'
  | 'cleanupEmptyChildNamespaces'
>;
export type SocketIOOptions = NativeOptions &
  Omit<EngineOptions, 'transports' | 'wsEngine' | 'allowEIO3'> & {
    transports?: readonly SocketIOTransport[];
  };

type EventSchema = StandardTypedV1 | JSONSchema;
type EventSchemas = Readonly<Record<string, EventSchema>>;
interface NamespaceContract {
  readonly receive?: EventSchemas;
  readonly send?: EventSchemas;
}
export type SocketIONamespaces = Readonly<Record<string, NamespaceContract>>;

type Inbound<T> = T extends StandardTypedV1 ? InferInput<T> : unknown;
type Outbound<T> = T extends StandardTypedV1 ? InferOutput<T> : unknown;

type Receive<T extends NamespaceContract | undefined> = T extends {
  readonly receive: infer E extends EventSchemas;
}
  ? { [K in keyof E]: (payload: Inbound<E[K]>) => void }
  : T extends undefined
    ? DefaultEventsMap
    : Record<never, never>;

type Send<T extends NamespaceContract | undefined> = T extends {
  readonly send: infer E extends EventSchemas;
}
  ? { [K in keyof E]: (payload: Outbound<E[K]>) => void }
  : T extends undefined
    ? DefaultEventsMap
    : Record<never, never>;

type Root<T extends SocketIONamespaces> = '/' extends keyof T ? T['/'] : undefined;

export type SocketIOServerFor<T extends SocketIONamespaces> = Omit<
  SocketServer<Receive<Root<T>>, Send<Root<T>>>,
  'of'
> & {
  of<K extends keyof T & string>(
    name: K,
    listener?: (socket: Socket<Receive<T[K]>, Send<T[K]>>) => void,
  ): Namespace<Receive<T[K]>, Send<T[K]>>;
  of(...args: Parameters<SocketServer['of']>): Namespace;
};

type AsyncapiMetadata = Omit<
  RealtimeAsyncapi,
  'address' | 'bindings' | 'channels' | 'messages' | 'parameters' | 'protocol' | 'undocumented'
>;

type OpenapiMetadata =
  | false
  | (OpenapiOperation & {
      pollingPost?: false | OpenapiOperation;
      preflight?: false | OpenapiOperation;
    });

export interface SocketIODefinition<T extends SocketIONamespaces> {
  options?: SocketIOOptions;
  openapi?: OpenapiMetadata;
  asyncapi?: false | AsyncapiMetadata;
  namespaces?: T;
  setup?: (io: SocketIOServerFor<T>) => void | Promise<void>;
}

const defaultTransports = ['polling', 'websocket'] as const;
const ownedOptions = [
  'path',
  'addTrailingSlash',
  'serveClient',
  'wsEngine',
  'allowEIO3',
  'destroyUpgrade',
  'destroyUpgradeTimeout',
];
const reservedEvents = new Set([
  'connect',
  'connect_error',
  'disconnect',
  'disconnecting',
  'newListener',
  'removeListener',
]);

function snapshotEvents(events: EventSchemas = {}): EventSchemas {
  return Object.fromEntries(
    Object.entries(events).map(([name, value]) => [
      name,
      typeof value === 'object' && '~standard' in value ? value : structuredClone(value),
    ]),
  );
}

function eventMessage(
  name: string,
  action: 'receive' | 'send',
  value: EventSchema,
): RealtimeAsyncapiMessage {
  return typeof value === 'object' && '~standard' in value
    ? { name, action, schema: value as StandardTypedV1 }
    : { name, action, payload: value as JSONSchema };
}

function wireSchema(message: RealtimeAsyncapiMessage, direction: 'input' | 'output') {
  const schema = message.schema;
  if (!schema || !('~standard' in schema)) return message.payload;
  return Schema.canConvert(schema, direction)
    ? Schema.toJSONSchema(schema, direction, 'draft-07')
    : undefined;
}

function eventMessages(
  event: string,
  receive: EventSchema | undefined,
  send: EventSchema | undefined,
) {
  const incoming = receive === undefined ? undefined : eventMessage(event, 'receive', receive);
  const outgoing = send === undefined ? undefined : eventMessage(event, 'send', send);

  if (incoming && outgoing) {
    const input = wireSchema(incoming, 'input');
    const output = wireSchema(outgoing, 'output');
    if (input !== undefined && isDeepStrictEqual(input, output)) {
      return {
        data: { name: event, action: ['receive', 'send'], payload: input },
      } satisfies RealtimeAsyncapiChannel['messages'];
    }
  }
  if (incoming && outgoing) return { incoming, outgoing };
  return { data: (incoming ?? outgoing)! };
}

function describeEvents(
  pattern: string,
  transports: readonly SocketIOTransport[],
  contracts: SocketIONamespaces,
  metadata: AsyncapiMetadata | undefined,
): RealtimeAsyncapi {
  const { channelId, serverIds, ...fields } = metadata ?? {};
  const channels: RealtimeAsyncapiChannel[] = [];
  for (const [namespace, { receive, send }] of Object.entries(contracts)) {
    const events = new Set([...Object.keys(receive ?? {}), ...Object.keys(send ?? {})]);
    for (const event of events) {
      channels.push({
        ...fields,
        ...(channelId && {
          channelId:
            channelId +
            '-' +
            Buffer.from(namespace).toString('hex') +
            '-' +
            Buffer.from(event).toString('hex'),
        }),
        address: event,
        'x-socket-io': { path: pattern, namespace, event, transports: [...transports] },
        messages: eventMessages(
          event,
          Object.hasOwn(receive ?? {}, event) ? receive?.[event] : undefined,
          Object.hasOwn(send ?? {}, event) ? send?.[event] : undefined,
        ),
      });
    }
  }

  return {
    ...fields,
    ...(serverIds && { serverIds }),
    protocol: 'socketio',
    ...(channels.length
      ? { channels }
      : {
          ...(channelId !== undefined && { channelId }),
          'x-socket-io': { path: pattern, transports: [...transports] },
          ...(metadata === undefined && { undocumented: true }),
        }),
  };
}

function describeTransport(
  polling: boolean,
  upgrade: boolean,
  cors: boolean,
  allowUpgrades: boolean,
  metadata: OpenapiMetadata | undefined,
): RealtimeDescriptor['openapi'] {
  if (metadata === false) return false;
  const { pollingPost, preflight, ...get } = metadata ?? {};
  const protocol = {
    name: 'EIO',
    in: 'query',
    required: true,
    schema: { type: 'integer', const: 4 },
  } as const;
  const sid = { name: 'sid', in: 'query', schema: { type: 'string' } } as const;
  const transport = (values: string[]) =>
    ({
      name: 'transport',
      in: 'query',
      required: true,
      schema: { type: 'string', enum: values },
    }) as const;
  const invalid = { description: 'Invalid Engine.IO request' };
  const output: NonNullable<Exclude<RealtimeDescriptor['openapi'], false>> = {
    GET: {
      summary: 'Open or poll an Engine.IO connection',
      parameters: [
        protocol,
        transport(defaultTransports.filter((value) => (value === 'polling' ? polling : upgrade))),
        sid,
      ],
      'x-engine-io': { upgrades: polling && upgrade && allowUpgrades ? ['websocket'] : [] },
      ...get,
      responses: {
        ...(polling && { 200: { description: 'Engine.IO polling data' } }),
        400: invalid,
        ...get.responses,
      },
    },
  };
  if (polling) {
    output.POST =
      pollingPost === false
        ? false
        : {
            summary: 'Send Engine.IO polling data',
            parameters: [protocol, transport(['polling']), { ...sid, required: true }],
            ...pollingPost,
            responses: {
              200: { description: 'Polling data accepted' },
              400: invalid,
              ...pollingPost?.responses,
            },
          };
    if (cors) {
      output.OPTIONS =
        preflight === false
          ? false
          : {
              summary: 'Check CORS for Engine.IO polling',
              ...preflight,
              responses: {
                200: { description: 'CORS preflight accepted' },
                204: { description: 'CORS preflight accepted without content' },
                ...preflight?.responses,
              },
            };
    }
  }
  return output;
}

function requestQuery(request: IncomingMessage) {
  const params = new URL(request.url ?? '/', 'http://localhost').searchParams;
  const values = params.getAll('transport');
  return { transport: values.length === 1 ? values[0] : undefined, params };
}

export function socketIO(
  setup: (io: SocketServer) => void | Promise<void>,
): RealtimeAdapter<SocketServer>;
export function socketIO<const T extends SocketIONamespaces = Record<never, never>>(
  options: SocketIODefinition<T>,
): RealtimeAdapter<SocketIOServerFor<T>>;
export function socketIO<T extends SocketIONamespaces>(
  input: SocketIODefinition<T> | ((io: SocketServer) => void | Promise<void>),
): RealtimeAdapter<SocketIOServerFor<T>> {
  const definition: SocketIODefinition<T> = typeof input === 'function' ? {} : input;
  const { setup } = definition;
  const openapi = structuredClone(definition.openapi);
  const asyncapi = structuredClone(definition.asyncapi);
  if (setup !== undefined && typeof setup !== 'function')
    throw new TypeError('Expected a Socket.IO setup callback.');
  const {
    transports: requested = defaultTransports,
    adapter,
    parser,
    connectTimeout,
    connectionStateRecovery,
    cleanupEmptyChildNamespaces,
    ...engineOptions
  } = definition.options ?? {};
  for (const key of ownedOptions) {
    if (Object.hasOwn(engineOptions, key))
      throw new TypeError('Minahasa owns the Socket.IO option "' + key + '".');
  }
  if (
    !Array.isArray(requested) ||
    !requested.length ||
    new Set(requested).size !== requested.length ||
    !requested.every((value) => defaultTransports.includes(value))
  ) {
    throw new TypeError(
      'Socket.IO transports must be a non-empty list of distinct polling or websocket entries.',
    );
  }
  const transports = [...requested];
  const polling = transports.includes('polling');
  const upgrade = transports.includes('websocket');
  const allowUpgrades = engineOptions.allowUpgrades !== false;
  const preflight = polling && Boolean(engineOptions.cors);
  const namespaces = Object.fromEntries(
    Object.entries(definition.namespaces ?? {}).map(([name, contract]) => {
      if (!name.startsWith('/') || /[?#\s]/.test(name))
        throw new TypeError('Invalid Socket.IO namespace "' + name + '".');
      const receive = snapshotEvents(contract.receive);
      const send = snapshotEvents(contract.send);
      for (const event of [...Object.keys(receive), ...Object.keys(send)]) {
        if (!event.trim() || reservedEvents.has(event))
          throw new TypeError('Invalid Socket.IO event "' + event + '" in "' + name + '".');
      }
      return [name, { receive, send }];
    }),
  );

  return {
    apiVersion: 1,
    name: 'socket.io',
    describe({ pattern, asyncapiEnabled }) {
      const docs = describeTransport(polling, upgrade, preflight, allowUpgrades, openapi);
      return {
        upgrade,
        httpMethods: polling ? (preflight ? ['GET', 'POST', 'OPTIONS'] : ['GET', 'POST']) : [],
        pathPolicy: 'static',
        ...(docs !== undefined && { openapi: docs }),
        ...(openapi === undefined && { openapiUndocumented: true }),
        ...(asyncapiEnabled !== false && {
          asyncapi:
            asyncapi === false ? false : describeEvents(pattern, transports, namespaces, asyncapi),
        }),
      };
    },
    async create({ signal, reportError, onCleanup }) {
      const handshakes = new WeakMap<
        IncomingMessage,
        ReturnType<RealtimeUpgradeContext['claim']>
      >();
      const sockets = new Set<NetSocket>();
      let installedHeaders = false;
      let draining = false;
      let closing: Promise<{ forced: boolean }> | undefined;

      class EngineWebSocketServer extends WebSocketServer {
        override handleUpgrade(
          ...[request, socket, head, callback]: Parameters<WebSocketServer['handleUpgrade']>
        ) {
          if (!installedHeaders) {
            installedHeaders = true;
            // Engine.IO adds its own headers before this listener runs.
            this.on('headers', (lines, req) => {
              const names = new Set(lines.map((line) => line.split(':', 1)[0]!.toLowerCase()));
              for (const [name, value] of Object.entries(handshakes.get(req)?.headers ?? {})) {
                if (value === undefined || (name !== 'set-cookie' && names.has(name))) continue;
                for (const item of Array.isArray(value) ? value : [value])
                  lines.push(name + ': ' + item);
              }
            });
          }
          if (socket.destroyed) return;
          const fail = (cause: unknown) => {
            handshakes.get(request)?.complete(null);
            socket.destroy();
            reportError(new Error('Socket.IO WebSocket handoff failed.', { cause }));
          };
          try {
            super.handleUpgrade(request, socket, head, (websocket, req) => {
              handshakes.get(req)?.complete(101);
              handshakes.delete(req);
              try {
                callback(websocket, req);
              } catch (cause) {
                fail(cause);
              }
            });
          } catch (cause) {
            fail(cause);
          }
        }
      }

      const allowRequest = engineOptions.allowRequest;
      class MountedEngine extends Engine {
        hasSession(id: string): boolean {
          return Object.hasOwn(this.clients, id);
        }
      }

      const engine = new MountedEngine({
        ...engineOptions,
        transports,
        wsEngine: EngineWebSocketServer,
        allowRequest(request, done) {
          let settled = false;
          const allow: typeof done = (reason, success) => {
            if (settled) return;
            settled = true;
            done(
              reason,
              success && !draining && !signal.aborted && !closing && !request.socket.destroyed,
            );
          };
          try {
            if (allowRequest) allowRequest(request, allow);
            else allow(undefined, true);
          } catch (cause) {
            allow(undefined, false);
            reportError(new Error('Socket.IO allowRequest failed.', { cause }));
          }
        },
      });
      engine.use(
        (request: IncomingMessage, _response: ServerResponse, next: (error?: Error) => void) => {
          next(
            signal.aborted || closing || request.socket.destroyed
              ? new Error('Socket.IO mount unavailable.')
              : undefined,
          );
        },
      );
      engine.on('connection_error', ({ req }) => {
        // The Node Engine.IO server emits HTTP 400 for failed upgrade checks.
        const handshake = handshakes.get(req);
        if (handshake && !handshake.socket.destroyed) handshake.complete(400);
        handshakes.delete(req);
      });
      const io = new SocketServer({
        serveClient: false,
        ...(adapter !== undefined && { adapter }),
        ...(parser !== undefined && { parser }),
        ...(connectTimeout !== undefined && { connectTimeout }),
        ...(connectionStateRecovery !== undefined && { connectionStateRecovery }),
        ...(cleanupEmptyChildNamespaces !== undefined && { cleanupEmptyChildNamespaces }),
      });
      io.bind(engine);

      function close() {
        if (closing) return closing;
        let forced = false;
        closing = io
          .close()
          .finally(() => {
            for (const socket of sockets) {
              if (socket.destroyed) continue;
              forced = true;
              socket.destroy();
            }
          })
          .then(() => ({ forced }));
        return closing;
      }
      onCleanup(async () => {
        await close();
      });
      for (const namespace of Object.keys(namespaces)) io.of(namespace);
      const server = io as unknown as SocketIOServerFor<T>;
      if (typeof input === 'function') await input(io);
      else await setup?.(server);

      return {
        server,
        drain() {
          draining = true;
        },
        acceptsDuringDrain({ request }) {
          if (request.method === 'OPTIONS') return false;
          const { transport, params } = requestQuery(request);
          if (transport !== 'polling') return false;
          const ids = params.getAll('sid');
          return ids.length === 1 && engine.hasSession(ids[0]!);
        },
        handleHttp({ request, response }) {
          if (request.method !== 'OPTIONS' && requestQuery(request).transport !== 'polling') {
            response.status(400).json({ code: 0, message: 'Transport unknown' });
            return;
          }
          engine.handleRequest(request, response);
        },
        handleUpgrade({ request, response, claim }) {
          const { transport, params } = requestQuery(request);
          if (transport !== 'websocket') {
            response.status(400).json({ code: 0, message: 'Transport unknown' });
            return;
          }
          // Engine.IO checks the version after the WebSocket handshake has completed.
          const versions = params.getAll('EIO');
          if (versions.length !== 1 || versions[0] !== '4') {
            response.status(400).json({ code: 5, message: 'Unsupported protocol version' });
            return;
          }
          // Engine.IO only filters advertised upgrades. A direct WebSocket has no sid.
          if (!allowUpgrades && params.has('sid')) {
            response.status(400).json({ code: 3, message: 'Transport upgrades disabled' });
            return;
          }
          const handshake = claim();
          handshakes.set(request, handshake);
          sockets.add(handshake.socket);
          handshake.socket.once('close', () => {
            sockets.delete(handshake.socket);
            handshakes.delete(request);
          });
          engine.handleUpgrade(request, handshake.socket, handshake.head);
        },
        close,
      };
    },
  };
}
