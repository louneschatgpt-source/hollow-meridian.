// Minimal RFC 6455 WebSocket server (text frames only), no dependencies.
const crypto = require('crypto');
const { EventEmitter } = require('events');
const MAX = 4096;

function frame(opcode, payload) {
  const n = payload.length;
  const head = n < 126 ? Buffer.from([0x80 | opcode, n])
    : n < 65536 ? Buffer.from([0x80 | opcode, 126, n >> 8, n & 255])
    : (() => { const b = Buffer.alloc(10); b[0] = 0x80 | opcode; b[1] = 127; b.writeBigUInt64BE(BigInt(n), 2); return b; })();
  return Buffer.concat([head, payload]);
}

function accept(req, socket) {
  const key = req.headers['sec-websocket-key'];
  if (!key) return socket.destroy();
  const hash = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${hash}\r\n\r\n`);
  socket.setNoDelay(true);
  const c = new EventEmitter();
  let buf = Buffer.alloc(0), closed = false, alive = true;
  const close = () => {
    if (closed) return;
    closed = true; clearInterval(beat); socket.destroy(); c.emit('close');
  };
  const beat = setInterval(() => {
    if (!alive) return close();
    alive = false; socket.write(frame(9, Buffer.alloc(0)));
  }, 8000);
  c.send = (obj) => { if (!closed) socket.write(frame(1, Buffer.from(JSON.stringify(obj)))); };
  c.close = close;
  socket.on('data', (d) => {
    alive = true;
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 2) {
      const op = buf[0] & 15, fin = buf[0] & 128, masked = buf[1] & 128;
      let len = buf[1] & 127, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      if (!masked || !fin || len === 127 || len > MAX) return close();
      if (buf.length < off + 4 + len) return;
      const mask = buf.subarray(off, off + 4);
      const data = Buffer.from(buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      buf = buf.subarray(off + 4 + len);
      if (op === 8) return close();
      if (op === 9) socket.write(frame(10, data));
      if (op === 1) {
        try { const m = JSON.parse(data.toString()); if (m && typeof m === 'object') c.emit('message', m); }
        catch { return close(); }
      }
    }
  });
  socket.on('close', close);
  socket.on('error', close);
  return c;
}
module.exports = { accept };
