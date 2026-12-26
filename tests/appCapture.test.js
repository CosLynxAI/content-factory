// The product's own app (lib/appCapture.js): its steps are checked before any browser opens, the capture proxy lets
// exactly the app's host and port through (a local one too) and nothing else, a press whose words name a change is
// refused, and in Chrome a signed-in app is acted on and recorded: the steps' boxes and seconds come back, the clip is
// a constant 30 fps mp4 at twice the app's pixels, the sign-in stays for the next capture. The owner's own recordings
// folder becomes the product's material, and the doctor checks both settings.
const { withConfig } = require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const { tmp, hasChrome } = require("./_fixtures");
const app = require("../lib/appCapture");
const { startProxy } = require("../lib/captureProxy");
const { probe } = require("../lib/util/media");
const config = require("../config");
const noChrome = !hasChrome && "needs Google Chrome (captures run in it)";

/** A local server on a free port answering `handler`; resolves { port, close }. */
function serve(handler) {
  const server = http.createServer(handler);
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ port: server.address().port, close: () => new Promise((r) => server.close(r)) })));
}

/** One GET through the proxy as Chrome sends it (the absolute URL on the request line): its status. */
function viaProxy(proxyPort, url) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: proxyPort, path: url, method: "GET", headers: { host: new URL(url).host } }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on("error", reject);
    req.end();
  });
}

/** A CONNECT through the proxy: its status line. */
function connect(proxyPort, target) {
  return new Promise((resolve) => {
    const s = net.connect(proxyPort, "127.0.0.1", () => s.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`));
    s.once("data", (d) => { resolve(String(d).split("\r\n")[0]); s.destroy(); });
    s.on("error", () => resolve("error"));
  });
}

test("the steps are checked before any browser opens: each kind's form, a wait's and a scroll's range, a page of the app only, at most 30", () => {
  const at = "http://localhost:8787";
  assert.deepEqual(app.stepsOf(["click:Sign in", "hover:Revenue", "type:password=let=me in", "key:Control+K", "scroll:-400", "wait:800", "go:/p/demo"], at), [
    { kind: "click", arg: "Sign in" }, { kind: "hover", arg: "Revenue" }, { kind: "type", field: "password", text: "let=me in" },
    { kind: "key", arg: "Control+K" }, { kind: "scroll", n: -400 }, { kind: "wait", n: 800 }, { kind: "go", url: "http://localhost:8787/p/demo" },
  ]);
  assert.throws(() => app.stepsOf(["tap:Go"], at), /--do takes/);
  assert.throws(() => app.stepsOf(["type:no equals sign"], at), /<field>=<text>/);
  assert.throws(() => app.stepsOf(["wait:60000"], at), /wait takes/);
  assert.throws(() => app.stepsOf(["key:Hyper+K"], at), /not a modifier/);
  assert.throws(() => app.stepsOf(["go:https://example.com/"], at), /a page of the app itself/);
  assert.throws(() => app.stepsOf(Array.from({ length: 31 }, () => "wait:1"), at), /at most 30/);
  assert.throws(() => app.stepsOf(Array.from({ length: 7 }, () => "wait:10000"), at), /waits add up to over 60 s/);
});

test("a capture of a local demo studio adds its current key; any other app opens as it is", async () => {
  assert.equal(await app.signedIn("http://127.0.0.1:4850/#/x", async () => "k3y"), "http://127.0.0.1:4850/#token=k3y");
  assert.equal(await app.signedIn("https://app.example.com/a", async () => null), "https://app.example.com/a");
  const { demoKey, captureKey } = require("../lib/studio/server");
  assert.notEqual(demoKey(4850, "kept-key-a"), demoKey(4851, "kept-key-a"), "a key per port");
  assert.notEqual(demoKey(4850, "kept-key-a"), "kept-key-a", "never the kept key");
  assert.equal(await captureKey("https://app.example.com/"), null);
});

test("a recording's mp4 lasts its real time: the concat's repeated last frame adds nothing, so a step's second stays the clock's", () => {
  const dir = tmp("enc");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=gray:s=64x64:r=10", "-frames:v", "20", path.join(dir, "f%03d.jpg")]);
  const frames = fs.readdirSync(dir).sort().map((f, i) => ({ file: path.join(dir, f), at: 1000 + i * 0.1 }));
  const got = app.encode(frames, 1003, path.join(dir, "out.mp4"), dir);
  assert.equal(got.seconds, 3);
  const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(dir, "out.mp4")], { encoding: "utf8" });
  assert.ok(Math.abs(Number(out) - 3) < 0.05, out);
});

test("a key combo is sent as Chrome reads one: its modifiers, key, code and key code", () => {
  assert.deepEqual(app.keyOf("Control+K"), { modifiers: 2, vk: 75, key: "k", code: "KeyK", text: "k" });
  assert.deepEqual(app.keyOf("Meta+Shift+p"), { modifiers: 12, vk: 80, key: "P", code: "KeyP", text: "P" });
  assert.equal(app.keyOf("Escape").key, "Escape");
  assert.equal(app.keyOf("Space").text, " ");
  assert.throws(() => app.keyOf("F13"), /not a key it knows/);
});

test("a press whose words name a change is refused; a sign-in, a view or a filter is not", () => {
  for (const words of ["Create reel", "Delete project", "Sign out", "Log out", "Publish", "Send invite", "Pay now", "Save changes", "Cancel subscription"]) assert.match(words, app.CHANGE, words);
  for (const words of ["Sign in", "Log in", "Revenue", "Acquisition", "Last 30 days", "Posts", "Compare"]) assert.doesNotMatch(words, app.CHANGE, words);
  // (a key that deletes, saves or sends is the same change with no words: refused before Chrome starts)
  // (a plain Enter or Space sends a typed message or presses the focused button)
  for (const key of ["Delete", "Backspace", "Control+S", "Cmd+s", "Meta+Enter", "Ctrl+Shift+S", "Enter", "Space"]) assert.throws(() => app.stepsOf([`key:${key}`], "http://localhost:8787"), /a capture only looks/, key);
  for (const key of ["Escape", "Control+K", "ArrowDown", "Shift+Tab"]) assert.equal(app.stepsOf([`key:${key}`], "http://localhost:8787").length, 1, key);
});

test("the capture proxy lets the app's own host and port through, local or not, and nothing else", async () => {
  const site = await serve((req, res) => res.end("ok"));
  const other = await serve((req, res) => res.end("other"));
  const allowed = await startProxy({ allow: `http://127.0.0.1:${site.port}` });
  const plain = await startProxy();
  try {
    assert.equal(await viaProxy(allowed.port, `http://127.0.0.1:${site.port}/`), 200, "the app itself");
    assert.equal(await viaProxy(allowed.port, `http://127.0.0.1:${other.port}/`), 403, "another local port");
    assert.equal(await viaProxy(allowed.port, "http://10.0.0.1/"), 403, "a private address");
    assert.equal(await viaProxy(plain.port, `http://127.0.0.1:${site.port}/`), 403, "no app: as before");
    assert.match(await connect(allowed.port, `127.0.0.1:${site.port}`), / 200 /, "a tunnel to the app");
    assert.match(await connect(allowed.port, `127.0.0.1:${other.port}`), / 403 /, "a tunnel elsewhere");
  } finally {
    await allowed.close(); await plain.close(); await site.close(); await other.close();
  }
});

test("no app set, or a page of another origin, is refused before Chrome starts", async () => {
  await withConfig({ "channel.product": { ...config.channel.product, app: "" } }, async () => {
    await assert.rejects(app.captureApp("http://localhost:3000/", path.join(tmp("app"), "x")), /not the app/);
  });
  await withConfig({ "channel.product": { ...config.channel.product, app: "http://localhost:3000" } }, async () => {
    await assert.rejects(app.captureApp("http://localhost:4000/", path.join(tmp("app"), "x")), /not the app/);
    assert.equal(app.onApp("http://localhost:3000/p/x?y=1"), true);
  });
});

test("a test account (channel.product.demo true): presses and keys that change it are made, never paying, ending the account or its sign-in; unset or false, nothing changes", async () => {
  const at = "http://localhost:3000";
  for (const demo of [undefined, false]) {
    await withConfig({ "channel.product": { ...config.channel.product, app: at, demo } }, () => {
      assert.equal(app.testAccount(), false);
      for (const k of ["key:Backspace", "key:Enter", "key:Space", "key:Control+S"]) assert.throws(() => app.stepsOf([k]), /a capture only looks/, `${k} ${demo}`);
    });
  }
  await withConfig({ "channel.product": { ...config.channel.product, app: at, demo: true } }, () => {
    assert.equal(app.testAccount(), true);
    assert.equal(app.appUrl(), at, "the captures run on the app itself");
    for (const key of ["Backspace", "Control+Enter", "Cmd+s"]) assert.equal(app.stepsOf([`key:${key}`]).length, 1, key);
  });
  for (const words of ["Send", "Save changes", "Create channel", "Publish", "Delete draft", "Invite teammate", "Continue"]) assert.doesNotMatch(words, app.ALWAYS, words);
  for (const words of ["Pay now", "Buy", "Purchase plan", "Checkout", "Check out", "Delete account", "Close my account", "Sign out", "Log out", "Change password", "Reset your password", "Update password", "Add payment method", "Upgrade to Pro", "Subscribe", "Place order", "Keep Vault Pro — $129 a year", "Cancel my subscription"]) assert.match(words, app.ALWAYS, words);
  await withConfig({ "channel.product": { ...config.channel.product, hide: ["Lumen Films"] } }, () => {
    assert.equal(app.scrub("Ada ada.l@example.com and <b>bob</b>@example.com at Lumen films"), "Ada •••@••• and <b>bob</b>@••• at •••");
  });
  const { configProblems } = require("../lib/doctor");
  const bad = (demo) => configProblems({ ...config, channel: { ...config.channel, product: { ...config.channel.product, demo } } }).filter((p) => p.path === "channel.product.demo");
  assert.equal(bad(true).length + bad(false).length, 0);
  assert.equal(bad("http://localhost:3100").length, 1, "an address goes in app now");
});

// The app: a sign-in that sets a session-only cookie, then a page whose button shows its result, and an account button
// a capture must never press.
const PAGE = `<!doctype html><meta charset=utf-8><style>body{font:24px sans-serif;background:#0b1020;color:#eee;margin:40px}button{font:24px sans-serif;padding:12px 20px}</style>`;
function appServer() {
  return serve((req, res) => {
    const signed = /session=ok/.test(req.headers.cookie || "");
    if (req.url.startsWith("/login") && req.method === "POST") { res.writeHead(303, { "set-cookie": "session=ok; Path=/", location: "/" }); return res.end(); }
    if (!signed) return res.end(`${PAGE}<form method=post action=/login><input type=password name=password placeholder=Password><button>Sign in</button></form>`);
    // (a full page that lists another site's login as logged out, as the studio's logins do; and a sparse goodbye page)
    if (req.url === "/logins") return res.end(`${PAGE}<h1>Logins</h1>${["Instagram: Logged in", "TikTok: Logged out", "X: Logged in", "Pinterest: Not checked"].map((s) => `<p>${s}. Each site is read in your own browser, read only; logged out, it still works as any visitor sees it, and logged in the reels get more to work with.</p>`).join("")}`);
    if (req.url === "/bye") return res.end(`${PAGE}<p>You are logged out.</p>`);
    res.end(`${PAGE}<h1>Revenue</h1><p id=v>$0</p><button onclick="document.getElementById('v').textContent='$6,346'">Show revenue</button><button>Delete account</button><button onclick="this.textContent='Sent'">Send report</button>
<p id=mail>Owner: jane.doe@example.com</p><p id=co>Acme Secret Labs</p><p id=plain>Monthly report</p><input id=to type=email>
<button onclick="document.getElementById('f').textContent=['mail','co','plain','to'].map((i)=>i+'='+getComputedStyle(document.getElementById(i)).filter).join(' ')">Check blur</button><p id=f></p>`);
  });
}

test("in Chrome: signed in by its steps, acted on, recorded at 30 fps at twice its pixels, the steps' boxes and seconds returned, the sign-in kept", { skip: noChrome, timeout: 180000 }, async () => {
  const site = await appServer();
  const at = `http://127.0.0.1:${site.port}`;
  try {
    await withConfig({ "channel.product": { ...config.channel.product, app: at } }, async () => {
      const dir = tmp("app");
      // (signed out, with no sign-in among its steps: its sign-in page is never "the app")
      await assert.rejects(app.captureApp(`${at}/`, path.join(dir, "out")), (e) => e.code === "SIGNED_OUT" && /password field/.test(e.message));
      await app.captureApp(`${at}/`, path.join(dir, "login"), { steps: app.stepsOf(["type:password=letmein", "click:Sign in", "wait:500"]) });
      // (another site's "Logged out" on a full page is the app signed in; a sparse page saying so is its sign-in page)
      assert.equal((await app.captureApp(`${at}/logins`, path.join(dir, "logins"))).kind, "app");
      await assert.rejects(app.captureApp(`${at}/bye`, path.join(dir, "bye")), (e) => e.code === "SIGNED_OUT" && /logged out/i.test(e.message));
      // (a session-only cookie: kept beside the profile, so the next capture opens signed in)
      const got = await app.captureApp(`${at}/`, path.join(dir, "use"), { record: true, steps: app.stepsOf(["wait:300", "click:Show revenue", "wait:600"]) });
      assert.equal(got.kind, "app-video");
      const click = got.steps.find((s) => s.do === "click:Show revenue");
      assert.ok(click.box.every(Number.isFinite) && click.box[2] > 0, "the button's box");
      assert.ok(click.at > 0 && click.at < got.seconds, `its second is in the clip (${click.at} of ${got.seconds})`);
      const p = probe(got.file);
      assert.equal(p.width, 2880, "twice the app's pixels");
      const rate = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=r_frame_rate", "-of", "csv=p=0", got.file], { encoding: "utf8" }).trim();
      assert.equal(rate, "30/1");
      const boxes = JSON.parse(fs.readFileSync(got.boxes, "utf8"));
      assert.ok(boxes.some((b) => b.text === "$6,346"), "the result landed: the last frame's parts say so");
      await assert.rejects(app.captureApp(`${at}/`, path.join(dir, "no"), { steps: app.stepsOf(["click:Delete account"]) }), /names a change/);
      await assert.rejects(app.captureApp(`${at}/`, path.join(dir, "no2"), { steps: app.stepsOf(["click:Send report"]) }), /names a change/);
      // (every email address, an email field and the channel's own words are blurred before any frame; the rest is not)
      await withConfig({ "channel.product": { ...config.channel.product, app: at, hide: ["acme secret"] } }, async () => {
        const seen = await app.captureApp(`${at}/`, path.join(dir, "blur"), { steps: app.stepsOf(["click:Check blur"]) });
        const said = JSON.parse(fs.readFileSync(seen.boxes, "utf8")).map((b) => b.text).find((t) => /^mail=/.test(t || ""));
        assert.match(said, /^mail=blur\([\d.]+px\) co=blur\([\d.]+px\) plain=none to=blur\([\d.]+px\)$/);
        // (and no file of the capture keeps them: the map, the page's components, the steps)
        const files = [seen.boxes, ...fs.readdirSync(path.join(dir, "blur.dom"), { recursive: true }).map((x) => path.join(dir, "blur.dom", x)).filter((x) => /\.(json|html|css)$/.test(x))];
        for (const file of files) assert.doesNotMatch(fs.readFileSync(file, "utf8"), /jane\.doe@example\.com|acme secret/i, file);
      });
    });
    // (a test account: a press that sends is made; one that ends the account still never is)
    await withConfig({ "channel.product": { ...config.channel.product, app: at, demo: true } }, async () => {
      const dir = tmp("app");
      const sent = await app.captureApp(`${at}/`, path.join(dir, "send"), { steps: app.stepsOf(["click:Send report"]) });
      assert.ok(JSON.parse(fs.readFileSync(sent.boxes, "utf8")).some((b) => b.text === "Sent"), "the send was pressed");
      await assert.rejects(app.captureApp(`${at}/`, path.join(dir, "no"), { steps: app.stepsOf(["click:Delete account"]) }), /even on a test account/);
    });
  } finally {
    await site.close();
  }
});

test("the doctor: the app is an http(s) address, a local one too; the recordings folder must be there", () => {
  const { configProblems } = require("../lib/doctor");
  const bad = (product) => configProblems({ ...config, channel: { ...config.channel, product: { ...config.channel.product, ...product } } }).filter((p) => p.level === "FAIL" && p.path.startsWith("channel.product"));
  assert.deepEqual(bad({ app: "http://localhost:3000" }), []);
  assert.deepEqual(bad({ app: "https://app.example.com/dash" }), []);
  assert.equal(bad({ app: "localhost:3000" }).length, 1);
  assert.equal(bad({ app: "http://user:pw@localhost:3000" }).length, 1);
  assert.match(bad({ captures: "no-such-folder-here" })[0].problem, /not there/);
});

test("the media gate's --app takes each --do in order; without --app a step or a recording is a public page's, and --dark is refused", () => {
  const { optionsOf } = require("../lib/grab");
  const o = optionsOf(["http://localhost:8787/p", "footage/flow", "--app", "--record", "--do", "click:Revenue", "--do", "wait:500", "--dark"]);
  assert.deepEqual([o.url, o.out, o.app, o.record, o.dark, o.steps], ["http://localhost:8787/p", "footage/flow", true, true, true, ["click:Revenue", "wait:500"]]);
  assert.deepEqual([optionsOf(["https://example.com", "out/x", "--do", "click:Go"]).steps, optionsOf(["https://example.com", "out/x", "--record"]).record], [["click:Go"], true]);
  assert.throws(() => optionsOf(["https://example.com", "out/x", "--record", "--dark"]), /--dark takes --app/);
});
