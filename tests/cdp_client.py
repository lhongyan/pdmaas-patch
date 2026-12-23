"""Minimal Chrome DevTools Protocol WebSocket client using Python stdlib only."""
import base64
import json
import os
import socket
import struct
import urllib.parse


class CdpClient:
    def __init__(self, ws_url, timeout=30):
        u = urllib.parse.urlparse(ws_url)
        self.sock = socket.create_connection((u.hostname, u.port), timeout=timeout)
        self.sock.settimeout(timeout)
        key = base64.b64encode(os.urandom(16)).decode()
        req = (
            f'GET {u.path} HTTP/1.1\r\n'
            f'Host: {u.hostname}:{u.port}\r\n'
            'Upgrade: websocket\r\n'
            'Connection: Upgrade\r\n'
            f'Sec-WebSocket-Key: {key}\r\n'
            'Sec-WebSocket-Version: 13\r\n'
            'Origin: http://127.0.0.1\r\n\r\n'
        )
        self.sock.sendall(req.encode())
        header = b''
        while b'\r\n\r\n' not in header:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise ConnectionError('WebSocket handshake closed')
            header += chunk
        head, self.buf = header.split(b'\r\n\r\n', 1)
        if b' 101 ' not in head.split(b'\r\n', 1)[0]:
            raise ConnectionError('WebSocket handshake failed: ' + head.decode(errors='replace')[:200])
        self._id = 0

    def _read_exact(self, n):
        while len(self.buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise ConnectionError('WebSocket closed')
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def _send_frame(self, opcode, payload):
        mask = os.urandom(4)
        n = len(payload)
        head = bytes([0x80 | opcode])
        if n < 126:
            head += bytes([0x80 | n])
        elif n < 65536:
            head += bytes([0x80 | 126]) + struct.pack('!H', n)
        else:
            head += bytes([0x80 | 127]) + struct.pack('!Q', n)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(head + mask + masked)

    def _recv_message(self):
        chunks = []
        while True:
            b1, b2 = self._read_exact(2)
            fin = b1 & 0x80
            opcode = b1 & 0x0F
            n = b2 & 0x7F
            if n == 126:
                n = struct.unpack('!H', self._read_exact(2))[0]
            elif n == 127:
                n = struct.unpack('!Q', self._read_exact(8))[0]
            mask = self._read_exact(4) if (b2 & 0x80) else None
            payload = self._read_exact(n)
            if mask:
                payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
            if opcode == 9:
                self._send_frame(10, payload)
                continue
            if opcode == 8:
                raise ConnectionError('WebSocket close frame')
            if opcode in (0, 1, 2):
                chunks.append(payload)
                if fin:
                    return b''.join(chunks).decode('utf-8')

    def call(self, method, params=None):
        self._id += 1
        mid = self._id
        self._send_frame(1, json.dumps({'id': mid, 'method': method, 'params': params or {}}).encode())
        while True:
            msg = json.loads(self._recv_message())
            if msg.get('id') == mid:
                if 'error' in msg:
                    raise RuntimeError(str(msg['error']))
                return msg.get('result', {})

    def eval_async(self, expression, timeout=30):
        old_timeout = self.sock.gettimeout()
        self.sock.settimeout(timeout)
        try:
            res = self.call('Runtime.evaluate', {
                'expression': expression,
                'awaitPromise': True,
                'returnByValue': True,
            })
        finally:
            self.sock.settimeout(old_timeout)
        if 'exceptionDetails' in res:
            raise AssertionError('CDP evaluation exception: ' + str(res['exceptionDetails'])[:1200])
        return res.get('result', {}).get('value')

    def close(self):
        try:
            self.sock.close()
        except Exception:
            pass
