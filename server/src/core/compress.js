/**
 * Gzip JSON/text responses when the client accepts it.
 * Uses Node zlib so API payloads (especially GET /users) stay small on the wire.
 */
import zlib from 'node:zlib';

const SKIP_HEADER = 'x-no-compression';

const acceptsGzip = (req) => {
  const ae = String(req.headers['accept-encoding'] || '');
  return /\bgzip\b/.test(ae);
};

const shouldCompress = (req, res, chunk) => {
  if (req.headers[SKIP_HEADER]) return false;
  if (res.getHeader('Content-Encoding')) return false;
  if (!acceptsGzip(req)) return false;
  const type = String(res.getHeader('Content-Type') || '');
  if (type && !/json|text|javascript|xml|svg/i.test(type)) return false;
  const len = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk || ''), 'utf8');
  return len >= 1024;
};

export const compressResponses = (req, res, next) => {
  const originalEnd = res.end.bind(res);
  const originalWrite = res.write.bind(res);
  const chunks = [];
  let ended = false;

  const toBuf = (chunk, encoding) => {
    if (Buffer.isBuffer(chunk)) return chunk;
    const enc = typeof encoding === 'string' ? encoding : 'utf8';
    return Buffer.from(String(chunk), enc);
  };

  res.write = (chunk, encoding, cb) => {
    if (chunk) chunks.push(toBuf(chunk, encoding));
    if (typeof encoding === 'function') encoding();
    else if (typeof cb === 'function') cb();
    return true;
  };

  res.end = (chunk, encoding, cb) => {
    if (ended) return res;
    ended = true;
    if (chunk) chunks.push(toBuf(chunk, encoding));
    const body = chunks.length ? Buffer.concat(chunks) : Buffer.alloc(0);
    const done = typeof encoding === 'function' ? encoding : cb;

    if (!shouldCompress(req, res, body)) {
      return originalEnd(body, done);
    }

    zlib.gzip(body, (err, compressed) => {
      if (err) return originalEnd(body, done);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.removeHeader('Content-Length');
      originalWrite(compressed);
      originalEnd(done);
    });
    return res;
  };

  next();
};
