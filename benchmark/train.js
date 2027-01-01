'use strict';

// Sends the same number of requests to every scenario on the build in dist, in clear and over TLS,
// client and server in this process. An instrumented build writes its profile at the exit, see
// "make pgo".

const net = require('net');
const path = require('path');
const tls = require('tls');
const uWS = require('../dist/index.js');
const { scenarios, REQUEST_HEADERS } = require('./scenarios');

// the certificate in misc is self-signed
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const CONNECTIONS = 50;
const REQUESTS = 50000;
const MISC = path.join(__dirname, '../misc');

const connectHttp = (port, ssl, { method = 'GET', body = '' }, answered) => {
  const headers = { ...REQUEST_HEADERS, ...(body && { 'Content-Length': body.length }) };
  const lines = Object.entries(headers).map(([name, value]) => `${name}: ${value}\r\n`);
  const request = `${method} / HTTP/1.1\r\n${lines.join('')}\r\n${body}`;
  const socket = (ssl ? tls : net).connect(port, '127.0.0.1');
  socket.write(request);
  socket.on('data', () => answered() && socket.write(request));
  return () => socket.destroy();
};

const connectWs = (port, ssl, { size }, answered) => {
  const message = Buffer.alloc(size, 'a');
  const ws = new WebSocket(`${ssl ? 'wss' : 'ws'}://127.0.0.1:${port}`);
  ws.onopen = () => ws.send(message);
  ws.onmessage = () => answered() && ws.send(message);
  return () => ws.close();
};

const train = (scenario, ssl) =>
  new Promise((resolve, reject) => {
    const app = ssl
      ? uWS.SSLApp({ key_file_name: path.join(MISC, 'key.pem'), cert_file_name: path.join(MISC, 'cert.pem'), passphrase: '1234' })
      : uWS.App();
    scenario.route(app, { opened: 0, requests: 0 });
    app.listen('127.0.0.1', 0, (token) => {
      if (!token) return reject(new Error('listen failed'));
      const connect = scenario.tool === 'load_test' ? connectWs : connectHttp;
      const port = uWS.us_socket_local_port(token);
      let left = REQUESTS;
      const answered = () => {
        if (--left === 0) {
          for (const close of closes) close();
          app.close();
          resolve();
        }
        return left > 0;
      };
      const closes = Array.from({ length: CONNECTIONS }, () => connect(port, ssl, scenario, answered));
    });
  });

(async () => {
  for (const scenario of scenarios) {
    for (const ssl of [false, true]) {
      await train(scenario, ssl);
      console.log(`${scenario.name}${ssl ? ' over TLS' : ''}: ${REQUESTS} requests`);
    }
  }
  process.exit(0);
})();
