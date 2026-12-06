/**
 * Network safety: Chrome sends ALL traffic (documents, subresources, iframes, workers,
 * WebSockets) through an in-process proxy that resolves every host itself and refuses
 * private/local addresses and ports other than 80/443. One choke point, so DNS rebinding,
 * names that resolve to 10.x/169.254.x, LAN names and literal IPs are all refused alike. The one
 * exception is the product's own app (config.js channel.product.app, lib/appCapture.js): a proxy
 * started with `allow` lets exactly that host and port through, local or not; nothing else.
 */
const net = require("net");
const http = require("http");
const { resolvePublic, pinnedLookup } = require("./util/pageFetch");

const ALLOWED_PORTS = new Set([80, 443]);

/** A URL is capturable: http(s) on 80/443 to a public host. Throws otherwise. */
async function assertCapturable(rawUrl) {
  const u = new URL(rawUrl);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error(`refusing ${u.protocol} URL`);
  const port = Number(u.port || (u.protocol === "https:" ? 443 : 80));
  if (!ALLOWED_PORTS.has(port)) throw new Error(`refusing port ${port}`);
  await resolvePublic(u.hostname);
  return u;
}

/**
 * The host and port of a CONNECT request ("example.com:80"). The port is read under a scheme with no
 * default port: as http, ":80" reads as no port at all and the tunnel would go to 443. The host is
 * read as http reads it (lowercase, IPv4 and IDN normalised).
 */
function connectTarget(target) {
  const port = new URL(`tcp://${target}`).port;
  return { hostname: new URL(`http://${target}`).hostname, port: Number(port || 443) };
}

/** The host and port of an origin ("http://localhost:8787"), as the proxy compares them; null for none. */
function originOf(raw) {
  if (!raw) return null;
  const u = new URL(raw);
  return { hostname: u.hostname, port: Number(u.port || (u.protocol === "https:" ? 443 : 80)) };
}

/**
 * Starts the proxy Chrome must use. Every connection is resolved and checked here; `allow` (an origin, the product's
 * own app) is the one host and port let through as they are.
 */
function startProxy({ allow = null } = {}) {
  const own = originOf(allow);
  // (the address to connect to: the app's own host as named, else a public address on 80/443, else refused)
  const open = (hostname, port) => (own && hostname === own.hostname && port === own.port ? Promise.resolve(hostname) : ALLOWED_PORTS.has(port) ? resolvePublic(hostname) : Promise.reject(new Error(`refusing port ${port}`)));
  // (how to dial a checked host: the app as named; a public one through every address its checked lookup gives, each tried
  // in turn, so a host whose first address does not answer from here (one of GitHub's image hosts) still loads)
  const via = (hostname, port, addr) => (own && hostname === own.hostname && port === own.port ? { host: addr } : { host: hostname, lookup: pinnedLookup, autoSelectFamily: true });
  const sockets = new Set();
  const track = (s) => { sockets.add(s); s.on("close", () => sockets.delete(s)); s.setTimeout(60000, () => s.destroy()); };
  const server = http.createServer((req, res) => {
    // Plain http: the request line carries the absolute URL.
    let u;
    try { u = new URL(req.url); } catch { res.writeHead(400).end(); return; }
    const port = Number(u.port || 80);
    if (u.protocol !== "http:") { res.writeHead(403).end(); return; }
    open(u.hostname, port).then((addr) => {
      const headers = { ...req.headers, host: u.host };
      delete headers["proxy-connection"];
      delete headers["proxy-authorization"];
      const up = http.request({ ...via(u.hostname, port, addr), port, path: `${u.pathname}${u.search}`, method: req.method, headers }, (r) => {
        res.writeHead(r.statusCode || 502, r.headers);
        r.pipe(res);
      });
      up.setTimeout(30000, () => up.destroy());
      up.on("error", () => res.destroy());
      req.pipe(up);
    }, () => res.writeHead(403).end());
  });
  server.on("connection", track);
  server.on("connect", (req, sock, head) => {
    // https and WebSockets: CONNECT host:port, then a raw tunnel to the checked address.
    // The error handler goes first: Node removes its own before 'connect', so a reset on a refused
    // socket would otherwise be an uncaught exception that takes the whole process down.
    sock.on("error", () => {});
    let target;
    try { target = connectTarget(req.url); } catch { sock.destroy(); return; }
    const { hostname, port } = target;
    open(hostname, port).then((addr) => {
      const up = net.connect({ ...via(hostname, port, addr), port }, () => {
        sock.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head && head.length) up.write(head);
        up.pipe(sock);
        sock.pipe(up);
      });
      track(up);
      up.on("error", () => sock.destroy());
      sock.on("close", () => up.destroy());
    }, () => sock.end("HTTP/1.1 403 Forbidden\r\n\r\n"));
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve({
      port: server.address().port,
      close: () => new Promise((done) => { for (const s of sockets) s.destroy(); server.close(() => done()); }),
    }));
  });
}

module.exports = { assertCapturable, connectTarget, originOf, startProxy };
