// The studio's page: the home screen (the run going on with its track, what needs you, the reels as a gallery of
// covers, the recent runs) and a reel's page (a rail of its parts, each filled in as its event log streams in). Every
// text from a run is set as text, never as HTML: a run quotes web pages. The app's key comes once in the address's
// #fragment and is kept in localStorage (so a tab opened on "/" is signed in).
"use strict";
(() => {
  const KEY = "studio-token";
  function takeToken() {
    const given = /[#&]token=([\w-]+)/.exec(location.hash);
    if (!given) return;
    try { localStorage.setItem(KEY, given[1]); } catch { /* the page then asks for the address again */ }
    // (the key leaves the address at once; a route given beside it, "#/run/<id>/film&token=...", is kept)
    history.replaceState(null, "", `${location.pathname}#${location.hash.replace(/^#/, "").replace(/&?token=[\w-]+/, "") || "/"}`);
  }
  takeToken();
  const token = () => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } };
  const $main = document.getElementById("main");
  const $status = document.getElementById("status");
  const $statusText = $status.querySelector(".status-text");
  const $doctor = document.getElementById("doctor");
  const $brand = document.getElementById("brand-name");
  const $new = document.getElementById("new");
  const $stop = document.getElementById("stop");
  const $mode = document.getElementById("mode");
  const $home = document.getElementById("nav-home");
  const $taste = document.getElementById("nav-taste");
  const $channel = document.getElementById("nav-channel");
  const $machine = document.getElementById("nav-machine");
  const $library = document.getElementById("nav-library");
  const $toasts = document.getElementById("toasts");
  const $dialog = document.getElementById("dialog");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---- the API -------------------------------------------------------------------------------------------
  async function api(path, opts = {}) {
    const res = await fetch(path, { ...opts, headers: { "x-studio-token": token(), ...(opts.headers || {}) } });
    if (res.status === 401) { noToken(); throw Object.assign(new Error("not signed in"), { status: 401 }); }
    return res;
  }
  async function getJson(path, opts) {
    const res = await api(path, opts);
    if (!res.ok) { const body = await res.json().catch(() => null); throw Object.assign(new Error(body?.error || `${res.status}`), { status: res.status }); }
    return res.json();
  }
  const post = (path, body) => api(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const q = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null)).toString();

  /**
   * Server-Sent Events read with fetch (so the token rides in a header): each line to onLine; onReset once each
   * (re)connection is answered, before the lines it replays (a studio not answering leaves the page as it was).
   */
  function stream(path, onLine, onReset) {
    const ctrl = new AbortController();
    let closed = false;
    (async () => {
      while (!closed) {
        try {
          const res = await api(path, { signal: ctrl.signal });
          if (!res.ok) { onLine(null, res.status); return; }
          onReset();
          const reader = res.body.getReader();
          const dec = new TextDecoder();
          let buf = "";
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let i;
            while ((i = buf.indexOf("\n\n")) >= 0) {
              const data = buf.slice(0, i).split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).join("\n");
              buf = buf.slice(i + 2);
              if (data) { try { onLine(JSON.parse(data)); } catch { /* a torn line */ } }
            }
          }
        } catch (e) {
          if (closed || e.status === 401) return;
        }
        await sleep(2000);
      }
    })();
    return () => { closed = true; ctrl.abort(); };
  }

  // ---- DOM helpers ---------------------------------------------------------------------------------------
  // (a part left out is null or false, as in h(): the browser's replaceChildren and append would print it as "null")
  for (const fn of ["replaceChildren", "append"]) {
    const real = Element.prototype[fn];
    Element.prototype[fn] = function (...kids) { return real.apply(this, kids.filter((k) => k != null && k !== false)); };
  }
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : String(v));
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false && kid !== "") el.append(kid instanceof Node ? kid : String(kid));
    return el;
  }
  /** Puts `kids` in `box`, each node already there left in place (a field keeps its focus, a film plays on). */
  function place(box, kids) {
    for (const n of [...box.childNodes]) if (!kids.includes(n)) n.remove();
    kids.forEach((k, i) => { if (box.childNodes[i] !== k) box.insertBefore(k, box.childNodes[i] || null); });
  }
  const badge = (text, kind = "plain") => h("span", { class: `badge b-${kind}` }, text);
  /** A small mono line over a title, its items set apart. */
  const eyebrow = (...items) => h("p", { class: "eyebrow" }, items.flat().filter(Boolean).map((x) => (x instanceof Node ? x : h("span", {}, x))));
  const empty = (text) => h("p", { class: "empty" }, text);
  const card = (title, ...kids) => h("section", { class: "card" }, title ? h("div", { class: "card-head" }, h("h2", {}, title)) : null, ...kids);
  const kv = (pairs) => h("dl", { class: "kv" }, pairs.filter(([, v]) => v != null && v !== "").map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
  const skeleton = () => h("div", { "aria-hidden": "true" }, h("div", { class: "skeleton" }), h("div", { class: "skeleton" }), h("div", { class: "skeleton" }));
  /** A link to a web page, only for http(s) addresses. */
  const link = (url, text) => (/^https?:\/\//i.test(String(url || "")) ? h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, text || url) : text || "");
  // (rounded once, to whole minutes past ten: never "1 h 60 min"; nothing left or less is "0 s", never a second invented)
  function mins(ms) {
    ms = Math.max(0, Number(ms) || 0);
    if (ms < 60000) return `${Math.round(ms / 1000)} s`;
    if (ms < 600000) return `${(ms / 60000).toFixed(1).replace(/\.0$/, "")} min`;
    const m = Math.round(ms / 60000);
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
  }
  const when = (t) => (t ? new Date(t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "");
  const day = (t) => (t ? new Date(t).toLocaleDateString([], { day: "numeric", month: "short" }) : "");
  const two = (i) => String(i + 1).padStart(2, "0");
  const reelTitle = (r) => r.title || "Untitled reel";
  const heldBy = (x) => ({ judge: "the judge", "send-judge": "the judge", "final-judge": "the final judge", owner: "you" })[x] || String(x).replace(/-/g, " ");
  /** A reel's status as the owner reads it: [label, kind]. */
  function reelStatus(r) {
    if (r.heldBy && r.status !== "posted") return [`Held by ${heldBy(r.heldBy)}`, "warn"];
    return ({ making: ["Being made", "run"], paused: ["Paused", "warn"], posted: ["Posted", "ok"], rendered: ["Ready to post", "run"], sharing: ["Posting", "run"], unconfirmed: ["Unconfirmed", "warn"], failed: ["Failed", "bad"], publish_failed: ["Post failed", "bad"], rejected: ["Not posted", "plain"], skipped: ["Skipped", "plain"] })[r.status] || [r.status || "Unknown", "plain"];
  }
  // ---- a frame is reviewed whole (STU-2) ----------------------------------------------------------------
  // Each box takes the shape of the picture or film it holds once it loads, so a 16:9 make on a 9:16 channel is never cropped to
  // its middle third: the boxes' aspect (app.css --film-aspect) is the channel's only until their own media says otherwise.
  const fitBox = (el) => {
    const w = el.naturalWidth || el.videoWidth, tall = el.naturalHeight || el.videoHeight;
    if (!w || !tall) return;
    for (const box of new Set([el, el.closest(".tile-film, .frame, .thumb")])) box?.style.setProperty("--film-aspect", `${w} / ${tall}`);
  };
  document.addEventListener("load", (e) => { if (e.target instanceof HTMLImageElement) fitBox(e.target); }, true);
  document.addEventListener("loadedmetadata", (e) => { if (e.target instanceof HTMLVideoElement) fitBox(e.target); }, true);

  // ---- feedback: toasts and the dialog --------------------------------------------------------------------
  function toast(text, kind = "ok") {
    if (!text) return;
    // (what went wrong stays until it is clicked away: a start that failed is never a toast that came and went)
    const t = h("div", { class: `toast ${kind}`, role: kind === "bad" ? "alert" : null, title: kind === "bad" ? "Click to close" : null }, text);
    $toasts.append(t);
    const out = () => { t.classList.add("out"); setTimeout(() => t.remove(), 300); };
    if (kind === "bad") t.addEventListener("click", out);
    else setTimeout(out, 4600);
  }
  /** What a click did not do when its request failed: the studio closed or gone (a 401 shows the gate instead). */
  const noAnswer = (e, what) => { if (e?.status !== 401) toast(`${what}: the studio is not answering.`, "bad"); };
  /** Runs `fn` with `btn` worded `label` and its group's buttons off at once: a click shows its state before the studio answers (and cannot be sent twice). */
  async function pending(btn, label, fn) {
    const group = [...(btn.parentElement?.querySelectorAll("button") || [btn])];
    const was = [btn.textContent, group.map((b) => b.disabled)];
    group.forEach((b) => { b.disabled = true; });
    btn.textContent = label;
    btn.setAttribute("aria-busy", "true");
    try { return await fn(); } finally { group.forEach((b, i) => { b.disabled = was[1][i]; }); btn.textContent = was[0]; btn.removeAttribute("aria-busy"); }
  }
  /** A page that could not load, said in its place (never the last page's content under this page's name), with Try again. */
  function failedPage(name, what, e) {
    if (e?.status === 401 || page !== name) return;
    const why = e?.status ? e.message : "the studio is not answering. Start it again (npm start in the factory folder), then try again";
    $main.replaceChildren(h("a", { class: "back", href: "#/" }, "← Home"),
      card(null, h("p", { class: "empty" }, `${what} could not be read: ${why}.`), h("div", { class: "choices" }, h("button", { type: "button", class: "btn", onclick: () => route() }, "Try again"))));
  }
  /** A modal: a title, a line, a text box when `input` names one; resolves to its text (or true), or null when cancelled. */
  function dialog({ title, body = "", input = null, confirm = "OK", cancel = "Cancel", danger = false }) {
    return new Promise((resolve) => {
      const area = input ? h("textarea", { "aria-label": input, placeholder: input, rows: "4", maxlength: "500" }) : null;
      const ok = h("button", { type: "submit", class: `btn ${danger ? "danger" : "primary"}` }, confirm);
      const form = h("form", { method: "dialog" }, h("h2", { id: "dialog-title" }, title), body ? h("p", {}, body) : null, area,
        h("div", { class: "choices" }, h("button", { type: "button", class: "btn ghost", onclick: () => $dialog.close("") }, cancel), ok));
      form.addEventListener("submit", (ev) => { ev.preventDefault(); if (area && !area.value.trim()) { area.focus(); return; } $dialog.close("ok"); });
      $dialog.replaceChildren(form);
      $dialog.returnValue = "";
      $dialog.onclose = () => resolve($dialog.returnValue === "ok" ? (area ? area.value.trim() : true) : null);
      $dialog.showModal();
      (area || ok).focus();
    });
  }
  // ---- the narrator and music pickers: one component for New reel, the brand kit's sound and the board's sound card (STU-13) ----
  const picks = {};
  const listed = (key, url, pick, none) => (picks[key] ||= getJson(url).then(pick).catch(() => { delete picks[key]; return none; }));
  const voicesList = () => listed("voices", "/api/voices", (r) => r.voices || {}, {});
  const tracksList = () => listed("tracks", "/api/tracks", (r) => r.tracks || [], []);
  const trackText = (t) => `${t.title}${t.artist ? ` by ${t.artist}` : ""}${t.mood ? ` · ${t.mood}` : ""}${t.bpm ? ` · ${t.bpm} bpm` : ""}`;
  /** A select of the narrators, each with its character, its options in once the cast is read; `first` is the empty choice, `extra` more choices before the cast, `pick` the one shown. */
  function narratorSelect(first, { pick = "", extra = [], ...props } = {}) {
    const el = h("select", { "aria-label": "The narrator", ...props }, h("option", { value: "" }, first), extra.map(([v, t]) => h("option", { value: v }, t)));
    voicesList().then((vs) => { const was = el.value; for (const [name, what] of Object.entries(vs)) el.append(h("option", { value: name }, `${name}: ${what}`)); el.value = pick || was; });
    return el;
  }
  /** A select of the library's tracks (title, artist, mood and tempo), its options in once the library is read. */
  function trackSelect(first, props = {}) {
    const el = h("select", { "aria-label": "The music", ...props }, h("option", { value: "" }, first));
    tracksList().then((ts) => { const was = el.value; for (const t of ts) el.append(h("option", { value: t.id }, trackText(t))); el.value = was; });
    return el;
  }
  // What each kind of file the New reel takes may be (the studio checks them again by their bytes: lib/studio/uploads.js).
  const FILE_KINDS = {
    footage: { noun: "a clip", ext: /\.(mp4|mov|webm|mkv|png|jpe?g)$/i, what: "a video (MP4, MOV, WebM, MKV) or a picture (PNG, JPEG)", accept: "video/mp4,video/quicktime,video/webm,video/x-matroska,image/png,image/jpeg" },
    capture: { noun: "a recording", ext: /\.(mp4|mov|webm|mkv|png|jpe?g)$/i, what: "a video (MP4, MOV, WebM, MKV) or a picture (PNG, JPEG)", accept: "video/mp4,video/quicktime,video/webm,video/x-matroska,image/png,image/jpeg" },
    example: { noun: "an example", ext: /\.(mp4|mov|webm|mkv)$/i, what: "a video (MP4, MOV, WebM, MKV)", accept: "video/mp4,video/quicktime,video/webm,video/x-matroska" },
  };
  /**
   * A file picker for one kind of New reel file that checks each file as it is chosen (its size, its type, how many), before
   * anything is sent: a file the studio would refuse is named in place and left out, never found out after the others went up.
   * { input, files() (the files kept), note (the problems, in place), add(files) (a draft's files back) }.
   */
  function filePicker(kind, { label, max, mb, multiple = true }) {
    const k = FILE_KINDS[kind];
    const input = h("input", { type: "file", multiple, accept: k.accept, "aria-label": label });
    const note = h("span", { class: "problem", role: "alert", hidden: true });
    let kept = [];
    const set = (files) => {
      const bad = [];
      kept = [];
      for (const f of files) {
        if (!k.ext.test(f.name)) bad.push(`${f.name} is not ${k.what}`);
        else if (f.size > mb * 1024 ** 2) bad.push(`${f.name} is ${Math.ceil(f.size / 1024 ** 2)} MB: ${k.noun} is ${mb} MB at most`);
        else if (kept.length >= max) bad.push(`${f.name} is left out: at most ${max} ${max === 1 ? "file" : "files"} here`);
        else kept.push(f);
      }
      const box = new DataTransfer();
      kept.forEach((f) => box.items.add(f));
      input.files = box.files;
      note.hidden = !bad.length;
      note.textContent = bad.join(". ");
    };
    input.addEventListener("change", () => set([...input.files]));
    return { input, note, files: () => kept, add: set };
  }

  // What a loose address or length means (the studio itself wants a scheme and whole seconds): "example.com/a" is https,
  // "localhost:3000" http; "45", "45s", "0:45" and "1m30" are seconds; a length that is none of those is NaN, empty is 0.
  const webAddress = (v) => { const t = String(v).trim(); return !t || /^[a-z][a-z\d+.-]*:\/\//i.test(t) || /\s/.test(t) ? t : `${/^(localhost|127\.|\[::1\]|0\.0\.0\.0)/i.test(t) ? "http" : "https"}://${t}`; };
  const lengthOf = (v) => {
    const t = String(v).trim().toLowerCase();
    const clock = /^(\d+):([0-5]?\d)$/.exec(t);
    const long = /^(?:(\d+)\s*m(?:in(?:ute)?s?)?)?\s*(?:(\d+)\s*s?(?:ec(?:ond)?s?)?)?$/.exec(t);
    return !t ? 0 : clock ? +clock[1] * 60 + +clock[2] : long && (long[1] || long[2]) ? +(long[1] || 0) * 60 + +(long[2] || 0) : NaN;
  };
  /**
   * New reel's make request (lib/make.js requestOf; with no brief the idea step picks the reel first): a brief and the page it is about
   * (the reel the owner asks for by name), their own footage, recordings of the product and examples to make it like (files,
   * each checked as it is chosen and uploaded on Start, and example links), the running app it films, its form, frame and
   * length, its voice (the form's own, none, or a narrator) and its music, the creative brief's fields (STD-15: the
   * objective, the tone, what must be in the film and what must not, where it runs, the offer and the call to action), an
   * optional goal and an optional audience of the channel's (or "all": every one at once); each field left empty shows
   * the system's pick (offer.picks) before Start. `draft`: what was typed when its start failed, put back. Resolves to { brief, url, app,
   * files, links, form, frame, frames, seconds, voice, music, creative, goal, audience }, or null when cancelled.
   */
  function newReelDialog(offer = { audiences: [], forms: [] }, busy = "", blocked = "", draft = null) {
    return new Promise((resolve) => {
      const lim = offer.limits || { files: 12, examples: 3, footageMB: 2048, captureMB: 2048, exampleMB: 500 };
      const forms = offer.forms || [];
      // (what each field left empty is filled with, and why: lib/make.js pickOf, shown before Start)
      const picks = offer.picks || { why: {} };
      const formOf = () => forms.find((x) => x.name === (kind.value || picks.form));
      const brief = h("textarea", { rows: "3", maxlength: "1500", placeholder: "a 45-second film on how the new dashboard shows revenue next to traffic", "aria-label": "Brief" });
      const url = h("input", { type: "text", inputmode: "url", autocapitalize: "off", spellcheck: "false", maxlength: "500", placeholder: "example.com/page", "aria-label": "About this page" });
      const app = h("input", { type: "text", inputmode: "url", autocapitalize: "off", spellcheck: "false", maxlength: "500", placeholder: "localhost:3000", "aria-label": "Your app" });
      // (the forms by name, each with its one line: the pick says what the film will be, never a key)
      const kind = h("select", { "aria-label": "Form" }, h("option", { value: "" }, picks.form ? `${FORM_NAME[picks.form] || picks.form}: ${picks.why.form}` : "The channel's"), forms.map((f) => h("option", { value: f.name }, FORM_NAME[f.name] || f.name)));
      const kindHint = h("span", { class: "hint" });
      const goal = h("input", { type: "text", maxlength: "200", placeholder: "sign-ups for the spring sale", "aria-label": "Campaign goal" });
      const footage = filePicker("footage", { label: "Your footage", max: lim.files, mb: lim.footageMB });
      const recordings = filePicker("capture", { label: "Recordings of your product", max: lim.files, mb: lim.captureMB });
      const exampleFiles = filePicker("example", { label: "Example videos", max: lim.examples, mb: lim.exampleMB });
      const links = h("textarea", { rows: "2", maxlength: "2000", placeholder: "https://www.instagram.com/reel/...", "aria-label": "Example links" });
      const frame = h("select", { "aria-label": "Frame" }, h("option", { value: "" }, "The kind's"), ["9:16", "4:5", "3:4", "16:9"].map((f) => h("option", { value: f }, f)));
      const seconds = h("input", { type: "text", maxlength: "16", autocomplete: "off", placeholder: "The kind's", "aria-label": "Length" });
      // (the voice and the music of this reel only: the brand's own narrator and taste are the Channel page's)
      const voice = narratorSelect(picks.why.voice ? `The form's: ${picks.why.voice}` : "The form's own: a narrator is cast for it", { extra: [["off", "No voice: the film is cut to its music and carried by its type"]] });
      const music = trackSelect("The best fit for the film");
      const showKind = () => {
        const f = formOf();
        kindHint.textContent = f ? `${f.is.charAt(0).toUpperCase()}${f.is.slice(1)}.` : "";
        // (the frame and the length an empty field takes follow the form)
        frame.options[0].textContent = `The form's: ${f?.frames[0] || offer.frame || "9:16"}`;
        seconds.placeholder = f ? `${f.seconds[0]}-${f.seconds[1]} s, the form's` : "The form's";
        // (the closed Shape fold says what it holds now, so the system's pick is seen before Start)
        shape.textContent = [frame.value || f?.frames[0] || offer.frame || "9:16", lengthOf(seconds.value) ? `${lengthOf(seconds.value)} s` : f && `${f.seconds[0]}-${f.seconds[1]} s`].filter(Boolean).join(" · ");
      };
      const shape = h("span", { class: "hint" });
      // (the creative brief, STD-15: a field left empty is the system's pick, said in ask.md)
      const objective = h("input", { type: "text", maxlength: "200", placeholder: "sign-ups for the spring sale", "aria-label": "Objective" });
      const tone = h("input", { type: "text", maxlength: "160", placeholder: "calm, dry, a little proud", "aria-label": "Tone" });
      const mandatories = h("textarea", { rows: "3", maxlength: "1600", placeholder: "the logo\nour address, example.com\n$270, tax included", "aria-label": "Must be in the film" });
      const mustNots = h("textarea", { rows: "2", maxlength: "960", placeholder: "no prices\nno other brand's name", "aria-label": "Must not be in the film" });
      const offerIn = h("input", { type: "text", maxlength: "200", placeholder: "$270 for the system, updates for life", "aria-label": "Offer" });
      const cta = h("input", { type: "text", maxlength: "120", placeholder: picks.why.cta || "Get yours at example.com", "aria-label": "Call to action" });
      // (the one toggle, lib/campaign.js ad: an ad is licence-clean; any other reel takes the best material and music the web has)
      const adBox = h("input", { type: "checkbox" });
      // (lib/make.js until: the make ends at its doodle storyboard, put to you; Go on makes the reel)
      const boardBox = h("input", { type: "checkbox" });
      const runs = ["website", "event"].map((k) => { const el = h("input", { type: "checkbox", value: k }); return [k, el, h("label", { class: "check-row" }, el, h("span", {}, { website: "On a website", event: "At an event" }[k]))]; });
      // (what the film costs to render here: this computer's own timing, state/machine.json, priced at the length typed or the channel's longest)
      const cost = h("span", { class: "hint", role: "status" });
      const price = () => {
        const r = offer.render;
        const s = lengthOf(seconds.value) || forms.find((x) => x.name === kind.value)?.seconds[1] || 60;
        if (!r) return cost.replaceChildren("How long a reel takes to render on this computer is not measured yet: npm run doctor times it (a minute or two), and a make times it before it starts.");
        const min = (k) => Math.ceil(r.overhead + s * r[k]);
        const fits = min("flat") <= r.limit ? (min("lit3d") <= r.limit ? "" : " Only the 2D looks fit: a shorter length leaves room for lit 3D.") : ` Too long for this computer: a make would stop before it starts. Try about ${Math.max(15, Math.floor((r.limit - r.overhead) / r.flat))} s or less.`;
        cost.replaceChildren(`On this computer a ${s} s reel renders in about ${min("flat")} min in 2D looks and ${min("lit3d")} min with lit 3D (a render may take ${r.limit}).${fits}${r.stale ? ` Measured on another set-up (${r.stale}): npm run doctor times it again.` : ""}`);
      };
      seconds.addEventListener("input", () => { price(); showKind(); });
      kind.addEventListener("change", () => { price(); showKind(); });
      frame.addEventListener("change", showKind);
      // ("all": every audience at once, lib/channel.js ALL)
      const audience = h("select", { "aria-label": "Audience" }, h("option", { value: "" }, picks.audience ? `${picks.audience}: ${picks.why.audience}` : "The system's pick"), h("option", { value: "all" }, `everyone: all ${offer.audiences.length} audiences`), offer.audiences.map((a) => h("option", { value: a.key }, `${a.key}: ${a.who}`)));
      // (what this computer makes the reel without, from the make's own preflight: asked once the form is open. The voice and the words
      // come at once; the local hearing's models take up to a minute to load, so the row shows what it has and asks again while they do)
      const without = h("div", { class: "field-row", role: "status" }, h("span", { class: "lbl" }, "Made without"), h("span", { class: "hint" }, "Checking what this computer can do..."));
      const askTiers = () => getJson("/api/tiers").then((r) => {
        const list = r.tiers || [];
        const note = r.pending ? "Still checking the local hearing: its sound models take up to a minute to load. The reel can be started meanwhile." : "The reel is made all the same, and says so on its page. Each line has its fix on the Machine page.";
        without.replaceChildren(h("span", { class: "lbl" }, "Made without"), list.length || r.pending
          ? h("div", {}, list.length ? h("ul", { class: "small" }, list.map((t) => h("li", {}, sentence(t.what), t.why ? h("span", { class: "muted" }, ` ${sentence(t.why)}`) : null))) : null, h("span", { class: "hint" }, note))
          : h("span", { class: "hint" }, "Nothing: this computer makes the reel with every part it has."));
        if (r.pending) setTimeout(() => { if (without.isConnected && $dialog.open) askTiers(); }, 3000);
      }, () => without.remove());
      askTiers();
      const problem = h("p", { class: "problem", role: "alert", hidden: true });
      const ok = h("button", { type: "submit", class: "btn primary", disabled: !!blocked, "aria-keyshortcuts": "Control+Enter Meta+Enter" }, "Let the system pick the reel");
      // (two ways in, one request: the reel described below, or nothing described and the pick the schedule makes too)
      const described = () => Boolean(brief.value.trim() || url.value.trim() || app.value.trim() || footage.files().length || recordings.files().length || exampleFiles.files().length || links.value.trim());
      const relabel = () => { ok.textContent = described() ? "Start the reel" : "Let the system pick the reel"; };
      // (the optional groups fold away: the brief and its form are what most reels need; a fold holding a typed value or a problem opens)
      const folds = [];
      const fold = (title, hint, ...kids) => { const d = h("details", { class: "fold" }, h("summary", {}, title, typeof hint === "string" ? h("span", { class: "hint" }, hint) : hint), ...kids); folds.push(d); return d; };
      const reveal = (el) => { for (let d = el.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true; el.focus(); };
      const form = h("form", { method: "dialog" }, h("h2", { id: "dialog-title" }, "New reel"),
        busy ? h("p", { class: "small muted" }, `${busy[0].toUpperCase()}${busy.slice(1)}: this one is queued and starts once the factory is free.`) : null,
        blocked ? h("div", { class: "banner bad" }, h("p", {}, badge("Not ready", "bad"), ` It cannot start yet: ${blocked}.`)) : null,
        draft ? h("p", { class: "small muted" }, "What you typed is back below: it was not started.") : null,
        h("p", { class: "small muted" }, "Describe the reel below, or leave it empty and let the system pick one from your channel, its research and today's trends. A reel on a rhythm is picked the same way: Machine, Reel quality, A reel by itself."),
        h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Brief"), brief, h("span", { class: "hint" }, "Optional: the reel you want, in your words. With one, that is the reel: the director finds its strongest angle and sharpens it, never swaps it for another topic. Empty: the system picks the idea from your channel, its research and today's trends first, and the reel's page shows the pick and why.")),
        h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Form"), kind, kindHint),
        fold("Your material", "The page it is about, your app, footage, recordings, examples",
          h("label", { class: "field-row" }, h("span", { class: "lbl" }, "About this page"), url, h("span", { class: "hint" }, "Optional: the page or post it is about (example.com/page is enough). Your own site's page is your brand and the reel's call to action, never its subject.")),
          h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Your app"), app, h("span", { class: "hint" }, "Optional: the address of your running app, like localhost:3000 (start it first). The film records it in use: the cursor, the click, the result.")),
          h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Your footage"), footage.input, footage.note, h("span", { class: "hint" }, `Optional: talking heads, product clips, pictures (MP4, MOV, WebM, MKV, PNG, JPEG; up to ${lim.files}, ${lim.footageMB / 1024} GB each, 10 minutes of a clip used). The director watches every file, can transcribe a talking head and cut it on its words, and uses it as material.`)),
          h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Recordings"), recordings.input, recordings.note, h("span", { class: "hint" }, "Optional: your own screen recordings and screenshots of your product (the same kinds of file). They are the product's screens in the film, shown in use.")),
          h("div", { class: "field-row" }, h("span", { class: "lbl" }, "Make it like"), exampleFiles.input, exampleFiles.note, links, h("span", { class: "hint" }, `Optional: up to ${lim.examples} example videos, as files (${lim.exampleMB} MB each) or links, one a line. Studied for this reel only, for their moves and rhythm, never copied.`))),
        fold("Frame, length, voice, music", shape,
          offer.audiences.length > 1 ? h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Audience"), audience, h("span", { class: "hint" }, "Optional: who it is written for. Everyone: one reel for all of them at once.")) : null,
          h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Frame"), frame, h("span", { class: "hint" }, "Optional: the master's frame; empty, the form's.")),
          h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Length"), seconds, h("span", { class: "hint" }, "Optional: 6 to 180 seconds, as 45, 45s or 0:45; empty, the form's band."), cost),
          h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Voice"), voice, h("span", { class: "hint" }, "Optional, for this reel only: a narrator reads the script, or none does and the music carries the film. Your brand's own narrator is on the Channel page.")),
          h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Music"), music, h("span", { class: "hint" }, "Optional, for this reel only: a track from the library. Left empty, the best fit for the film is picked."))),
        fold("The brief's details", null, h("p", { class: "hint" }, "Optional. Empty: none must be in it, none is ruled out, and the call to action is the one shown."),
          h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Objective"), objective), h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Tone"), tone),
          h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Must be in it"), mandatories, h("span", { class: "hint" }, "One a line: the logo, the address, a price, a date, a legal line. Each is checked on the finished film.")),
          h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Must not"), mustNots, h("span", { class: "hint" }, "One a line.")),
          h("div", { class: "field-row" }, h("span", { class: "lbl" }, "Where it runs"), h("label", { class: "check-row" }, adBox, h("span", {}, "This reel is an ad (paid placement): the ads safe zone, strict claims, and only licence-clean material and music (CC0, your own or openly licensed). Off, it takes the best material and music from anywhere on the web.")), runs.map((r) => r[2])),
          h("div", { class: "field-row" }, h("span", { class: "lbl" }, "Storyboard first"), h("label", { class: "check-row" }, boardBox, h("span", {}, "Stop at the storyboard: a sketch of every scene for you to approve before the reel is made (a fraction of a reel's time and plan use). Off, it makes the whole reel."))),
          h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Offer"), offerIn), h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Call to action"), cta),
          h("label", { class: "field-row" }, h("span", { class: "lbl" }, "Campaign goal"), goal, h("span", { class: "hint" }, "Optional, for this reel only: what it should move viewers toward."))),
        without,
        // (what a reel takes, by this copy's own finished reels: in sight beside Start, never folded away)
        offer.plan ? h("p", { class: "small muted estimate" }, `Estimate: ${offer.plan}.${state?.estimate?.window?.hi > state.estimate.stop ? ` A reel uses more than a plan window holds: it pauses at ${Math.round(state.estimate.stop * 100)}% of the window and goes on by itself when it resets, so it ends later than its hours of work.` : ""}`) : null,
        h("div", { class: "dialog-foot" }, problem,
          h("div", { class: "choices" }, h("button", { type: "button", class: "btn ghost", onclick: () => $dialog.close("") }, "Cancel"), ok)));
      const read = () => ({ brief: brief.value.trim(), url: webAddress(url.value), app: webAddress(app.value), form: kind.value, voice: voice.value, music: music.value, creative: { objective: objective.value.trim(), tone: tone.value.trim(), mandatories: mandatories.value.split("\n").map((t) => t.trim()).filter(Boolean), mustNots: mustNots.value.split("\n").map((t) => t.trim()).filter(Boolean), placements: runs.filter((r) => r[1].checked).map((r) => r[0]), offer: offerIn.value.trim(), cta: cta.value.trim() }, ad: adBox.checked, until: boardBox.checked ? "board" : "", frames: frame.value ? [frame.value] : [], files: footage.files().map((f) => ["footage", f]).concat(recordings.files().map((f) => ["capture", f]), exampleFiles.files().map((f) => ["example", f])), links: links.value.split(/\s+/).filter(Boolean).map(webAddress), frame: frame.value, seconds: lengthOf(seconds.value) || 0, goal: goal.value.trim(), audience: audience.value || null });
      // (said in plain words, in place, before anything starts: a length or an address the run would refuse, more examples than it takes)
      const wrong = (a) => {
        const len = lengthOf(seconds.value);
        if (Number.isNaN(len) || (len && !(len >= 6 && len <= 180))) return ["The length is 6 to 180 seconds: write 45, 45s or 0:45.", seconds];
        for (const [v, name, el] of [[a.url, "page", url], [a.app, "app", app]]) if (v && !/^https?:\/\/\S+$/i.test(v)) return [`The ${name} address is not one the studio can open: write it as example.com/page or https://example.com/page.`, el];
        const examples = a.links.length + exampleFiles.files().length;
        if (examples > lim.examples) return [`A reel takes at most ${lim.examples} examples: you gave ${examples}.`, links];
        if (a.links.some((l) => !/^https?:\/\/\S+$/i.test(l))) return ["Each example link is a web address, one a line.", links];
        // (a copy with no channel yet sets one up from the brief and the page: with no brief there is no channel to pick an idea from)
        if (!a.brief && state?.setup && state.mode !== "demo") return ["Your channel is not set up yet: give a brief (and its page) and the reel sets one up from them, or set up your channel on Home.", brief];
        return null;
      };
      form.addEventListener("input", relabel);
      form.addEventListener("change", relabel);
      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const a = read();
        // (what was typed loosely is shown as it is sent)
        url.value = a.url;
        app.value = a.app;
        const [why, el] = wrong(a) || [];
        problem.hidden = !why;
        problem.textContent = why || "";
        if (!why) $dialog.close("ok");
        else reveal(el);
      });
      // (Ctrl or Cmd with Enter in the brief starts the reel: a text box takes Enter for a new line)
      brief.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); if (!ok.disabled) form.requestSubmit(ok); } });
      const openFilled = () => folds.forEach((d) => { if ([...d.querySelectorAll("input, textarea, select")].some((el) => (el.type === "checkbox" ? el.checked : el.type === "file" ? el.files.length : el.value))) d.open = true; });
      if (draft) {
        const put = (el, v) => { if (v !== undefined && v !== null) el.value = v; };
        [[brief, draft.brief], [url, draft.url], [app, draft.app], [kind, draft.form], [frame, draft.frame], [seconds, draft.seconds || ""], [goal, draft.goal], [audience, draft.audience || ""],
          [objective, draft.creative?.objective], [tone, draft.creative?.tone], [mandatories, (draft.creative?.mandatories || []).join("\n")], [mustNots, (draft.creative?.mustNots || []).join("\n")], [offerIn, draft.creative?.offer], [cta, draft.creative?.cta], [links, (draft.links || []).join("\n")]].forEach(([el, v]) => put(el, v));
        for (const r of runs) r[1].checked = (draft.creative?.placements || []).includes(r[0]);
        adBox.checked = draft.ad === true;
        boardBox.checked = draft.until === "board";
        footage.add((draft.files || []).filter(([k]) => k === "footage").map(([, f]) => f));
        recordings.add((draft.files || []).filter(([k]) => k === "capture").map(([, f]) => f));
        exampleFiles.add((draft.files || []).filter(([k]) => k === "example").map(([, f]) => f));
        // (the pickers fill once the cast and the library are read)
        voicesList().then(() => { put(voice, draft.voice); openFilled(); });
        tracksList().then(() => { put(music, draft.music); openFilled(); });
        openFilled();
      }
      relabel();
      price();
      showKind();
      $dialog.replaceChildren(form);
      $dialog.returnValue = "";
      $dialog.onclose = () => resolve($dialog.returnValue === "ok" ? read() : null);
      $dialog.showModal();
      brief.focus();
    });
  }

  // ---- the session and the header ------------------------------------------------------------------------
  let state = null;
  let offline = false;
  let STEPS = [];
  // (the steps in the owner's words; the server's names are the pipeline's)
  const STEP_NAME = { preflight: "Getting ready", director: "Directing the film", C1: "Your pick of direction", C2: "Your script", C4: "Your notes on the film", post: "Posting" };
  let mode = "copilot";
  /** The page wears the channel's name (config.js channel); its colours stay the product's (tokens.css). */
  function wear(name) {
    if (name) { $brand.textContent = name; document.title = `${name} · Studio`; }
  }
  function setStatus(kind, text) { $status.className = `status is-${kind}`; $statusText.textContent = text; }
  /** The status pill: a checkpoint waiting first, then the run, the queue, the factory. */
  function showStatus() {
    if (!state) return;
    if (offline) return setStatus("off", "The studio is not answering");
    const cur = state.current;
    // (only the run going on can wait for you: a reel viewed from another run says nothing of it)
    const m = view ? (liveIn(view) ? view.m : null) : homeModel;
    const open = m && Object.values(m.checks).some((c) => !c.decided);
    if (state.mode === "demo") return setStatus(cur.live ? (open ? "wait" : "live") : "idle", cur.live ? (open ? "Waiting for you" : "Making a reel") : "Idle");
    if (open && cur?.live) return setStatus("wait", "Waiting for you");
    if (cur?.live) return setStatus("live", cur.who === "app" ? "Making a reel" : cur.who === "cli" ? "Making a reel · command line" : "Making a reel · host pipeline");
    if (state.queued) return setStatus("wait", "Queued");
    if (state.busy) return setStatus("wait", "Busy");
    return setStatus("idle", "Idle");
  }
  function noToken() {
    // (nothing of the old session paints over the gate; the next key opens the streams again)
    state = null;
    homeRun = undefined;
    close();
    $new.disabled = $stop.disabled = true;
    // (no page, mode or New reel to offer without the key)
    document.body.classList.add("no-key");
    setStatus("off", "Not signed in");
    $main.replaceChildren(h("section", { class: "gate" }, h("div", { class: "mark", "aria-hidden": "true" }),
      h("p", { class: "eyebrow" }, "No key"),
      h("h1", { class: "display" }, "Open the studio from its address."),
      h("p", { class: "lede" }, "This window has no key, or an old one. Open the address the factory printed when it started (it ends in ", h("code", {}, "#token=..."), ")."),
      h("p", { class: "lede" }, "To start it: ", h("code", {}, "npm start"), " in the factory folder.")));
  }
  async function refresh() {
    try { state = await getJson("/api/state"); offline = false; } catch (e) { offline = !e.status; showStatus(); return; }
    document.body.classList.remove("no-key");
    wear(state.brand.name);
    // (the films' boxes take the channel's frame: app.css --film-aspect)
    if (state.frame) document.documentElement.style.setProperty("--film-aspect", `${state.frame[0]} / ${state.frame[1]}`);
    STEPS = state.steps.map((s) => ({ ...s, title: STEP_NAME[s.id] || s.title }));
    // (the doctor's last check, npm run doctor or the Machine page's: a chip linking there)
    const doc = state.doctor;
    $doctor.hidden = state.mode === "demo";
    $doctor.className = `badge doctor-chip b-${!doc ? "plain" : doc.fail ? "bad" : doc.warn ? "warn" : "ok"}`;
    $doctor.textContent = !doc ? "Doctor: not run yet" : doc.fail ? `Doctor: ${doc.fail} to fix` : doc.warn ? `Doctor: ${doc.warn} warning${doc.warn === 1 ? "" : "s"}` : "Doctor: all passed";
    $doctor.title = doc ? `npm run doctor, ${when(doc.at)}: ${doc.pass} passed, ${doc.warn} warnings, ${doc.fail} failures. The Machine page checks again.` : "npm run doctor, or the Machine page, checks this computer.";
    for (const j of resuming) if (!(state.reels || []).some((r) => r.job === j && r.status === "paused")) resuming.delete(j);
    const cur = state.current;
    const demo = state.mode === "demo";
    // (one reel waits in the queue at a time: Stop cancels it)
    // (the demo's New reel opens, so it can be filmed; the studio refuses its Start)
    $new.disabled = starting || !!state.queued;
    for (const b of modeButtons) b.disabled = demo;
    const stoppable = !demo && ((cur?.live && cur.who !== "main pipeline") || !!state.queued);
    if (!cur?.live) stopping = false;
    $stop.disabled = !stoppable || stopping;
    $stop.classList.toggle("show", stoppable);
    $stop.textContent = stopping ? "Stopping…" : !cur?.live && state.queued ? "Cancel queued" : "Stop";
    showStatus();
  }
  // (a Stop asked for: the run ends at its next step, which can take minutes, and the button says so until then)
  let stopping = false;
  /** Asks once for desktop notifications (on a click: browsers ask only then), for a checkpoint that waits. */
  const askNotify = () => { try { if (window.Notification?.permission === "default") Notification.requestPermission(); } catch { /* none */ } };

  // the run mode: a segmented control (arrow keys move it, as a radio group)
  const modeButtons = [...$mode.querySelectorAll("[role=radio]")];
  const MODE_LINE = {
    copilot: "Co-pilot waits 20 minutes for you at each checkpoint, then goes on with its own pick; a finished reel waits for your sign-off",
    director: "Director waits at every checkpoint until you choose",
    autopilot: "Autopilot never waits: the run makes its own picks",
  };
  // (the line under the control: what the chosen mode does, as the sales site says it)
  const MODE_SHORT = {
    copilot: "Asks at the key moments. If you are away 20 minutes, it decides and carries on; a finished reel waits for your OK.",
    director: "Waits for your call at every checkpoint.",
    autopilot: "Never waits: it makes every choice itself.",
  };
  function showMode(v) {
    mode = v;
    for (const b of modeButtons) { const on = b.dataset.mode === v; b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1; }
    document.getElementById("mode-line").textContent = MODE_SHORT[v] || "";
  }
  async function setMode(v) {
    if (v === mode) return;
    askNotify();
    const was = mode;
    showMode(v);
    try {
      const r = await post("/api/settings", { mode: v });
      if (r.ok) toast(`${MODE_LINE[v]}.`);
      else { showMode(was); toast("The mode was not saved.", "bad"); }
    } catch (e) { showMode(was); noAnswer(e, "The mode was not saved"); }
    if (!view && !page) paintHome();
  }
  modeButtons.forEach((b, i) => {
    b.addEventListener("click", () => setMode(b.dataset.mode));
    b.addEventListener("keydown", (ev) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
      if (!d) return;
      ev.preventDefault();
      const next = modeButtons[(i + d + modeButtons.length) % modeButtons.length];
      next.focus();
      setMode(next.dataset.mode);
    });
  });
  async function loadMode() {
    try { showMode((await getJson("/api/settings")).mode); } catch { /* the default shows */ }
  }

  // (the owner's words with a choice that carries them, by job and checkpoint)
  const asked = {};
  // (`c`: the wait being answered, its line as the log gave it: the run takes an answer to that wait only)
  async function decide(job, c, choice, extra = {}) {
    const { checkpoint, wait } = c;
    const note = (asked[`${job}:${checkpoint}`] || "").trim() || undefined;
    if (noted(c) === choice && !note) return toast("Say what you want first.", "warn");
    try {
      let r = await post("/api/decide", { job, wait, checkpoint, choice, note, ...extra });
      let body = await r.json();
      // (STD-12a: the reviewers you required have not all approved: go on without them only on your word)
      if (r.status === 409 && body.awaiting && (await dialog({ title: "Go on without them?", body: `${body.awaiting.join(", ")} must approve first, and has not yet.`, confirm: "Approve anyway" }))) {
        r = await post("/api/decide", { job, wait, checkpoint, choice, note, ...extra, override: true });
        body = await r.json();
      }
      if (r.ok) toast("Your choice is with the run.");
      // (a tab left on an earlier ask: the page is read again and shows the one the run is at now)
      else if (r.status === 409 && !body.decided && !body.awaiting) { toast("That ask was answered or asked again: this page shows the one the run is at now.", "warn"); if (view) { view.painted = ""; schedule(view); } }
      else toast(body.decided ? `Already decided: ${body.decided.choice}` : body.error || "Not recorded", "warn");
    } catch (e) { noAnswer(e, "Not recorded"); }
  }
  // (what was typed when its start was refused, put back in the form once: a failed upload never loses the brief)
  let draft = null;
  async function openNewReel() {
    askNotify();
    const n = state?.blocked?.length || 0;
    const blocked = state?.mode === "demo" ? "this demo replays one recorded reel and makes none" : n ? `${n === 1 ? "a setting needs" : `${n} settings need`} fixing first (Home lists each, with its fix)` : "";
    const campaign = await newReelDialog(state?.campaign, state?.busy, blocked, draft);
    draft = null;
    if (campaign) startRun(campaign, "Starting a reel.");
  }
  $new.addEventListener("click", openNewReel);
  // (a start still uploading its files has no queue entry yet: the page's poll must not free New reel meanwhile)
  let starting = false;
  // (a file the studio took, by the File: a retry after a later failure sends only what is not up yet; ids kept an hour, the studio sweeps its uploads after a day)
  const uploaded = new WeakMap();
  /** Starts a make (or queues it while the factory is busy). */
  async function startRun(campaign, said) {
    if (starting) return;
    starting = true;
    $new.disabled = true;
    setStatus("wait", "Starting a reel…");
    try {
      // (the files go up first, one by one, each checked by the studio: a reel names them by the ids it gives back)
      const { files = [], links = [], ...rest } = campaign;
      // (the recordings are one set in one folder: each later file names the first one's id)
      const ids = { footage: [], example: [], capture: [] };
      let sent = false;
      for (const [i, [kind, f]] of files.entries()) {
        const kept = kind !== "capture" && uploaded.get(f);
        if (kept && Date.now() - kept.at < 36e5) { ids[kind].push(kept.id); continue; }
        toast(`Adding your files: ${i + 1} of ${files.length} (${f.name}).`);
        const up = await api(`/api/upload?${q({ kind, name: f.name, set: kind === "capture" ? ids.capture[0] : null })}`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: f });
        const got = await up.json();
        if (!up.ok) { toast(`${f.name}: ${got.error || "not added"}. What you typed is kept.`, "bad"); draft = campaign; return setTimeout(openNewReel, 300); }
        if (kind !== "capture" || !ids.capture.length) ids[kind].push(got.id);
        if (kind !== "capture") uploaded.set(f, { id: got.id, at: Date.now() });
      }
      const r = await (await post("/api/reel", { ...rest, footage: ids.footage, captures: ids.capture[0] || "", examples: [...links, ...ids.example] })).json();
      if (r.queued) toast(`Queued: ${r.why}. It starts when the factory is free (keep the studio open).`, "warn");
      else if (r.picking) toast("No brief: the idea step picks the reel from your channel and today's research first, then the reel starts (keep the studio open).");
      else if (r.started) toast(said);
      else { toast(`${r.error || "Not started"}. What you typed is kept.`, "bad"); draft = campaign; setTimeout(openNewReel, 300); }
    } catch (e) { draft = campaign; noAnswer(e, "Not started"); } finally {
      // (a file the studio refused returns early: New reel is free again either way, and the page catches up)
      starting = false;
      $new.disabled = !!state?.queued;
      setTimeout(tick, 800);
    }
  }
  $stop.addEventListener("click", async () => {
    const live = state?.current?.live;
    const yes = await dialog(live
      ? { title: "Stop the reel being made?", body: "It stops at its next step. What it made so far stays in its job folder.", confirm: "Stop the reel", danger: true }
      : { title: "Cancel the queued reel?", body: "It has not started; nothing is lost.", confirm: "Cancel it", cancel: "Keep it", danger: true });
    if (!yes) return;
    stopping = !!live;
    $stop.disabled = true;
    $stop.textContent = live ? "Stopping…" : "Cancelling…";
    paintHome();
    try {
      const r = await (await api("/api/stop", { method: "POST" })).json();
      toast(r.stopping ? "Stopping: the run ends at its next step." : r.unqueued ? "The queued reel is cancelled." : r.error || "", r.error ? "bad" : "ok");
      stopping = !!r.stopping;
    } catch (e) { stopping = false; noAnswer(e, "Not stopped"); }
    setTimeout(tick, 800);
  });

  // ---- a run's event log, as a model ---------------------------------------------------------------------
  function newModel() {
    return { steps: Object.fromEntries(STEPS.map((s) => [s.id, { status: "pending", notes: [], files: [], waits: [] }])), files: new Map(), checks: {}, scorecard: {}, degraded: [], paused: null, job: null, run: null, who: null, started: null, ended: null, n: 0 };
  }
  function apply(m, e) {
    m.n++;
    if (e.job) m.job = e.job;
    if (e.step === "run") {
      // (a job's log holds an earlier attempt's lines first: a run's start shows only its own from here)
      if (e.kind === "start") { const files = m.files; Object.assign(m, newModel(), { job: m.job, files, run: e.run, who: e.who, make: !!e.make, director: !!e.director, started: e.t, n: m.n }); }
      else if (e.kind === "done") m.ended = e.t;
      return;
    }
    // (the scorecard's rows, lib/scorecard.js: the latest of each class)
    if (e.scorecard?.cls) m.scorecard[e.scorecard.cls] = e.scorecard;
    const s = m.steps[e.step];
    if (!s) return;
    // (a checkpoint the run waits at, then its decision; a run Claude's plan stopped)
    if (e.checkpoint && e.kind === "wait") { m.checks[e.checkpoint] = { ...e, decided: null }; notify(m, e); }
    // (a live note ends a wait with no choice: the director reads it and may ask again)
    if (e.checkpoint && (e.decided || e.by === "note")) {
      Object.assign(m.checks[e.checkpoint] ||= { checkpoint: e.checkpoint, choices: [] }, { decided: e.decided || "ended by your note", by: e.by });
      // (decided, the step goes on where it waited)
      if (s.status === "waiting") s.status = s.start ? "running" : "pending";
    }
    if (e.kind === "error" && (/^(PLAN_LIMIT|OPUS_UNAVAILABLE)$/.test(e.code || "") || /plan limit|usage limit/i.test(e.message || ""))) m.paused = e;
    if (e.kind === "start") Object.assign(s, { status: "running", start: e.t, end: null, error: null, title: e.title || s.title, rewrite: !!e.rewrite });
    else if (e.kind === "done") Object.assign(s, { status: e.skipped ? "skipped" : "done", end: e.t, ms: e.ms, done: e });
    else if (e.kind === "error") Object.assign(s, { status: "error", end: e.t, error: e.message });
    // (a plan limit's or the network's wait ends with an `over` line: the step goes on where it waited)
    else if (e.kind === "wait" && e.over) { if (s.status === "waiting") s.status = s.start ? "running" : "pending"; }
    else if (e.kind === "wait") { s.waits.push(e); if (s.status !== "done") s.status = "waiting"; }
    else if (e.kind === "note") { s.notes.push(e); if (e.degraded && !m.degraded.some((d) => d.what === e.degraded.what && d.why === e.degraded.why)) m.degraded.push({ step: e.step, ...e.degraded }); if (e.said && s.status === "pending") Object.assign(s, { status: "skipped", said: e.said }); if (e.warn) s.warn = e; if (e.phase) s.phase = e.phase; }
    else if (e.kind === "file") { s.files.push(e.path); m.files.set(e.path, (m.files.get(e.path) || 0) + 1); }
  }
  /** The ledger's line for a job (its title, status and score), for a reel made before the event log. */
  const ledgerOf = (job) => [...(state?.reels || []), ...(state?.waiting || [])].find((r) => job && r.job === job) || null;
  /** The reel's title, the ledger's. */
  const titleOf = (m) => ledgerOf(m.job)?.title || "";

  // The job's files: JSON and text fetched once per version, media by a signed address (a failed fetch is asked again).
  const cache = new Map();
  function once(key, get) {
    if (!cache.has(key)) cache.set(key, get().catch(() => null).then((x) => { if (x == null) cache.delete(key); return x; }));
    return cache.get(key);
  }
  function fileOf(m, rel, kind = "json") {
    if (!m.job || !m.files.has(rel)) return Promise.resolve(null);
    return once(`${m.job}|${rel}|${m.files.get(rel)}|${kind}`, () => api(`/api/file?${q({ job: m.job, path: rel })}`).then((r) => (r.ok ? (kind === "json" ? r.json() : r.text()) : null)));
  }
  // (an address is good for 12 hours: asked for again each hour)
  const signed = (params) => once(`sign|${q(params)}|${Math.floor(Date.now() / 3600000)}`, () => getJson(`/api/sign?${q(params)}`).then((r) => r.url));
  const media = (m, rel) => (m.job && rel ? signed({ job: m.job, path: rel }) : Promise.resolve(null));
  // a job's cover in a box, made once and kept across paints (the picture is never fetched twice)
  const covers = new Map();
  function coverBox(job, cls, alt, cover = true) {
    const key = `${job}|${cls}`;
    if (covers.has(key)) return covers.get(key);
    const box = h("div", { class: cls });
    covers.set(key, box);
    if (job && cover) signed({ job, path: "cover.jpg" }).then((url) => { if (url) box.replaceChildren(h("img", { src: url, alt, decoding: "async" })); else covers.delete(key); });
    return box;
  }
  // a run's film in a bento tile: the reel looping muted (still when motion is reduced) with a button to pause or play
  // it, else its cover, else a line; the last one made is kept across paints and pages, so it plays on
  let filmShown = null;
  function filmTile(m) {
    const reel = !!m.job && m.files.has("reel.mp4");
    const cover = !!m.job && m.files.has("cover.jpg");
    const key = `${m.job}|${reel}|${cover}|${!!m.ended}`;
    if (filmShown?.key === key) return filmShown.el;
    const el = h("figure", { class: "tile tile-film" }, h("figcaption", { class: "empty" }, reel || cover ? "" : m.ended ? "No film was cut in this run." : "The film plays here once it is cut."));
    filmShown = { key, el };
    if (reel || cover) Promise.all([reel ? signed({ job: m.job, path: "reel.mp4" }) : null, cover ? signed({ job: m.job, path: "cover.jpg" }) : null]).then(([src, poster]) => {
      if (!src) return poster && el.replaceChildren(h("img", { src: poster, alt: "The reel's cover", decoding: "async" }));
      const video = h("video", { src, poster, muted: true, loop: true, playsinline: true, preload: "auto", "aria-label": "The reel, muted" });
      video.muted = true;
      const toggle = h("button", { type: "button", class: "film-toggle", onclick: () => { if (video.paused) { delete video.dataset.held; video.play().catch(() => {}); } else { video.dataset.held = "1"; video.pause(); } } });
      const set = () => { toggle.setAttribute("aria-label", video.paused ? "Play the film" : "Pause the film"); toggle.classList.toggle("is-paused", video.paused); };
      video.addEventListener("play", set);
      video.addEventListener("pause", set);
      if (reduced()) video.dataset.held = "1";
      el.replaceChildren(video, toggle);
      set();
      replay();
    });
    return el;
  }
  /** A film moved by a paint is paused by the browser: one the owner (or reduced motion) did not pause plays on. */
  const replay = () => { for (const v of $main.querySelectorAll(".tile-film video")) if (v.paused && !v.dataset.held) v.play().catch(() => {}); };
  /** A bento tile of one figure: its label, the figure (a node or text, "tick" when the clock moves it) and a line under it. */
  const figureTile = (k, v, sub, tick = false) => h("div", { class: "tile tile-stat" }, h("div", { class: "k" }, k), h("div", {}, h("div", { class: `v${tick ? " tick" : ""}` }, v), sub ? h("div", { class: `sub${tick ? " tick" : ""}` }, sub) : null));

  // ---- checkpoints and pauses ---------------------------------------------------------------------------
  const notified = new Set();
  /** A desktop notification for a checkpoint that just began to wait (this tab open, notifications allowed). */
  function notify(m, e) {
    const key = `${m.job}|${e.checkpoint}|${e.t}`;
    if (e.again || notified.has(key) || Date.now() - Date.parse(e.t) > 60000) return;
    notified.add(key);
    try { if (window.Notification?.permission === "granted") new Notification("The studio is waiting for you", { body: e.why || e.checkpoint, tag: key }); } catch { /* none */ }
  }
  const left = (until) => { const ms = Date.parse(until) - Date.now(); return ms > 0 ? `${mins(ms)} left` : "time is up"; };
  // (the director's own question first: the ask verb's --question)
  const ASK = { post: "May this reel post?", treatment: "Approve the script?", concepts: "Make this direction?", film: "Add your notes on the film, or let it stand." };
  const askOf = (c) => c.why || ASK[c.checkpoint] || ASK.concepts;
  const WHERE = { film: "final", post: "final" };
  // (the choice that carries the owner's words: again with my note, a fix with my notes, a change)
  const NOTED = { concepts: "again", film: "fix" };
  const noted = (c) => [NOTED[c.checkpoint], "change"].find((x) => x && (c.choices || []).includes(x));
  /** A job file's picture, filled once its signed address comes back. */
  const jobImg = (m, rel, alt) => { const img = h("img", { alt, loading: "lazy" }); if (m.job && rel) signed({ job: m.job, path: rel }).then((u) => { if (u) img.src = u; }); return img; };
  /** The run's checkpoints: the choices of one still waiting (with its countdown), the decision of one decided; a run gone (not `live`) waits for nothing. */
  function askCard(m, { open = false, live = true } = {}) {
    // (on a reel's page, a checkpoint waiting in the tab shown is answered there, not twice)
    const list = Object.values(m.checks).filter((c) => (!open || !c.decided) && !(live && view && !c.decided && view.tab === WHERE[c.checkpoint] && c.checkpoint !== "concepts" && c.checkpoint !== "post"));
    if (!list.length) return null;
    const label = (c, x) => ({ post: { approve: "Approve the post", hold: "Hold it" }, concepts: { go: "Make it", again: "Another direction, with my note" }, film: { fix: "Fix it with my notes", done: "No notes: let it stand" } }[c.checkpoint]?.[x] || `${x.charAt(0).toUpperCase()}${x.slice(1)}${x === c.fallback ? " · the director's pick" : ""}`);
    const words = (c) => {
      const k = `${m.job}:${c.checkpoint}`;
      const box = h("textarea", { rows: "2", maxlength: "600", "aria-label": c.checkpoint === "film" ? "Your notes on the film" : "Your note", placeholder: c.checkpoint === "film" ? "What should change, and at which second?" : "What should change", oninput: (ev) => { asked[k] = ev.target.value; } });
      box.value = asked[k] || "";
      return box;
    };
    const waiting = live && list.some((c) => !c.decided);
    return h("section", { class: `callout${waiting ? " purple-mesh" : " decided"}`, "data-mesh": waiting, "aria-label": waiting ? "Waiting for you" : "Your checkpoints" },
      h("p", { class: "eyebrow" }, waiting ? "Waiting for you" : "Your checkpoints"),
      list.map((c) => h("div", { class: "ask" },
        h("h2", {}, askOf(c)),
        c.decided
          ? h("p", { class: "small" }, badge(`${label(c, c.decided)}${c.by === "owner" ? " · you" : c.by === "stakeholders" ? " · your reviewers" : c.by === "timeout" ? " · time ran out" : c.by === "stopped" ? " · the run stopped" : ""}`, "ok"))
          : !live ? h("p", { class: "small" }, badge("Not answered · the run stopped"))
          : h("p", { class: "countdown" }, c.until ? `${left(c.until)}, then: ${label(c, c.fallback)}` : "No time limit (Director)"),
        noted(c) && !c.decided && live ? words(c) : null,
        c.decided || !live ? null : h("div", { class: "choices" },
          c.choices.map((x) => h("button", { type: "button", class: `btn${x === c.fallback ? " primary" : ""}`, onclick: (ev) => pending(ev.currentTarget, "Sending…", () => decide(m.job, c, x).then(tick)) }, label(c, x)))))));
  }
  /** A step that went on with less (the scout with no browser), as the Machine page says a logged-out site: what was lost and how to get it back. */
  // The run's scorecard (lib/scorecard.js): each class of the bar a stage measured, red first. A red class is the first
  // line on the run's page, above any checkpoint: the film is heading under the bar there.
  const SCORE_ORDER = { red: 0, amber: 1, green: 2, measured: 3 };
  const SCORE_BADGE = { red: "bad", amber: "warn", green: "ok", measured: "plain" };
  const scoreRows = (m) => Object.values(m.scorecard).sort((a, b) => SCORE_ORDER[a.status] - SCORE_ORDER[b.status]);
  const scoreLine = (r) => h("li", {}, badge(r.status, SCORE_BADGE[r.status] || "plain"), ` ${r.title || r.cls}: ${r.value}${r.band?.green ? ` (green ${r.band.green.join("-")})` : ""}`, h("span", { class: "small muted" }, ` ${r.by}${r.note ? `: ${r.note}` : ""}`));
  function redCard(m) {
    const red = scoreRows(m).filter((r) => r.status === "red");
    return red.length ? h("div", { class: "banner bad", role: "alert" }, h("p", {}, badge("Under the bar", "bad"), ` ${red.map((r) => r.title || r.cls).join(", ")} ${red.length === 1 ? "is" : "are"} red on the scorecard.`), h("ul", { class: "small" }, red.map(scoreLine))) : null;
  }
  const scoreCard = (m) => (scoreRows(m).length ? card("Scorecard", h("p", { class: "muted small" }, "Each class of the bar as the stages measured it, red first."), h("ul", { class: "small" }, scoreRows(m).map(scoreLine))) : null);
  /**
   * What the reel was made without (MAT-13a): each path that lost a stage, a judge or a medium (lib/events.js degraded), as one card
   * on every tab, so a reel weaker than it could be says why and what would fix it (a key, a model, a login).
   */
  const sentence = (t) => { const x = String(t || "").trim().replace(/\.$/, ""); return x ? `${x[0].toUpperCase()}${x.slice(1)}.` : ""; };
  const degradedCard = (m) => (m.degraded.length ? h("div", { class: "banner warn degraded", role: "status" }, h("div", {},
    h("p", {}, badge("Made without", "warn"), ` ${m.degraded.length === 1 ? "One part of this reel was made without something it would have had:" : `${m.degraded.length} parts of this reel were made without something they would have had:`}`),
    h("ul", { class: "small" }, m.degraded.map((d) => h("li", {}, sentence(d.what), d.why ? h("span", { class: "muted" }, ` ${sentence(d.why)}`) : null, h("span", { class: "muted" }, ` (${STEP_NAME[d.step] || d.step})`)))))) : null);
  const warnCards = (m) => STEPS.filter((st) => m.steps[st.id].warn).map((st) => h("div", { class: "banner warn", role: "status" },
    h("div", {}, h("p", {}, badge("Advice", "warn"), ` ${m.steps[st.id].warn.warn}`), h("p", { class: "small muted" }, `For better reels: ${m.steps[st.id].warn.fix}.`)),
    h("a", { class: "btn sm", href: "#/machine" }, "Check my logins")));
  // ---- the steps -----------------------------------------------------------------------------------------
  /** What the reel took, measured, beside what a reel takes: its work, the plan window, its tokens (each message once) and its cost at API prices. */
  function measuredCard(m) {
    const live = !!view && liveIn(view), P = progressOf(m.job, live);
    if (!P || (!P.activeMs && !P.usage)) return null;
    const E = P.estimate, u = P.usage, t = u?.tokens, M = (x) => (x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : `${Math.round(x / 1e3)}k`);
    return card(live ? "Measured so far" : "Measured", h("p", { class: "muted small" }, `Against what a reel takes, ${fromWords(E)}.`), kv([
      ["Work", `${mins(workOf(P))}: the director's active time over every run of this reel (its waits for you and for the plan left out); a reel takes ${span(E.minutes.lo * 60000, E.minutes.hi * 60000)}`],
      ["Plan window", u?.window != null ? `${share(u.window)}, account-wide${E.window ? `; a reel takes about ${share(E.window.mid)}` : ""}` : null],
      ["Tokens", t ? `${M(t.cacheRead)} read from cache, ${M(t.cacheWrite)} written to it, ${M(t.input)} input, ${M(t.output)} output (each message counted once)` : null],
      ["At API prices", u?.costUsd ? `$${u.costUsd.toFixed(2)}${E.usd ? `; a reel takes about $${Math.round(E.usd.mid)}` : ""}` : null],
    ]));
  }
  /** A run that ended with no step failed: a step it never came to was one it did not use. */
  const finished = (m) => !!m.ended && !Object.values(m.steps).some((s) => s.status === "error");
  /** A wait's reason as the step's line: a checkpoint's own "waiting for you: ..." is not said twice. */
  const waitLine = (why) => (/^waiting\b/i.test(why) ? why.charAt(0).toUpperCase() + why.slice(1) : `Waiting: ${why}`);
  const STATUS_WORD = { pending: "not started", running: "running", done: "done", error: "failed", waiting: "waiting", skipped: "skipped" };
  // ---- a reel's measure and the estimate it runs against (GET /api/progress: lib/studio/runs.js measure, estimate) ----
  // (asked at most every half minute a job, and once for a reel that ended; the page ticks the clock in between)
  const progressSeen = new Map();
  function progressOf(job, live = false) {
    if (!job) return null;
    const k = progressSeen.get(job);
    if (!k || (!k.asking && (live || !k.p || k.p.open) && Date.now() - k.at > (k.p ? 30000 : 5000))) {
      const next = { at: Date.now(), p: k?.p || null, asking: true };
      progressSeen.set(job, next);
      getJson(`/api/progress?${q({ job })}`).then((p) => { next.p = p; }, () => {}).finally(() => {
        next.asking = false;
        // (a new measure repaints whole: its lines may be new, not only their times)
        if (view) { view.painted = ""; schedule(view); } else { homeShown = ""; paintHome(); }
      });
    }
    return progressSeen.get(job).p;
  }
  /** The director's work so far: its active time over all its runs (waits for you or the plan left out), ticking while it works. */
  const workOf = (P) => P.activeMs + (P.open && !P.waiting ? Math.max(0, Date.now() - P.at) : 0);
  /** Where the estimate comes from, in a few words. */
  const fromWords = (E) => (E.from === "stated" ? "by our last reels: yours says once one is made" : `by your last ${E.n} finished reel${E.n === 1 ? "" : "s"}`);
  const span = (lo, hi) => (mins(lo) === mins(hi) ? `about ${mins(lo)}` : `about ${mins(lo)} to ${mins(hi)}`);
  /** The work left, honest past the estimate: "about X to Y to go", then "up to Y more", then past the longest. */
  function toGo(P) {
    const E = P.estimate.minutes, w = workOf(P);
    const lo = E.lo * 60000 - w, hi = E.hi * 60000 - w;
    if (hi <= 0) return `past the longest reel so far (${mins(E.hi * 60000)})`;
    return lo > 0 ? `${span(lo, hi)} to go` : `up to ${mins(hi)} more`;
  }
  /** A share of the 5-hour plan window: a percent under one window, else windows. */
  const share = (x) => (x < 1 ? `${Math.round(x * 100)}% of a 5-hour plan window` : `${x.toFixed(1)} five-hour plan windows`);
  /** The plan used so far against what a reel takes, and the pause the window will make on the way. */
  function usageLine(P) {
    const u = P.usage, W = P.estimate.window;
    if (!u || u.window == null) return W ? `A reel takes about ${share(W.mid)} (account-wide).` : "";
    let say = `${share(u.window)} used so far (account-wide)${W ? `; a reel takes about ${share(W.mid)}` : ""}.`;
    if (P.open && W && u.last != null && W.mid - u.window > P.estimate.stop - u.last) say += ` Expect a pause when the window reaches ${Math.round(P.estimate.stop * 100)}%: it goes on by itself when the window resets${u.resetsAt ? ` (${new Date(u.resetsAt * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})` : ""}.`;
    return say;
  }
  /** The step the director is on, in words: "Build, step 4 of 7". */
  const stepWords = (P) => { const st = P?.step; const now = st?.steps?.find((x) => x.id === st.now); return now ? `${now.title}, step ${now.id} of ${st.steps.length}` : ""; };

  function timeline(m, P = null) {
    // (a director's run: the steps it never came to (no preflight, a checkpoint it did not ask) are left out, never "pending")
    const shownSteps = STEPS.filter((st) => !m.director || st.id === "director" || m.steps[st.id].status !== "pending");
    return h("ol", { class: "steps", "aria-label": "The reel's steps" }, shownSteps.map((step) => {
      const s = m.steps[step.id];
      // (the director's time is its work over every run of the reel, never this run's clock alone)
      const time = step.id === "director" && P ? (P.open ? `${mins(workOf(P))} of ${span(P.estimate.minutes.lo * 60000, P.estimate.minutes.hi * 60000)}` : mins(P.activeMs)) : s.ms ? mins(s.ms) : "";
      const detail = s.error || (s.status === "waiting" ? waitLine(s.waits[s.waits.length - 1].why) : "") || s.said || (s.warn ? "Went on without a browser: log in for better results" : "") || (s.done?.status ? reelStatus(s.done)[0] : "") || (step.id === "director" && P?.open ? stepWords(P) : "");
      const shown = finished(m) && s.status === "pending" ? "skipped" : s.status;
      return h("li", { class: `s-${shown}` }, h("span", { class: "dot", role: "img", "aria-label": STATUS_WORD[shown] }), h("span", { class: "name" }, step.title, detail ? h("span", { class: "detail" }, detail) : null), h("span", { class: "time" }, time));
    }));
  }
  /** The run as a bar: the director's work so far against the longest reel so far (a step-by-step track would sit on one step for hours). */
  function track(m, P) {
    const p = P ? Math.min(97, Math.max(3, (100 * workOf(P)) / (P.estimate.minutes.hi * 60000))) : 3;
    const el = h("div", { class: "track", role: "img", "aria-label": P ? `${Math.round(p)}% of the longest reel's work` : "Starting" }, h("div", { class: `seg-step s-${P?.waiting ? "waiting" : "running"}` }, h("div", { class: "bar" })));
    el.style.setProperty("--n", 1);
    el.firstChild.style.setProperty("--p", `${Math.round(p)}%`);
    return el;
  }
  /** Brings the times in `box` (a run's track and its line, a checkpoint's countdown) up to those of `fresh`, a new paint of the same. */
  function retime(box, fresh) {
    for (const sel of [".track", ".now-line", ".countdown", ".tick"]) {
      const now = fresh.flatMap((f) => [...f.querySelectorAll(sel)]);
      box.querySelectorAll(sel).forEach((el, i) => { if (now[i]) el.replaceWith(now[i].cloneNode(true)); });
    }
  }
  const whoMade = (who) => (who === "app" ? "the studio" : who === "cli" ? "the command line" : who === "main pipeline" ? "the host pipeline" : who || "");

  // ---- home ----------------------------------------------------------------------------------------------
  let close = () => {};
  let homeRun = null;
  let homeModel = null;
  async function home() {
    // (asked once a page load: the studio asks for the newest version at most once an hour)
    if (!update) { update = {}; getJson("/api/update").then((u) => { update = u; paintHome(); }, () => {}); }
    await refresh();
    // (a reel opened meanwhile has its own stream in `close`; on another page this stream goes on, for the pill and a notification)
    if (!state || view) return;
    const cur = state.current;
    // (a run starting, or an idea step picking one, has no run yet: never the last one's film and steps in its place)
    const run = cur ? cur.run || null : state.runs?.[0]?.run || null;
    if (run !== homeRun) {
      close();
      homeRun = run;
      homeModel = newModel();
      if (run) close = stream(`/api/events?${q({ run })}`, (e) => { if (e) { apply(homeModel, e); paintHome(); } }, () => { homeModel = newModel(); });
    }
    paintHome();
  }
  /** The run's figures as bento tiles: live, the step it is on, the work to go and the plan used; ended, the judge's score, what it recorded with its work time, and the plan it used. */
  function runTiles(m, live) {
    const P = progressOf(m.job, live);
    // (the last open step is the one going on: a checkpoint waits inside the director's session)
    const now = STEPS.findLast((s) => ["running", "waiting"].includes(m.steps[s.id].status));
    const failed = STEPS.find((s) => m.steps[s.id].status === "error");
    const rec = ledgerOf(m.job);
    const took = m.started && m.ended ? Date.parse(m.ended) - Date.parse(m.started) : 0;
    const score = rec?.score;
    const small = (x) => h("small", {}, x);
    const W = P?.estimate.window;
    return h("div", { class: "bento-row" },
      live ? figureTile(now?.status === "waiting" ? "Waiting at" : "Now", P?.step?.now ? stepWords(P) : now ? now.title : state.current?.starting ? "Starting" : "Between steps", P ? `${mins(workOf(P))} of work so far` : "", true)
        : figureTile("The judge", score != null ? [score, small(" /10")] : "–", score != null ? null : "No score in this run"),
      live ? figureTile("Work left", P ? toGo(P) : "–", P ? fromWords(P.estimate) : "", true)
        : figureTile(failed ? "Stopped at" : "Recorded", failed ? failed.title : rec ? badge(...reelStatus(rec)) : "Ended", P?.activeMs ? `${mins(P.activeMs)} of work, over every run` : took ? `Took ${mins(took)}` : ""),
      figureTile("Plan used", P?.usage?.window != null ? share(P.usage.window) : "–", W ? `A reel takes about ${share(W.mid)}, account-wide` : "Account-wide", live));
  }
  /**
   * The board's lead tile, on the mesh: the reel being made (the step it is on in plain words, the steps done, the time
   * to go, its track and its film once there is one), else what to do next (New reel) with a line on the last run.
   */
  function nowPanel(cur, m, tile = filmTile) {
    if (cur?.live) {
      const now = STEPS.findLast((s) => ["running", "waiting"].includes(m.steps[s.id].status));
      const P = progressOf(cur.jobs?.[0] || m.job, true);
      const film = m.files.has("reel.mp4") || m.files.has("cover.jpg") ? tile(m) : null;
      return h("section", { class: `tile now purple-mesh${film ? " has-film" : ""}`, "data-mesh": true, "aria-label": "The reel being made" }, film,
        h("div", { class: "now-body" },
          eyebrow(h("span", { class: "hot" }, "Making a reel"), m.started ? `started ${when(m.started)}` : null, m.who && m.who !== "app" ? `from ${whoMade(m.who)}` : null),
          h("h1", { class: "display" }, titleOf(m) || "A new reel"),
          h("p", { class: "now-line" }, h("strong", {}, now ? `${now.title}${m.steps[now.id].status === "waiting" ? ": waiting for you" : ""}` : cur.starting ? "Starting" : "Between steps"),
            P ? [stepWords(P) ? h("span", {}, stepWords(P)) : null, h("span", {}, `${mins(workOf(P))} of work`), h("span", {}, toGo(P))] : null),
          P ? h("p", { class: "small now-line" }, usageLine(P)) : null,
          track(m, P),
          // (Stop is the studio's own to give: the sidebar's, here beside the reel it ends)
          homeRun ? h("div", { class: "hero-actions" }, h("a", { class: "btn primary", href: `#/run/${encodeURIComponent(homeRun)}` }, "Watch it being made"),
            state.mode !== "demo" && cur.who !== "main pipeline" ? h("button", { type: "button", class: "btn", disabled: stopping, onclick: () => $stop.click() }, stopping ? "Stopping…" : "Stop") : null) : null));
    }
    // (the next reel from here is a New reel: no posting step)
    const E = state.estimate?.minutes;
    return h("section", { class: "tile now purple-mesh", "data-mesh": true, "aria-label": "Make a reel" },
      h("div", { class: "now-body" },
        eyebrow(state.queued ? h("span", { class: "hot" }, "Queued") : "Ready"),
        h("h1", { class: "display" }, state.queued ? (state.queued.resume ? "A paused reel is queued" : "A new reel is queued") : "Make the next reel"),
        h("p", { class: "lede" }, state.queued ? `It starts once the factory is free (${state.busy || "it is busy"}). Keep the studio open.`
          : `Its director reads your brand and what you give it, writes the story, films it and has it judged before anything is posted${E ? `, in ${span(E.lo * 60000, E.hi * 60000)} of work` : ""}. Closing this page never stops it.`),
        h("div", { class: "hero-actions" }, h("button", { type: "button", class: "btn primary big", disabled: !!state.queued, onclick: () => $new.click() }, h("span", { class: "plus", "aria-hidden": "true" }, "+"), "New reel")),
        homeRun && m?.n ? lastRun(m) : null));
  }
  /** One line on the last run under New reel: its reel and what it came to, or where it stopped. */
  function lastRun(m) {
    const failed = STEPS.find((s) => m.steps[s.id].status === "error");
    const rec = ledgerOf(m.job);
    const score = rec?.score;
    const to = `#/${m.job ? "job" : "run"}/${encodeURIComponent(m.job || homeRun)}`;
    return h("div", { class: "last-run" }, h("p", {}, "Last reel: ", h("a", { href: to }, titleOf(m) || "the last run")),
      eyebrow(failed ? `stopped at ${failed.title}` : rec ? reelStatus(rec)[0] : m.ended ? null : "ended without a word", score != null ? `scored ${score}/10` : null, m.ended ? day(m.ended) : null),
      // (STU-5: what stopped it, in the words it said: a make the pre-checks refuse leaves its reason here, never a silent Home)
      failed && m.steps[failed.id].error ? h("p", { class: "problem", role: "alert" }, m.steps[failed.id].error) : null);
  }
  /** The two things the owner checks at a glance beside the lead tile: what waits for them, and posting. */
  function glance(items) {
    const n = items.length;
    const kinds = items.map((x) => x.dataset.kind).filter(Boolean);
    const of = (k, word) => { const c = kinds.filter((x) => x === k).length; return c ? `${c} ${word}` : null; };
    const what = [of("choice", "choice in the reel being made"), of("held", "held below the bar"), of("ready", "ready to post"), of("paused", "paused"), of("signoff", "waiting for sign-off"), of("check", "to check on Instagram")].filter(Boolean).join(" · ");
    const waiting = h("div", { class: `tile glance${n ? " is-on" : ""}` }, h("div", { class: "k" }, "Waiting for you"),
      h("div", { class: "v" }, n ? String(n) : "Nothing"),
      h("div", { class: "sub" }, n ? what || "see below" : "All clear for now."),
      n ? h("button", { type: "button", class: "link", onclick: () => document.getElementById("waiting")?.scrollIntoView({ behavior: reduced() ? "auto" : "smooth" }) }, "Review") : null);
    if (state.mode === "demo") return [waiting];
    const posting = h("div", { class: "tile glance" }, h("div", { class: "k" }, "Posting to Instagram"),
      h("div", { class: "v" }, state.post ? "On" : "Off"),
      h("div", { class: "sub" }, state.post ? "A reel ready to post goes out with Post now on its page." : "Each reel waits on its page, ready for you to post it yourself."),
      h("button", { type: "button", class: "link", onclick: postingDialog }, "Change"));
    return [waiting, posting];
  }

  // ---- posting and phone alerts, settings of the studio (lib/checkpoints.js); posting off, each reel waits on its page to be posted by hand
  // (the same words as lib/setup.js POSTING_CHOICE: tests/accountChoice.test.js holds them together)
  const POSTING_CHOICE = "Posting through your browser acts on your own account; Instagram's terms apply to it, and it's your choice to switch on. Off: you get a ready-to-post pack.";
  const RESEARCH_CHOICE = "Research reads your accounts, your competitors and your audience's communities through your browser as your own logged-in accounts. It starts from its button, then refreshes once a month by itself (Machine page, Reel quality: Research starts by itself; off, Home offers it as one click).";
  function postingDialog() {
    const on = h("input", { type: "checkbox", "aria-label": "Post to Instagram for me" });
    on.checked = !!state.post;
    // (optional phone alerts, lib/alerts.js: filled in once the studio gives what is set; the topic and the bot's token are
    // secrets the page is never sent: a set one shows as set, empty keeps it, Remove clears it)
    const alert = (label, hint, secret = false) => {
      const el = h("input", { type: secret ? "password" : "text", autocomplete: "off", spellcheck: "false" });
      const a = { el, cleared: false };
      const remove = secret ? h("button", { type: "button", class: "link", hidden: true, onclick: (ev) => { ev.preventDefault(); a.cleared = true; el.value = ""; el.placeholder = "Removed when you save"; remove.hidden = true; } }, "Remove") : null;
      a.row = fieldRow(label, el, secret ? h("span", {}, hint, " ", remove) : hint);
      a.isSet = () => { el.placeholder = "Set: type a new one to replace it"; remove.hidden = false; };
      a.value = () => (el.value || !a.cleared ? el.value : null);
      return a;
    };
    const ntfy = alert("ntfy topic", "A long random name on ntfy.sh, or your own server's https address", true);
    const bot = alert("Telegram bot token", "From @BotFather, with the chat id below", true);
    const chat = alert("Telegram chat id", "The chat your bot writes to");
    getJson("/api/settings").then((s) => { if (s.alerts.ntfy?.set) ntfy.isSet(); if (s.alerts.telegramBot?.set) bot.isSet(); chat.el.value = s.alerts.telegramChat; }, () => {});
    // (start at login, lib/autostart.js: shown once the studio says whether this system has one and whether it is set)
    const login = h("input", { type: "checkbox", "aria-label": "Start the studio when I log in", disabled: true });
    const loginRow = h("div", { class: "sched-row", hidden: true }, h("label", { class: "switch" }, login, h("span", { "aria-hidden": "true" })), h("span", {}, "Start the studio when I log in"));
    let auto = null;
    if (state.mode !== "demo") getJson("/api/autostart").then((a) => { auto = a; login.checked = a.on; login.disabled = false; loginRow.hidden = !a.supported; }, () => {});
    const problem = h("p", { class: "small bad-text", role: "alert" });
    const form = h("form", { method: "dialog" }, h("h2", { id: "dialog-title" }, "Posting and alerts"),
      h("p", {}, "On: Post now on a reel's page posts it to your Instagram account for you, through Claude in Chrome on your own Chrome, within the daily cap, the spacing and the posting hours, and the posted reels' numbers are read back from your own profile there (with no Instagram API token). Off: nothing is posted for you and no browser is opened; each reel waits on its page with its film, its cover and its caption, ready for you to post it yourself."),
      h("div", { class: "sched-row" }, h("label", { class: "switch" }, on, h("span", { "aria-hidden": "true" })), h("span", {}, "Post to Instagram for me")),
      h("p", { class: "small muted" }, POSTING_CHOICE),
      h("h3", {}, "Phone alerts (optional)"),
      h("p", { class: "small muted" }, "Your phone hears when a run waits for you, through your own ntfy topic or Telegram bot: what waits, never the reel's title or text. Leave them empty for none."),
      ntfy.row, bot.row, chat.row,
      loginRow,
      problem,
      h("div", { class: "choices" }, h("button", { type: "button", class: "btn ghost", onclick: () => $dialog.close("") }, "Cancel"), h("button", { type: "submit", class: "btn primary" }, "Save")));
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      try {
        const r = await post("/api/settings", { post: on.checked, alerts: { ntfy: ntfy.value(), telegramBot: bot.value(), telegramChat: chat.value() } });
        if (!r.ok) { problem.textContent = (await r.json()).error || "Not saved"; return; }
        state.post = (await r.json()).post;
        if (auto?.supported && login.checked !== auto.on) {
          const a = await post("/api/autostart", { on: login.checked });
          if (!a.ok) { problem.textContent = `Saved; start at login is not: ${(await a.json()).error || "it did not work"}`; return; }
          auto = await a.json();
        }
        $dialog.close("ok");
        toast(state.post ? "Posting is on: Post now on a reel's page posts it for you." : "Posting is off: each reel waits for you to post it.");
        paintHome();
      } catch { problem.textContent = "Not saved"; }
    });
    $dialog.replaceChildren(form);
    $dialog.onclose = null;
    $dialog.showModal();
    on.focus();
  }

  // ---- its sign-off (lib/campaign.js): a reel held for it, its film, caption and cover, approved or sent back here
  // (each card made once and kept across paints: its film plays on)
  const approvals = new Map();
  function approvalCard(w) {
    if (approvals.has(w.job)) return approvals.get(w.job);
    const film = h("div", { class: "approval-film" });
    const caption = h("pre", { class: "text" });
    const answer = async (choice) => {
      const note = choice === "approve" ? "" : await dialog({ title: "Send the reel back?", body: "It is never posted. Your note stays with it.", input: "What should change", confirm: "Send it back", danger: true });
      if (note === null) return;
      try {
        let r = await post("/api/approval", { job: w.job, choice, note });
        let body = await r.json();
        if (r.status === 409 && body.awaiting && (await dialog({ title: "Approve without them?", body: `${body.awaiting.join(", ")} must approve first, and has not yet.`, confirm: "Approve anyway" }))) {
          r = await post("/api/approval", { job: w.job, choice, note, override: true });
          body = await r.json();
        }
        if (r.ok) { approvals.delete(w.job); toast(choice === "approve" ? (w.heldBy ? "Your sign-off is recorded. The judge's hold stays: it is a draft you own, download it or post it yourself." : "Approved: Post now on its page posts it.") : "Sent back: it is never posted."); }
        else toast(body.decided ? `Already decided: ${body.decided.choice}` : body.error || "Not recorded", "warn");
      } catch (e) { noAnswer(e, "Not recorded"); }
      tick();
    };
    const card = h("div", { class: "need approval" }, coverBox(w.job, "thumb", "The reel's cover", w.cover),
      h("div", { class: "body" }, h("div", { class: "t" }, reelTitle(w)),
        h("div", { class: "why" }, "Waiting for its sign-off: it is never posted until it is approved here.",
          (() => { const score = (state.reels || []).find((r) => r.job === w.job)?.score; return w.heldBy ? ` Also held by ${w.heldBy === "owner" ? "you" : "the judge"}${typeof score === "number" ? `, who scored it ${score}/10, under the bar` : ""}: approving the sign-off does not release that hold.` : typeof score === "number" ? ` The judge scored it ${score}/10.` : ""; })()),
        w.goal ? h("div", { class: "why" }, `Campaign goal: ${w.goal}`) : null,
        h("div", { class: "approval-media" }, film, caption),
        h("div", { class: "choices" }, h("button", { type: "button", class: "btn ghost", onclick: () => answer("send back") }, "Send back"), h("button", { type: "button", class: "btn primary", onclick: (ev) => pending(ev.currentTarget, "Approving…", () => answer("approve")) }, "Approve"))));
    Promise.all([signed({ job: w.job, path: "reel.mp4" }), w.cover ? signed({ job: w.job, path: "cover.jpg" }) : null]).then(([reel, cover]) => {
      film.replaceChildren(reel ? h("video", { controls: true, preload: "metadata", playsinline: true, src: reel, poster: cover, "aria-label": "The reel" }) : empty("The reel is no longer kept."));
    });
    api(`/api/file?${q({ job: w.job, path: "caption.txt" })}`).then((r) => (r.ok ? r.text() : "")).then((t) => { caption.textContent = t || "No caption."; }).catch(() => {});
    approvals.set(w.job, card);
    return card;
  }
  /** What stops a reel from starting (the doctor's FAILs of the settings and keys), each with its fix and a way to it. */
  function blockedBanner(all) {
    // (a value of the channel is yours to fix on the Channel page, wherever the doctor read it; a channel.json that
    // cannot be read is the one cause of every channel problem the template behind it then shows)
    const isChannel = (b) => /^(channel|config\.js channel)(\.|$| )/.test(b.name);
    const list = all.some((b) => b.name === "channel.json") ? all.filter((b) => b.name === "channel.json" || !isChannel(b)) : all;
    const channel = list.some(isChannel);
    return h("div", { class: "banner bad", role: "alert" }, h("div", {},
      h("p", {}, badge("Not ready", "bad"), ` A reel cannot start until ${list.length === 1 ? "this is" : `these ${list.length} are`} fixed:`),
      // (a value of the channel is fixed on the Channel page, which the button opens: its fix is said once, there)
      h("ul", { class: "notes" }, list.map((b) => h("li", {}, h("b", {}, b.name.replace(/^(channel\.json|config\.js) channel\./, "Channel: ")), ` ${b.detail}`, b.fix && !isChannel(b) ? h("span", { class: "muted small" }, ` Fix: ${b.fix}.`) : null))),
      h("div", { class: "choices" }, channel ? h("a", { class: "btn primary", href: "#/channel" }, "Fix it on the Channel page") : null, channel ? h("a", { class: "btn", href: "#/setup", onclick: () => resetSetup() }, "Set up my channel again") : null, h("a", { class: "btn ghost", href: "#/machine" }, "Open the Machine page"))));
  }
  /** Home's offer of a fresh research once the last is a month old (`at`), with Research starts by itself off: one click starts it. */
  function researchBanner(at) {
    const go = h("button", { type: "button", class: "btn primary" }, "Refresh research");
    go.addEventListener("click", async () => {
      go.disabled = true;
      try {
        const r = await post("/api/research/refresh", {});
        if (!r.ok) toast((await r.json()).error || "The research did not start.", "bad");
        else toast("Researching on your Chrome: the Channel page shows how far it is.");
      } catch (e) { noAnswer(e, "The research did not start"); }
      refresh();
    });
    return h("div", { class: "banner warn", role: "status" }, h("p", {}, badge("Research a month old", "warn"), ` Your market research is from ${when(at)}. Refresh it so the writers see the market as it is now (Claude in Chrome on your own browser, read only).`),
      h("div", { class: "choices" }, go));
  }
  /** Home's word on an idea step that failed (`m`: { at, why }: its session crashed or recorded no reel), until a reel is made. */
  function ideaBanner(m) {
    return h("div", { class: "banner bad", role: "alert" }, h("p", {}, badge("Failed", "bad"), ` The idea step of ${when(m.at)} ${m.why}.`),
      h("div", { class: "choices" }, h("button", { type: "button", class: "btn primary", onclick: () => $new.click() }, "New reel")));
  }
  /** A waiting reel's state in plain words, and the kind the glance tile counts it as. */
  function waitWhy(w) {
    const score = (state.reels || []).find((r) => r.job === w.job)?.score;
    if (w.heldBy === "owner") return ["Waiting for your OK to post.", "held"];
    if (w.heldBy) return [`Held, not posted: ${typeof score === "number" ? `the judge scored it ${score}/10, under the bar` : "the judge kept it back"}. It is a draft you own: download it, or post it yourself.`, "held"];
    if (w.status === "unconfirmed") return ["Instagram did not confirm the post: look at your account, then mark it on the reel's page.", "check"];
    return [state.post ? "Ready: press Post now on its page." : "Ready: posting is off, so post it yourself from its page.", "ready"];
  }
  /** What needs the owner, each a row: a choice in the reel being made, a step waiting, the factory busy, the reels held or not yet posted (one held for its sign-off with its own card). */
  function needItems(cur, m) {
    const items = [];
    const plainRow = (ico, t, why, kind) => { const el = h("div", { class: "need plain" }, h("div", { class: "ico", "aria-hidden": "true" }, ico), h("div", { class: "body" }, h("div", { class: "t" }, t), h("div", { class: "why" }, why))); if (kind) el.dataset.kind = kind; return el; };
    // (a checkpoint waiting is answered in its own panel under the board: here it is counted, and named)
    if (m && cur?.live) for (const c of Object.values(m.checks)) if (!c.decided) items.push(plainRow("!", askOf(c), "The reel being made waits for your choice: it is just above.", "choice"));
    if (m && cur?.live) for (const s of STEPS) for (const w of m.steps[s.id].waits.slice(-1)) if (!w.checkpoint && m.steps[s.id].status === "waiting") items.push(plainRow("!", s.title, w.why, "choice"));
    if (state.busy && !cur?.live) items.push(plainRow("…", "The factory is busy", state.busy));
    // (a paused reel is the owner's to go on with: its Resume is here, one click from Home)
    if (state.mode !== "demo") for (const r of state.reels || []) {
      if (r.status !== "paused" || !r.kept) continue;
      const el = h("div", { class: "need" }, coverBox(r.job, "thumb", "", r.cover), h("div", { class: "body" }, h("div", { class: "t" }, h("a", { href: `#/job/${encodeURIComponent(r.job)}` }, reelTitle(r))), h("div", { class: "why" }, `Paused: ${pausedLine(r)}`)), resumeBtn(r.job));
      el.dataset.kind = "paused";
      items.push(el);
    }
    for (const w of state.waiting || []) {
      if (w.approval === "waiting" && w.kept) { const card = approvalCard(w); card.dataset.kind = "signoff"; items.push(card); continue; }
      const [text, kind] = waitWhy(w);
      const body = [coverBox(w.job, "thumb", "", w.cover), h("div", { class: "body" }, h("div", { class: "t" }, reelTitle(w)), h("div", { class: "why" }, text),
        w.reason ? h("div", { class: "reason", title: w.reason }, w.reason) : null), w.kept ? h("span", { class: "go" }, "Review") : null];
      // (posting off: a reel waiting to post opens on its post pack; one held, on what the judge asked)
      const el = w.kept ? h("a", { class: "need", href: `#/job/${encodeURIComponent(w.job)}${packable(w) || w.heldBy ? "/final" : ""}` }, body) : h("div", { class: "need" }, body);
      el.dataset.kind = kind;
      items.push(el);
    }
    return items;
  }
  function needsYou(items) {
    if (!items.length) return null;
    return h("section", { class: "section", id: "waiting", "aria-labelledby": "waiting-title" }, h("div", { class: "section-head" }, h("h2", { id: "waiting-title" }, "Waiting for you"), h("span", { class: "count" }, items.length)), h("div", { class: "needs" }, items));
  }

  // a reel's card, made once a version and kept across paints (its cover and its hover preview stay)
  const reelCards = new Map();
  function reelCard(r) {
    const sig = JSON.stringify([r.title, r.status, r.heldBy, r.score, r.seconds, r.kept, r.cover]);
    const hit = reelCards.get(r.job);
    if (hit?.sig === sig) return hit.el;
    const [text, kind] = reelStatus(r);
    const placeholder = h("div", { class: "placeholder", "aria-hidden": "true" }, h("span", {}, reelTitle(r)));
    const frame = h("div", { class: "frame" }, placeholder,
      h("div", { class: "over" }, badge(text, kind)),
      r.seconds ? h("span", { class: "dur" }, `${Math.round(r.seconds)} s`) : null,
      typeof r.score === "number" ? h("span", { class: "score" }, r.score, h("small", {}, "/10")) : null);
    if (r.cover) signed({ job: r.job, path: "cover.jpg" }).then((url) => { if (url) placeholder.replaceWith(h("img", { src: url, alt: "", decoding: "async" })); else reelCards.delete(r.job); });
    // (a reel whose job folder is gone keeps only its line in the ledger: nothing to open)
    const meta = h("div", { class: "m" }, [day(r.postedAt || r.createdAt), r.audience, r.kept ? "" : "folder gone"].filter(Boolean).join(" · "));
    const el = r.kept ? h("a", { class: "reel", href: `#/job/${encodeURIComponent(r.job)}`, "aria-label": `${reelTitle(r)}: ${text}` }, frame, h("div", { class: "t" }, reelTitle(r)), meta)
      : h("div", { class: "reel gone" }, frame, h("div", { class: "t" }, reelTitle(r)), meta);
    if (!r.kept) { reelCards.set(r.job, { sig, el }); return el; }
    // (hovered, the reel itself plays, muted, over its cover)
    let video = null;
    el.addEventListener("mouseenter", async () => {
      if (reduced()) return;
      const url = await signed({ job: r.job, path: "reel.mp4" });
      if (!url || !el.matches(":hover")) return;
      video ||= h("video", { loop: true, playsinline: true, preload: "auto", "aria-hidden": "true" });
      video.muted = true;
      if (video.getAttribute("src") !== url) video.src = url;
      frame.insertBefore(video, frame.querySelector(".over"));
      video.play().then(() => video.classList.add("on")).catch(() => {});
    });
    el.addEventListener("mouseleave", () => { if (video) { video.classList.remove("on"); video.pause(); } });
    reelCards.set(r.job, { sig, el });
    return el;
  }
  function reelsSection() {
    const reels = state.reels || [];
    const posted = reels.filter((r) => r.status === "posted").length;
    return h("section", { class: "section", "aria-labelledby": "reels-title" }, h("div", { class: "section-head" }, h("h2", { id: "reels-title" }, "Your reels"), h("span", { class: "count" }, reels.length ? `${posted} posted of the last ${reels.length}` : "")),
      reels.length ? h("div", { class: "gallery" }, reels.map(reelCard)) : empty(state.mode === "demo" ? "The demo replays one recorded reel." : "No reel yet: New reel makes the first, and it shows here with its cover and score."));
  }
  let historyOpen = false;
  /** The runs started lately, folded away: a run that stopped without an end is where to look when a reel never came. */
  function runsSection() {
    return h("details", { class: "section history", open: historyOpen, ontoggle: (e) => { historyOpen = e.target.open; } }, h("summary", {}, h("h2", {}, "Run history"), h("span", { class: "count" }, `${state.runs.length} recent`)),
      h("div", { class: "card" }, h("ul", { class: "rows" }, state.runs.map((r) => h("li", {},
        h("span", {}, h("a", { class: "when", href: `#/run/${encodeURIComponent(r.run)}` }, when(r.startedAt) || r.run), h("span", { class: "muted small" }, `  ·  from ${whoMade(r.who)}`)),
        r.live ? badge("Making a reel", "run") : !r.endedAt ? badge("Stopped without an end", "warn") : badge(r.made?.length ? `Made ${r.made.length}` : "Made none", r.made?.length ? "ok" : "plain"))))));
  }

  // ---- Update: a git pull of the public repository (lib/update.js)
  let update = null;
  function updateBanner() {
    if (update?.done) return h("div", { class: "banner purple-mesh", "data-mesh": true, role: "status" }, h("p", {}, badge(`Updated to v${update.done.to}`, "run"),
      ` It runs once the studio starts again: ${update.done.restart}.${update.done.synced ? ` The library sync did not finish (${update.done.synced}): run npm run library.` : ""}`));
    if (!update?.available) return null;
    const btn = h("button", { type: "button", class: "btn primary" }, "Update");
    btn.onclick = async () => {
      btn.disabled = true;
      btn.textContent = "Updating…";
      try {
        const r = await post("/api/update", {});
        const body = await r.json();
        if (!r.ok) { toast(`Not updated: ${body.error}.`, "bad"); btn.disabled = false; btn.textContent = "Update"; return; }
        update = { done: body };
        paintHome();
      } catch (e) { noAnswer(e, "Update"); btn.disabled = false; btn.textContent = "Update"; }
    };
    return h("div", { class: "banner purple-mesh", "data-mesh": true, role: "status" }, h("p", {}, badge(`Update available (v${update.latest})`, "run"), ` You have v${update.current}. Your channel, keys and reels stay as they are.`), btn);
  }

  let homeShown = "";
  /**
   * Home, as one board: the lead tile (the reel being made, else New reel) beside what waits for you and posting; a
   * choice the run waits for under it; then the reels that wait for you, all the reels, and the run history.
   */
  function paintHome() {
    if (!state || view) return;
    showStatus();
    if (page) return;
    const cur = state.current;
    // (the update check can answer before the run's stream has made its model)
    const m = homeModel || newModel();
    const live = !!cur?.live;
    // (on a phone the header's New reel steps aside while the board offers its own)
    document.body.classList.toggle("home-ready", !live && state.mode !== "demo");
    // (a paint that shows nothing new keeps the page and the control the keyboard is on: only a run's times move on)
    const sig = JSON.stringify([state, mode, homeRun, m.n, update, stopping, [...resuming]]);
    // (a fresh paint to read times from: it must not take the film tile out of the page)
    if (sig === homeShown && $main.querySelector(".home-board")) return retime($main, [nowPanel(cur, m, () => null), live ? askCard(m, { open: true }) : null].filter(Boolean));
    homeShown = sig;
    // (what the page keeps of a reel, only for the reels it still shows)
    const shown = new Set([...(state.reels || []), ...(state.waiting || [])].map((r) => r.job));
    for (const kept of [reelCards, covers]) for (const k of kept.keys()) if (!shown.has(k.split("|")[0])) kept.delete(k);
    const setup = state.setup && state.mode !== "demo" ? h("div", { class: "banner warn", role: "status" }, h("p", {}, badge("Not set up", "warn"), " Your channel is not set up yet: a few plain questions make the reels about your subject."),
      h("a", { class: "btn primary", href: "#/setup" }, "Set up my channel")) : state.blocked?.length ? blockedBanner(state.blocked) : null;
    const items = needItems(cur, m);
    const tiles = glance(items);
    $main.replaceChildren(...[updateBanner(), setup, !setup && state.researchDue ? researchBanner(state.researchDue) : null, !setup && state.ideaFailed ? ideaBanner(state.ideaFailed) : null,
      h("div", { class: "home-board" }, nowPanel(cur, m), h("div", { class: "glances" }, tiles)),
      live ? askCard(m, { open: true }) : null, needsYou(items), reelsSection(), state.runs?.length ? runsSection() : null].filter(Boolean));
    replay();
  }

  // ---- a reel's page -------------------------------------------------------------------------------------
  const TABS = [
    { id: "director", title: "Making", steps: [] },
    { id: "steps", title: "Steps", steps: null },
    { id: "sound", title: "Voice & music", steps: [], uses: ["voice.wav", "voice.json", "music.json"] },
    { id: "mix", title: "Mix", steps: [], uses: ["reel.mp4", "cover.jpg", "caption.txt", "credits.txt", "sound.json"] },
    { id: "final", title: "Final", steps: ["C4", "post"], uses: ["reel.mp4"] },
  ];
  const tabSteps = (t) => t.steps || STEPS.map((s) => s.id);
  const tabStatus = (m, t) => {
    if (t.id === "director") return !m.director ? "pending" : liveIn(view) ? "running" : "done";
    const elsewhere = (id) => t.id !== "steps" && Object.values(m.checks).some((c) => !c.decided && c.step === id && WHERE[c.checkpoint] !== t.id);
    const st = tabSteps(t).map((id) => { const x = m.steps[id]?.status; return finished(m) && x === "pending" ? "skipped" : x === "waiting" && elsewhere(id) ? "running" : x; });
    return st.includes("error") ? "error" : st.includes("running") ? "running" : st.includes("waiting") ? "waiting" : st.every((x) => x === "done" || x === "skipped") ? "done" : st.some((x) => x === "done") ? "running" : "pending";
  };
  const signature = (m, t) => JSON.stringify([tabSteps(t).map((id) => { const s = m.steps[id]; return s && [s.status, s.notes.length, s.files.length, s.waits.length]; }), (t.uses || []).map((f) => m.files.get(f) || 0), t.id === "steps" ? Math.floor(Date.now() / 30000) : t.id === "director" && liveIn(view) ? Math.floor(Date.now() / 30000) : 0]);

  let view = null;
  /** Whether the run view `v` shows the run going on. */
  const liveIn = (v) => { const cur = state?.current; return !!cur?.live && (v.kind === "run" ? cur.run === v.id : (cur.jobs || []).includes(v.id)); };
  function runView(kind, id, tab) {
    close();
    const m = newModel();
    // (`chosen`: a tab the address or a click named; else a director session's job opens on its Making tab)
    view = { m, tab: TABS.some((t) => t.id === tab) ? tab : "steps", chosen: TABS.some((t) => t.id === tab), kind, id, painted: "", pending: false };
    const head = h("header", { class: "reel-head" });
    const asks = h("div");
    // (the tabs are made once and a paint only sets their state: the tab the keyboard is on keeps its focus)
    const rail = h("div", { class: "rail", role: "tablist", "aria-label": "Parts of the reel", "aria-orientation": "horizontal" }, TABS.map((t, i) => h("button", {
      role: "tab", type: "button", id: `tab-${t.id}`, "aria-controls": "panel",
      onclick: () => show(t.id),
      onkeydown: (ev) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
        if (!step) return;
        ev.preventDefault();
        const next = TABS[(i + step + TABS.length) % TABS.length];
        show(next.id);
        document.getElementById(`tab-${next.id}`).focus();
      },
    }, h("span", { class: "n" }, two(i)), h("span", {}, t.title), h("span", { class: "dot", "aria-hidden": "true" }))));
    const panel = h("div", { class: "panel", role: "tabpanel", tabindex: "0", id: "panel" }, skeleton());
    $main.replaceChildren(h("a", { class: "back", href: "#/" }, "← All reels"), head, asks, h("div", { class: "run-layout" }, rail, panel));
    const v = Object.assign(view, { head, asks, rail, panel });
    close = stream(`/api/events?${q({ [kind]: id })}`, (e, status) => {
      if (!e) {
        if (status === 404 && view === v) { v.missing = true; $main.replaceChildren(h("a", { class: "back", href: "#/" }, "← All reels"), card(null, empty("There is no such run or reel."))); }
        return;
      }
      apply(v.m, e);
      schedule(v);
    }, () => { v.m = newModel(); v.painted = ""; schedule(v); });
    schedule(v);
  }
  /** One paint of the run view `v` soon (lines come in bursts), while it is still the view shown. */
  function schedule(v = view) {
    if (!v || v.pending) return;
    v.pending = true;
    setTimeout(() => { v.pending = false; if (view === v) paintRun(v); }, 150);
  }
  /** Shows tab `id`, its address kept in the location (a link to it opens it). */
  function show(id) {
    view.tab = id;
    view.chosen = true;
    view.painted = "";
    history.replaceState(null, "", `#/${view.kind}/${encodeURIComponent(view.id)}/${id}`);
    return paintRun(view);
  }
  async function paintRun(view) {
    if (view.missing) return;
    const { m } = view;
    if (!view.chosen && m.director) view.tab = "director";
    const led = ledgerOf(m.job);
    const rec = led;
    const live = liveIn(view);
    view.head.replaceChildren(
      h("div", {},
        eyebrow(view.kind === "job" ? "Reel" : "Run", m.started ? when(m.started) : null, m.who ? `by ${whoMade(m.who)}` : null,
          m.ended ? `ended ${when(m.ended)}` : live ? h("span", { class: "hot" }, "live") : m.started ? "stopped without an end" : m.n ? "made before the event log" : "waiting for its first step"),
        h("h1", { class: "display" }, titleOf(m) || led?.title || view.id),
        h("div", { class: "meta" }, rec ? badge(...reelStatus(rec)) : null)));
    // (checkpoints that are the same once their countdowns are brought up to date stay: the choice the keyboard is on keeps its focus)
    const asks = [redCard(m), degradedCard(m), ...warnCards(m), live ? null : whatNow(rec, led), askCard(m, { live })].filter(Boolean);
    retime(view.asks, asks);
    if (view.asks.innerHTML !== asks.map((a) => a.outerHTML).join("")) view.asks.replaceChildren(...asks);
    TABS.forEach((t, i) => {
      const b = view.rail.children[i];
      b.setAttribute("aria-selected", String(view.tab === t.id));
      b.tabIndex = view.tab === t.id ? 0 : -1;
      b.lastChild.className = `dot s-${tabStatus(m, t)}`;
    });
    // (on a phone the rail scrolls: the tab shown is kept in sight)
    if (view.inSight !== view.tab) { view.inSight = view.tab; document.getElementById(`tab-${view.tab}`)?.scrollIntoView({ block: "nearest", inline: "nearest" }); }
    showStatus();
    const tab = TABS.find((t) => t.id === view.tab);
    // (a run that ends while it waits takes its checkpoint's editor away)
    // (the final tab's Post now and post pack come and go with the ledger, the posting switch and what holds a post)
    const sig = `${tab.id}|${live}|${signature(m, tab)}|${tab.id === "final" ? `${led?.status}|${state.post}|${led?.postNow}|${resuming.has(m.job)}` : ""}`;
    if (sig === view.painted) return;
    view.painted = sig;
    view.panel.setAttribute("aria-labelledby", `tab-${tab.id}`);
    const body = await RENDER[tab.id](m);
    if (view.painted === sig && view.m === m) { place(view.panel, [body].flat(Infinity).filter(Boolean)); replay(); }
  }

  /** A made reel's page opens on what it came to and what you can do about it, in plain words, with the way to it. */
  function whatNow(rec, led) {
    if (!rec) return null;
    const score = led?.score;
    const [text] = reelStatus(rec);
    const say = rec.heldBy && rec.status !== "posted" ? `Not posted: ${typeof score === "number" ? `the judge scored it ${score}/10, under the bar` : "the judge kept it back"}. It is a draft you own: Final has its download and the way to post it yourself; Making has the held report.`
      : ({ paused: pausedLine(rec), posted: "It is on Instagram.", rendered: state.post ? "Ready: press Post now on Final." : "Ready: posting is off, so post it yourself from Final (its film, cover and caption are there).",
        unconfirmed: "Instagram did not confirm the post: look at your account, then mark it on Final.", publish_failed: "The post failed: try Post now again on Final, or post it yourself.",
        failed: "It stopped before a reel was made: Steps shows where, and what the director made so far is kept in its job folder (Making shows it).", rejected: "Not posted.", skipped: "Skipped: no reel was made." })[rec.status] || "";
    const to = rec.status === "failed" ? "steps" : "final";
    return h("div", { class: "banner what-now", role: "status" }, h("p", {}, say || text),
      rec.status === "paused" ? resumeBtn(rec.job) : view.tab !== to && rec.status !== "posted" && rec.status !== "skipped" ? h("button", { type: "button", class: "btn sm", onclick: () => show(to) }, to === "final" ? "Open Final" : "Open Steps") : null);
  }

  // ---- the tabs ------------------------------------------------------------------------------------------
  const stepLine = (m, ids) => {
    const bad = ids.map((id) => m.steps[id]).find((s) => s?.status === "error");
    return bad ? h("div", { class: "banner bad", role: "alert" }, h("p", {}, badge("Failed", "bad"), ` ${bad.error}`)) : null;
  };

  /**
   * The founder's own read of this reel's script (BRD-15): recorded here (the browser's microphone) or sent as a file, kept
   * with the job as voice-own.<ext>; the next voice take uses it when it reads the script as written.
   */
  function ownRead(m) {
    if (state?.mode === "demo") return null;
    const status = h("p", { class: "muted small" }, [...m.files.keys()].some((f) => /^voice-own\./.test(f)) ? "Your read is kept with this reel." : "Read the script yourself: the next voice take uses your read instead of a narrator.");
    const send = async (blob, name) => {
      status.textContent = "Sending your read.";
      try {
        const r = await api(`/api/voice-own?${q({ job: m.job, name })}`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: blob });
        const got = await r.json();
        status.textContent = r.ok ? got.note : got.error || "Not kept.";
      } catch (e) { noAnswer(e, "Your read was not sent"); }
    };
    let rec = null;
    const record = h("button", { type: "button", class: "btn" }, "Record");
    record.addEventListener("click", async () => {
      if (rec) { rec.stop(); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        const parts = [];
        rec = new MediaRecorder(stream);
        rec.ondataavailable = (e) => parts.push(e.data);
        rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); rec = null; record.textContent = "Record"; send(new Blob(parts, { type: "audio/webm" }), "voice-own.webm"); };
        rec.start();
        record.textContent = "Stop";
        status.textContent = "Recording: read the script as written, then Stop.";
      } catch (e) { status.textContent = `No microphone: ${e.message}`; }
    });
    const file = h("input", { type: "file", accept: "audio/*", "aria-label": "Send your read" });
    file.addEventListener("change", () => { const f = file.files[0]; if (f) send(f, f.name); file.value = ""; });
    return h("div", { class: "own-read" }, h("h3", {}, "Your read"), status, h("div", { class: "brand-send" }, record, file));
  }

  /**
   * A job's ask.md (lib/campaign.js askOf) as the owner reads it, in two chunks: what they asked for, then what the system picked where
   * they gave nothing, each with why. The lines that tell the agent how to rank them are left out; the form's name is the New reel's.
   */
  function askBody(text) {
    const [own, picked] = String(text).split(/^# The system's pick\s*$/m);
    const blocks = (t) => t.replace(/^# .*$/m, "").trim().split(/\n{2,}/).slice(1).map((b) => (b.startsWith("- ") ? h("ul", { class: "small" }, b.split("\n").map((l) => h("li", {}, l.replace(/^- (Form: )(\S+)/, (_, k, f) => `${k}${FORM_NAME[f] || f}`)))) : h("p", {}, b)));
    return [h("h3", {}, "What you asked for"), blocks(own), picked ? [h("h3", {}, "What the system picked, and why"), blocks(picked)] : null];
  }

  // ---- the live board: a director's film as it is made, what it works on, its storyboard and its words beside your
  // notes; one board a job, kept across paints so a note being written and the feed's scroll survive them
  const boards = new Map(), askOpen = new Set();
  const LIVE_MS = 3000;
  const NOTE_HINT = "The director reads it at its next step, in seconds, and a builder on that beat at its own; a render running finishes first. Ctrl+Enter sends.";
  /** A tool line in plain words: the verb a factory command ran, the helper sent, the file read or written. */
  const toolWord = (text) => {
    const [, name = "", what = text] = /^(\w+): ?([^]*)$/.exec(text) || [];
    const verb = /run\.js\s+-*([\w-]+)(?:\s+(film|look|record|recipe|card|board|house|concepts|treatment)\b)?/.exec(what);
    if (verb) return verb[2] ? `${verb[1]} ${verb[2]}` : verb[1];
    if (name === "Agent" || name === "Task") return what.split(":")[0] || "a helper";
    if (name === "Read") return `read ${what.split(/[\\/]/).pop()}`;
    if (name === "Write" || name === "Edit") return `wrote ${what.split(/[\\/]/).pop()}`;
    return name.toLowerCase() || "worked";
  };
  function liveBoard(m) {
    if (boards.has(m.job)) { const kept = boards.get(m.job); kept.refresh(); return kept.el; }
    const b = { got: null, sigs: {}, pinned: null, thumbs: new Map(), timer: 0, fed: false };
    const steps = h("ol", { class: "live-steps", "aria-label": "The film's steps" });
    const stage = h("figure", { class: "stage" });
    const desk = h("div", { class: "desk" });
    const strip = h("ol", { class: "beat-strip", "aria-label": "The storyboard" });
    const feed = h("ol", { class: "feed", "aria-label": "The director's words and your notes" });
    const text = h("textarea", { rows: "2", maxlength: "2000", placeholder: "Tell the director: a change, a doubt, a picture to use…", "aria-label": "Your note to the director", "aria-describedby": `note-hint-${m.job}` });
    const beat = h("select", { class: "beat-pick", "aria-label": "What the note is about" }, h("option", { value: "" }, "The whole film"));
    const send = h("button", { type: "submit", class: "btn primary sm" }, "Send");
    const hint = h("p", { class: "hint", id: `note-hint-${m.job}` }, NOTE_HINT);
    const composer = h("form", { class: "composer", onsubmit: (ev) => { ev.preventDefault(); note(); } }, text, h("div", { class: "composer-row" }, beat, send), hint);
    text.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); note(); } });
    b.el = h("div", { class: "live" }, steps,
      h("div", { class: "live-grid" },
        h("div", { class: "live-main" },
          h("div", { class: "stage-row" }, stage, h("section", { class: "desk-box", "aria-label": "What the director brought in and made, newest first" }, h("h3", {}, "On the desk"), desk)),
          h("section", { class: "board-box" }, h("h3", {}, "Storyboard"), strip)),
        h("aside", { class: "live-side", "aria-label": "The director and you" }, h("h3", {}, "The director"), feed, composer)));
    boards.set(m.job, b);
    const live = () => Boolean(view && view.m?.job === m.job && liveIn(view));

    async function note() {
      const said = text.value.trim();
      if (!said || b.sending || b.got?.noteRefused) return;
      b.sending = send.disabled = true;
      try {
        const r = await post("/api/director-note", { job: m.job, text: said, ...(beat.value ? { beat: beat.value } : {}) });
        const got = await r.json().catch(() => ({}));
        if (!r.ok) { toast(got.error || "Your note was not sent.", "bad"); return; }
        text.value = "";
        beat.value = "";
        await refresh();
      } catch (e) { noAnswer(e, "Your note was not sent"); } finally { b.sending = false; send.disabled = Boolean(b.got?.noteRefused); }
    }
    // (a thumb is made once a group: a poll never fetches its picture again)
    const thumb = (item, group) => {
      const k = `${group}\n${item.path}`, said = item.what || item.label;
      // (its words follow the piece: what it is can arrive after its picture)
      if (b.thumbs.has(k)) { const kept = b.thumbs.get(k); kept.title = said; kept.setAttribute("aria-label", `Show ${said}`); return kept; }
      const pic = item.kind === "video" ? h("video", { playsinline: "", preload: "metadata", "aria-hidden": "true" }) : jobImg(m, item.path, "");
      // (the attribute does not mute an element made by script: the property does)
      if (item.kind === "video") pic.muted = true;
      if (item.kind === "video") signed({ job: m.job, path: item.path }).then((u) => { if (u) pic.src = `${u}#t=0.5`; });
      const el = h("button", { type: "button", class: `thumb-btn${item.kind === "video" ? " is-video" : ""}`, title: said, "aria-label": `Show ${said}`, onclick: () => { b.pinned = b.pinned === item.path ? null : item.path; paint(); } }, pic);
      b.thumbs.set(k, el);
      return el;
    };
    const changed = (k, v) => { const s = JSON.stringify(v); if (b.sigs[k] === s) return false; b.sigs[k] = s; return true; };

    function paint() {
      const got = b.got;
      if (!got) return;
      // (each step's time: the director's measured work on it, else what it takes in your finished reels; once timed by the run)
      const P = progressOf(m.job, live()), took = (s) => (P?.phases[s.id] ? mins(P.phases[s.id]) : s.state === "next" && P?.estimate.phases[s.id] ? `~${mins(P.estimate.phases[s.id].mid * 60000)}` : "");
      if (changed("steps", [got.step, P?.phases, P?.estimate.phases])) steps.replaceChildren(...(got.step?.steps || []).map((s, i) => h("li", { class: `st-${s.state}`, "aria-current": s.state === "now" ? "step" : null }, h("span", { class: "n", "aria-hidden": "true" }, s.state === "done" ? "✓" : String(i + 1)), h("span", {}, s.title), took(s) ? h("span", { class: "muted small" }, ` ${took(s)}`) : null)));
      // (the stage: the picture you picked, else the film once made, else the newest thing on the desk)
      const recent = got.recent || [];
      if (b.pinned && !recent.some((x) => x.path === b.pinned)) b.pinned = null;
      const pick = recent.find((x) => x.path === b.pinned) || (got.film ? { path: got.film.path, kind: "video", label: "the film", film: true, at: got.film.at } : recent[0]);
      if (changed("stage", [pick?.path, pick?.at, pick?.what, pick?.beats, b.pinned, live()])) {
        const body = !pick ? h("div", { class: "stage-empty" }, h("p", {}, live() ? "The director is reading the brief and the channel. What it brings in and makes shows here." : "Nothing was brought in or made in this reel."))
          : pick.kind === "video" ? h("video", { controls: "", playsinline: "", preload: "metadata", "aria-label": pick.label })
            : jobImg(m, pick.path, pick.label);
        if (pick?.kind === "video") body.muted = !pick.film;
        if (pick?.kind === "video") signed({ job: m.job, path: pick.path }).then((u) => { if (u) body.src = u; });
        const what = pick?.what || pick?.label.split("/").pop() || "", said = `${pick?.beats?.length && !what.startsWith("beat ") ? `${pick.beats.join(", ")} · ` : ""}${what}`;
        stage.replaceChildren(body, pick ? h("figcaption", {}, h("span", { class: "tag" }, b.pinned ? "You picked" : pick.film ? "The film" : "Newest"), h("span", { class: "what", title: pick.label }, said),
          b.pinned ? h("button", { type: "button", class: "btn ghost sm", onclick: () => { b.pinned = null; paint(); } }, "Back to newest") : null) : null);
      }
      const board = got.storyboard || [];
      // (the desk by beat, in the storyboard's order, then what no beat's brief names yet; a piece two beats share shows in each)
      if (changed("desk", [recent.map((x) => [x.path, x.beats, x.what]), board.map((x) => [x.id, x.what]), b.pinned])) {
        const groups = [...board.map((x) => [x.id, x.what ? `${x.id}: ${x.what}` : x.id, recent.filter((r) => r.beats?.includes(x.id))]), ["", "Not in a beat yet", recent.filter((r) => !r.beats?.length)]].filter(([, , items]) => items.length);
        const used = new Set();
        const tile = (x, group) => { used.add(`${group}\n${x.path}`); const t = thumb(x, group); t.classList.toggle("on", x.path === b.pinned); return t; };
        desk.replaceChildren(...(recent.length ? groups.flatMap(([id, name, items]) => [h("h4", { class: "desk-group", title: name }, name), ...items.map((x) => tile(x, id))]) : [empty("Nothing on the desk yet.")]));
        // (a piece off the desk lets its thumb go)
        for (const k of [...b.thumbs.keys()]) if (!used.has(k)) b.thumbs.delete(k);
      }
      // (the note's beat list only when its beats change: a list open mid-pick stays open through a build)
      if (changed("beats", board.map((x) => [x.id, x.what]))) {
        const kept = beat.value;
        beat.replaceChildren(h("option", { value: "" }, "The whole film"), ...board.map((x) => h("option", { value: x.id }, x.what ? `${x.id}: ${x.what.slice(0, 48)}` : x.id)));
        beat.value = board.some((x) => x.id === kept) ? kept : "";
      }
      if (changed("board", board)) {
        const STATUS = { built: ["Built", "ok"], building: ["Building", "run"], planned: ["Briefed", "plain"], script: ["In the script", "plain"] };
        strip.replaceChildren(...(board.length ? board.map((x) => h("li", { class: `beat st-${x.status || "planned"}` },
          h("div", { class: "beat-pic" }, x.still ? jobImg(m, x.still, `Beat ${x.id}`) : h("p", {}, x.words || x.onScreen || x.what || x.id)),
          h("div", { class: "beat-meta" }, h("b", {}, x.id), Number.isFinite(x.from) && Number.isFinite(x.to) ? h("span", { class: "time" }, `${x.from.toFixed(1)}–${x.to.toFixed(1)} s`) : null, badge(...(STATUS[x.status] || STATUS.planned))),
          x.what || x.brief ? h("p", { class: "beat-what" }, x.what || x.brief) : null,
          h("button", { type: "button", class: "btn ghost sm", "aria-label": `Note on beat ${x.id}`, onclick: () => { beat.value = x.id; text.focus(); } }, "Note on this beat"))) : [h("li", { class: "beat-none" }, empty("The storyboard shows here once the script is written."))]));
      }
      if (changed("feed", [got.lines?.length, got.lines?.at(-1), got.notes, live()])) paintFeed(got);
      const why = got.noteRefused || "";
      text.disabled = Boolean(why);
      send.disabled = Boolean(why) || Boolean(b.sending);
      hint.textContent = why ? sentence(why) : NOTE_HINT;
    }
    function paintFeed(got) {
      const near = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
      // (a row you opened stays open through the polls)
      const open = new Set([...feed.querySelectorAll("details[open]")].map((d) => d.dataset.key));
      const items = [];
      let run = null;
      // (the director's tool calls between two of its lines fold into one row: what it did, in words, the calls inside)
      const flush = () => {
        if (!run) return;
        const key = String(run[0].off ?? run[0].text);
        items.push(h("li", { class: "f-tool" }, h("details", { "data-key": key, open: open.has(key) }, h("summary", {}, [...new Set(run.filter((l) => l.kind === "tool").map((l) => toolWord(l.text)))].slice(0, 5).join(" · ") + (run.length > 1 ? ` (${run.length} steps${run.some((l) => l.kind === "error") ? ", one went wrong and it went on" : ""})` : "")), h("ol", {}, run.map((l) => h("li", { class: l.kind === "error" ? "bad-text" : null }, h("code", {}, l.text)))))));
        run = null;
      };
      // (a note it read sits where it read it in its stream; one waiting, at the end)
      const notes = [...(got.notes || [])].sort((a, z) => (a.delivered && Number.isFinite(a.streamAt) ? a.streamAt : Infinity) - (z.delivered && Number.isFinite(z.streamAt) ? z.streamAt : Infinity) || String(a.at).localeCompare(String(z.at)));
      const noteEl = (n) => h("li", { class: "f-you" }, h("div", { class: "bubble" }, n.beat ? h("span", { class: "chip" }, n.beat) : null, h("span", {}, n.text)), h("span", { class: "seen" }, n.readBy?.length ? `Read by ${n.readBy.map((x) => (x === "director" ? "the director" : `the ${x}`)).join(", ")}${n.delivered ? "" : "; the director reads it at its next step"}` : "Waiting for the director's next step"));
      let ni = 0;
      const due = (l) => ni < notes.length && notes[ni].delivered && Number.isFinite(notes[ni].streamAt) && notes[ni].streamAt <= l.off;
      for (const l of got.lines || []) {
        while (Number.isFinite(l.off) && due(l)) { flush(); items.push(noteEl(notes[ni++])); }
        // (a tool call that failed is the director's own business: it goes in the fold, the director goes on)
        if (l.kind === "tool" || l.kind === "error") { (run ||= []).push(l); continue; }
        flush();
        items.push(h("li", { class: `f-${l.kind}` }, h("p", {}, l.text.replace(/\*\*|__|`/g, ""))));
      }
      flush();
      while (ni < notes.length) items.push(noteEl(notes[ni++]));
      feed.replaceChildren(...(items.length ? items : [h("li", { class: "f-wait" }, empty(live() ? "The session is starting." : "No director session in this reel."))]));
      if (near || !b.fed) feed.scrollTop = feed.scrollHeight;
      b.fed = true;
    }
    async function refresh() {
      try { b.got = await getJson(`/api/director?${q({ job: m.job })}`); paint(); } catch { /* the next poll tries again */ }
    }
    b.refresh = refresh;
    refresh();
    b.timer = setInterval(() => {
      if (!b.el.isConnected && !(view && view.m?.job === m.job)) { clearInterval(b.timer); boards.delete(m.job); return; }
      if (live() && !document.hidden && b.el.isConnected) refresh();
    }, LIVE_MS);
    return b.el;
  }

  const RENDER = {
    // (the run at a glance: its film, its figures and its steps, a bento of unequal tiles)
    steps: (m) => [!m.started && m.n ? h("div", { class: "banner" }, h("p", { class: "muted" }, "Made before the event log: its steps were not timed. Each part shows what its folder holds.")) : null,
      h("div", { class: "bento run-bento" }, filmTile(m), runTiles(m, liveIn(view)), h("section", { class: "tile tile-steps", "aria-label": "The steps" }, timeline(m, progressOf(m.job, liveIn(view))))), measuredCard(m), scoreCard(m)],
    // (a director session's job: the live board, then the ask, the judge's verdict and the scores)
    async director(m) {
      const got = m.job ? await getJson(`/api/director?${q({ job: m.job })}`).catch(() => null) : null;
      if (!got) return [card(null, empty("No director session in this reel."))];
      const v = got.verdict;
      const causes = (v?.root_causes || []).filter((x) => x?.cause);
      return [
        liveBoard(m),
        // (ask.md: the owner's own words, then what the system picked where they gave nothing, each with why)
        // (opened, it stays open through the tab's paints)
        got.ask ? h("details", { class: "card", open: askOpen.has(m.job), ontoggle: (ev) => (ev.target.open ? askOpen.add(m.job) : askOpen.delete(m.job)) }, h("summary", {}, h("h2", {}, "The ask")), askBody(got.ask)) : null,
        v ? h("section", { class: "card" }, h("div", { class: "card-head" }, h("h2", {}, "The judge"), v.pass === undefined ? null : badge(v.pass ? "Passed" : "Below the bar", v.pass ? "ok" : "warn")),
          h("p", { class: "muted small" }, `Overall ${v.overall ?? "not scored"}, AI look ${v.ai_look ?? "not scored"}.`),
          (v?.why || []).length ? h("ul", { class: "small" }, v.why.map((x) => h("li", {}, x))) : null,
          causes.length ? h("ol", { class: "notes" }, causes.map((x) => h("li", {}, x.beat ? h("b", {}, `${x.beat}: `) : null, x.cause, x.fix ? ` Fix: ${x.fix}` : ""))) : null) : null,
        (() => {
          const sc = got.storyScore, lk = got.look, rt = got.rating;
          const rows = [
            sc ? ["Story score (before the film)", Object.entries(sc).map(([k, x]) => `${k} ${x}`).join(", ")] : null,
            lk ? ["Look review", `${lk.overall}/10 (round ${lk.round})${lk.panel ? ` ${lk.panel}` : ""}`] : null,
            v ? ["Film judge", `overall ${v.overall ?? "not scored"}, AI look ${v.ai_look ?? "not scored"}`] : null,
            rt ? ["Your rating", `story ${rt.story}, picture ${rt.picture}`] : null,
            typeof got.cost === "number" ? ["Cost of the run", `$${got.cost.toFixed(2)}`] : null,
          ].filter(Boolean);
          return rows.length ? card("Scores", kv(rows)) : null;
        })(),
      ];
    },
    async sound(m) {
      const [voice, music, voiceUrl] = [await fileOf(m, "voice.json"), await fileOf(m, "music.json"), await media(m, m.files.has("voice.wav") ? "voice.wav" : null)];
      return [h("div", { class: "cols" },
        card("Voice",
          voiceUrl ? h("audio", { controls: true, preload: "metadata", src: voiceUrl, "aria-label": "The narration" }) : null,
          voice ? kv([["Narrator", voice.voice ? voice.voice[0].toUpperCase() + voice.voice.slice(1) : ""], ["Read by", PROVIDER_NAME[voice.provider] || voice.provider], ["Length", voice.seconds ? `${Number(voice.seconds).toFixed(1)} s` : ""],
            ["Taken from", voice.comp ? voice.comp.map((c) => `lines ${c.lines[0]}-${c.lines[c.lines.length - 1]} from take ${c.take}`).join("; ") : ""],
            ["How much it moves", voice.read ? `${voice.read.film.pitchRange} semitones${voice.read.band ? ` (gold narrators ${voice.read.band.pitchRange.p25}-${voice.read.band.pitchRange.p75})` : ""}` : ""],
            ["How fast it speaks", voice.read ? `${voice.read.film.rate} words a second, ${voice.read.film.rateSpread} spread between lines, longest pause ${voice.read.film.longestGap} s` : ""],
            ["Sounds flat", voice.read?.film.flat ? voice.read.film.why.join("; ") : ""]]) : null,
          ownRead(m),
          voice?.script ? [h("h3", {}, "Script"), h("pre", { class: "text" }, voice.script)] : null,
          !voice ? empty("No narration yet.") : null),
        card("Music", music ? kv([["Track", [music.title, music.artist].filter(Boolean).join(" by ")], ["Mood", music.mood], ["From", music.start != null ? `${Number(music.start).toFixed(1)} s into the track` : ""], ["Tempo", music.bpm ? `${Math.round(music.bpm)} bpm` : ""], ["Drop", music.dropAt != null ? `at ${Number(music.dropAt).toFixed(1)} s` : ""]]) : empty(m.files.has("reel.mp4") ? "No library track fit: the synthesised bed plays." : "No music chosen yet.")))];
    },
    async mix(m) {
      const [reel, cover, caption, sound, credits] = [await media(m, m.files.has("reel.mp4") ? "reel.mp4" : null), await media(m, m.files.has("cover.jpg") ? "cover.jpg" : null), await fileOf(m, "caption.txt", "text"), await fileOf(m, "sound.json"), await fileOf(m, "credits.txt", "text")];
      if (!reel && !caption) return [card(null, empty("No reel mixed yet."))];
      return [h("div", { class: "film" },
        h("div", {}, reel ? h("video", { controls: true, preload: "metadata", playsinline: true, src: reel, "aria-label": "The mixed reel" }) : empty("The reel is no longer kept.")),
        h("div", { class: "stack" }, caption ? card("Caption", h("pre", { class: "text" }, caption)) : null,
          // (the whole credits, kept with the job; the caption carries the ones the post owes)
          credits ? card("Credits", h("pre", { class: "text" }, credits)) : null,
          cover ? card("Cover", h("img", { class: "cover", src: cover, alt: "The reel's cover" })) : null,
          sound ? card("Sound", kv([["Captions", sound.captions], ["Left out", (sound.degraded || []).join("; ") || "nothing"]])) : null))];
    },
    async final(m) {
      const rec = ledgerOf(m.job);
      const post = m.steps.post;
      return [stepLine(m, ["C4", "post"]),
        h("div", { class: "cols" },
          card("Recorded", rec ? kv([["Reel", rec.id], ["Status", badge(...reelStatus(rec))], ["Why", rec.reason], ["Parked", rec.parked]]) : empty("Not recorded yet.")),
          card("Post", post.said ? h("p", {}, post.said) : null,
            post.waits.map((w) => h("p", {}, badge("Waiting", "warn"), ` ${w.why}`)),
            post.done ? h("p", {}, post.done.shared ? badge("Posted", "ok") : post.done.dry ? badge("Dry run", "plain") : badge("Not posted", "plain")) : null,
            post.error ? h("p", {}, badge("Failed", "bad"), ` ${post.error}`) : null,
            !post.said && !post.waits.length && !post.done && !post.error ? empty("Not at the post yet.") : null)),
        resumeCard(m, rec),
        postNowCard(m, ledgerOf(m.job)),
        rec && m.files.has("reel.mp4") ? await downloadCard(m, rec) : null,
        packable(rec) && m.files.has("reel.mp4") ? await postPack(m, rec) : null,
        rec && m.files.has("reel.mp4") ? await reviewCard(m) : null,
        rec && m.files.has("reel.mp4") ? await ratingCard(m) : null];
    },
  };


  // ---- your rating of the reel (lib/ratings.js): the story and the picture, each 0-10 in half points with a line, and the
  // classes of the bar it failed; kept as data beside the reel (the judges' anchors, the autopost rule), only for a finished reel
  async function ratingCard(m) {
    if (!m.job || state?.mode === "demo") return null;
    let got;
    try { got = await getJson(`/api/rating?${q({ job: m.job })}`); } catch { return null; }
    const picked = new Set(got.rating?.classes || []);
    const part = (key, name, hint) => {
      const score = h("select", { "aria-label": `Your ${name} score, 0 to 10` }, h("option", { value: "" }, `Rate the ${name}`), ...Array.from({ length: 21 }, (_, i) => h("option", { value: String(i / 2) }, `${i / 2} / 10`)));
      const line = h("input", { type: "text", maxlength: "300", placeholder: hint, "aria-label": `Your note on the ${name} (optional)` });
      if (got.rating) { score.value = String(got.rating[key]); line.value = got.rating[`${key}Line`] || ""; }
      return { score, line, name };
    };
    const parts = { story: part("story", "story", "In a line: what would make the story an 8"), picture: part("picture", "picture", "In a line: what would make the picture an 8") };
    const chips = got.classes.map((c) => {
      const b = h("button", { type: "button", class: `btn sm${picked.has(c.id) ? " primary" : ""}`, "aria-pressed": String(picked.has(c.id)), onclick: () => {
        picked.has(c.id) ? picked.delete(c.id) : picked.add(c.id);
        b.classList.toggle("primary", picked.has(c.id));
        b.setAttribute("aria-pressed", String(picked.has(c.id)));
      } }, c.title);
      return b;
    });
    const save = async () => {
      const unrated = Object.values(parts).find((p) => p.score.value === "");
      if (unrated) { toast(`Rate the ${unrated.name} from 0 to 10 first.`, "warn"); return; }
      try {
        const r = await post("/api/rating", { job: m.job, story: Number(parts.story.score.value), picture: Number(parts.picture.score.value), storyLine: parts.story.line.value, pictureLine: parts.picture.line.value, classes: [...picked] });
        toast(r.ok ? "Your rating is saved on this machine." : (await r.json()).error || "Not saved", r.ok ? "ok" : "bad");
      } catch (e) { noAnswer(e, "Not saved"); }
    };
    return card("Your rating", h("p", { class: "muted small" }, "How good is this reel, its story and its picture? Tap what is wrong with the picture. It is saved on this machine: the judges learn from it, and Autopilot posts by itself only after you rate a reel 7 or more on both."),
      ...Object.values(parts).flatMap((p) => [h("div", { class: "choices" }, p.score), fieldRow(`Your note on the ${p.name}`, p.line, "Optional")]),
      h("div", { class: "choices" }, chips),
      h("div", { class: "choices" }, h("button", { type: "button", class: "btn primary", onclick: save }, "Save my rating")));
  }

  // ---- share for review (STD-12a): a finished film as a zip pack for the named people who must see it,
  // which you send; their notes and decisions come back, attributed, and the checkpoint waits for the ones you
  // mark required
  const reviewDrafts = {};
  async function reviewCard(m) {
    const checkpoint = "film";
    if (!m.job || state?.mode === "demo") return null;
    let got;
    try { got = await getJson(`/api/review?${q({ job: m.job })}`); } catch { return null; }
    const st = got.state && got.state.checkpoint === checkpoint ? got.state : null;
    const problem = h("p", { class: "small bad-text", role: "alert" });
    const call = async (body, said) => {
      try {
        const r = await post("/api/review", { job: m.job, ...body });
        const j = await r.json();
        if (!r.ok) { problem.textContent = j.error || "Not done"; return; }
        problem.textContent = "";
        toast(said);
      } catch (e) { noAnswer(e, "Not done"); }
      tick();
    };
    const mark = (r) => (r.decision === "approve" ? badge("Approved", "ok") : r.decision === "changes" ? badge("Changes needed", "warn") : badge("No decision", "plain"));
    const shown = st ? [
      h("p", {}, st.ok && st.reviewers.some((r) => r.required) ? badge("All required reviewers approved", "ok") : st.missing.length ? badge(`Waiting for ${st.missing.join(", ")}`, "warn") : badge("No one is required", "plain"),
        ` Shared ${when(st.at)}.`),
      h("ul", { class: "small" }, st.reviewers.map((r) => h("li", {}, `${r.name}, ${r.role}${r.required ? " (required)" : ""} `, mark(r)))),
      st.notes?.length ? h("ul", { class: "small" }, st.notes.map((n) => h("li", {}, `${n.by}${n.role ? `, ${n.role}` : ""}${n.at !== null ? ` at ${n.at} s` : ""}: ${n.text}`))) : null,
      h("div", { class: "choices" },
        st.zip ? h("a", { class: "btn sm", href: await media(m, st.zip), download: `review-${checkpoint}.zip` }, "Download the zip") : null,
        h("button", { type: "button", class: "btn ghost sm danger", onclick: () => call({ action: "withdraw" }, "The pack is withdrawn.") }, "Withdraw the pack")),
      h("label", { class: "small" }, "A notes file a reviewer sent back (from the zip's page): ", h("input", { type: "file", accept: ".json,application/json", "aria-label": "A reviewer's notes file", onchange: async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try { await call({ action: "import", file: JSON.parse(await f.text()) }, "Their notes are taken in."); } catch { problem.textContent = "That is not a notes file."; }
        e.target.value = "";
      } }))] : null;

    // the form: one row a reviewer, kept across the paints the live log makes
    const dr = (reviewDrafts[`${m.job}:${checkpoint}`] ||= { rows: [{ name: "", role: "", required: true }], note: "" });
    const rowsEl = h("div", { class: "stack" });
    const paintRows = () => rowsEl.replaceChildren(...dr.rows.map((r, i) => h("div", { class: "choices" },
      h("input", { type: "text", maxlength: "60", placeholder: "Name", "aria-label": `Reviewer ${i + 1}'s name`, value: r.name, oninput: (e) => { r.name = e.target.value; } }),
      h("input", { type: "text", maxlength: "40", placeholder: "Role (founder, legal, design)", "aria-label": `Reviewer ${i + 1}'s role`, value: r.role, oninput: (e) => { r.role = e.target.value; } }),
      h("label", { class: "small" }, h("input", { type: "checkbox", checked: r.required ? "" : null, onchange: (e) => { r.required = e.target.checked; } }), " Must approve"),
      dr.rows.length > 1 ? h("button", { type: "button", class: "btn ghost sm", "aria-label": `Remove reviewer ${i + 1}`, onclick: () => { dr.rows.splice(i, 1); paintRows(); } }, "Remove") : null)));
    paintRows();
    const note = h("textarea", { rows: "2", maxlength: "600", "aria-label": "A word to the reviewers", placeholder: "A word to the reviewers (what to look at)", oninput: (e) => { dr.note = e.target.value; } });
    note.value = dr.note;
    const go = () => call({ action: "share", checkpoint, title: `${titleOf(m) || m.job}: the film`, note: dr.note, reviewers: dr.rows }, "The zip is made: send it, and import the notes file they send back.");
    return card("Share for review",
      h("p", { class: "muted small" }, `Show the film to the people who must see it, without giving them the studio: each named reviewer gets a zip whose page plays the film and saves their notes and decision as a file they send back. Their notes come back into the film's notes with their names, and the sign-off waits for the ones you mark as required (you can always go on without them). The pack holds light copies only: never the master, your files or any key.`),
      shown,
      h("details", { open: st ? null : "" }, h("summary", {}, st ? "Share it again, with other reviewers" : "Name the reviewers"),
        rowsEl, h("div", { class: "choices" }, dr.rows.length < 8 ? h("button", { type: "button", class: "btn sm", onclick: () => { dr.rows.push({ name: "", role: "", required: false }); paintRows(); } }, "Add a reviewer") : null),
        note,
        h("div", { class: "choices" }, h("button", { type: "button", class: "btn primary", onclick: go }, "Share for review"))),
      problem);
  }

  // ---- Resume: a paused film (stopped, or paused by a plan window nearly used up) goes on from its job's files in a fresh
  // director session; one the window paused goes on by itself when the window resets
  // (a reel resumed stays "Resuming…" until the ledger no longer says paused: a second Resume while the factory is busy would queue it twice)
  const resuming = new Set();
  const pausedLine = (rec) => `${sentence(rec.reason || "Stopped")} Everything made so far is kept.${rec.pausedBy === "window" && rec.resumeAt ? ` It goes on by itself at ${when(rec.resumeAt)}, when the plan window resets.` : ""}`;
  /** A paused reel's Resume now, wherever it is offered (Home, the reel's top line, its Final tab); `problem`: where a refusal is said, else a toast. */
  function resumeBtn(job, problem = null) {
    const btn = h("button", { type: "button", class: "btn primary" }, "Resume now");
    const show = () => { btn.disabled = resuming.has(job); btn.textContent = btn.disabled ? "Resuming…" : "Resume now"; };
    btn.addEventListener("click", async () => {
      resuming.add(job);
      show();
      try {
        const r = await post("/api/resume", { job });
        const j = await r.json();
        if (!r.ok) { resuming.delete(job); if (problem) problem.textContent = j.error || "Not resumed"; else toast(j.error || "Not resumed", "bad"); return; }
        toast(j.queued ? `Queued: it goes on once the factory is free (${j.why}).` : "Resumed: the director goes on from where it stopped.");
        tick();
      } catch (e) { resuming.delete(job); noAnswer(e, "Not resumed"); } finally { show(); }
    });
    show();
    return btn;
  }
  function resumeCard(m, rec) {
    if (rec?.status !== "paused" || state?.mode === "demo") return null;
    const problem = h("p", { class: "small bad-text", role: "alert" });
    return card("Paused", h("p", {}, pausedLine(rec)), problem, h("div", { class: "choices" }, resumeBtn(m.job, problem)));
  }

  // ---- Post now: a reel ready to post is posted now, through the same publishNow and every gate it keeps; the server
  // says why it cannot be (rec.postNow: held, under the bar, waiting for sign-off, posting off, the cap, the spacing)
  function postNowCard(m, rec) {
    if (!rec || !["rendered", "rejected", "publish_failed", "unconfirmed"].includes(rec.status)) return null;
    const why = rec.postNow ?? "";
    const problem = h("p", { class: "small bad-text", role: "alert" });
    const go = async () => {
      btn.disabled = true;
      btn.textContent = "Posting…";
      try {
        const r = await post("/api/post", { job: m.job });
        if (!r.ok) { problem.textContent = (await r.json()).error || "Not posted"; btn.disabled = false; btn.textContent = "Post now"; return; }
        toast("Posting: Claude in Chrome posts it on your Chrome now, a few minutes. The reel's status says when it is live.");
        tick();
      } catch (e) { btn.disabled = false; btn.textContent = "Post now"; noAnswer(e, "Not posted"); }
    };
    const reason = h("p", { class: "muted", id: "post-now-why" }, why ? `Not now: ${why}.` : "Ready: it posts now through Claude in Chrome, within the daily cap, the spacing and the posting hours, once.");
    const btn = h("button", { type: "button", class: "btn primary", disabled: !!why, "aria-describedby": "post-now-why", onclick: go }, "Post now");
    return card("Post now", reason, problem, h("div", { class: "choices" }, btn));
  }

  // ---- what a kept reel hands over (STU-3, STU-4): the film, the film without burned captions, the cover, the caption, the
  // captions as .srt and .vtt, the stems as mixed and the project; a held reel is a draft you own
  const HELD = { "send-judge": (score) => `the judge scored it ${typeof score === "number" ? `${score}/10` : "under the bar"}`, judge: (score) => `the judge scored it ${typeof score === "number" ? `${score}/10` : "under the bar"}`, owner: () => "it waits for your OK" };
  async function downloadCard(m, rec) {
    if (!m.job || state?.mode === "demo") return null;
    let got;
    try { got = await getJson(`/api/downloads?${q({ job: m.job })}`); } catch { return null; }
    if (!got.files?.length) return null;
    const name = String(rec?.id || m.job).replace(/[^\w.-]+/g, "-");
    const links = await Promise.all(got.files.map(async (f) => h("a", { class: "btn", href: await media(m, f.file), download: `${name}-${f.file.replace(/\//g, "-")}` }, f.label)));
    const project = got.project ? h("button", { type: "button", class: "btn", onclick: async () => {
      try {
        const r = await post("/api/project", { job: m.job });
        const j = await r.json();
        toast(r.ok ? `The project is made${j.left?.length ? `: ${j.left.length} large file${j.left.length === 1 ? "" : "s"} left out over the size cap, listed in its README` : ""}.` : j.error || "Not made", r.ok ? "ok" : "bad");
      } catch (e) { noAnswer(e, "Not made"); }
      tick();
    } }, "Make the project file") : null;
    const del = h("button", { type: "button", class: "btn ghost sm danger", onclick: async () => {
      if (!(await dialog({ title: "Delete this job?", body: "Its film, its footage, its notes and its project are deleted from this computer for good. Nothing live is touched.", confirm: "Delete it", danger: true }))) return;
      try {
        const r = await post("/api/job/delete", { job: m.job });
        if (!r.ok) return toast((await r.json()).error || "Not deleted", "bad");
        toast("Deleted.");
        location.hash = "#/";
      } catch (e) { noAnswer(e, "Not deleted"); }
    } }, "Delete this job");
    return card("Download",
      got.held ? h("p", {}, badge("Held, not posted", "warn"), ` ${(HELD[got.held.by] || (() => "it was kept back"))(got.held.score)}. It is a draft you own: download it, or post it yourself.`) : null,
      h("p", { class: "muted small" }, "Everything below is yours. The project is the film's code, plans, narration, music and material: change a price or a line and it is a re-render, here or in any editor."),
      h("div", { class: "choices" }, links), h("div", { class: "choices" }, project, del));
  }

  // ---- the reel with everything the automatic post would use, to post it yourself, and "I posted it" (posting off,
  // or as the fallback while it is on)
  const packable = (rec) => ["rendered", "rejected", "publish_failed"].includes(rec?.status) && !["waiting", "sent back"].includes(rec?.approval);
  async function postPack(m, rec) {
    const [reel, cover, caption, music, cc0, voice] = [await media(m, "reel.mp4"), await media(m, m.files.has("cover.jpg") ? "cover.jpg" : null), await fileOf(m, "caption.txt", "text"), await fileOf(m, "music.json"), await media(m, m.files.has("reel.cc0.mp4") ? "reel.cc0.mp4" : null), await fileOf(m, "voice.json").catch(() => ({}))];
    // (lib/checkpoints.js aiLabelFor: the switch, or a voice read by neither the brand nor its speaker on camera)
    const aiLabel = state.aiLabel !== false || (voice && !["own", "speaker"].includes(voice.provider));
    // (cut to an Instagram track, lib/music.js: the film without its CC0 bed goes up, and the track is added in Instagram)
    const track = music?.instagram && m.files.has("reel.nobed.mp4") ? music : null;
    // (a business account's reel, lib/agentFinish.js: its film without the bed, for a track of Instagram's commercial library)
    const library = !track && music && m.files.has("reel.nobed.mp4") ? music : null;
    const bare = track || library ? await media(m, "reel.nobed.mp4") : null;
    const at = track ? `${Math.floor(track.start / 60)}:${String(Math.floor(track.start % 60)).padStart(2, "0")}` : "";
    const name = String(rec.id || m.job).replace(/[^\w.-]+/g, "-");
    const copy = (text, what) => async () => {
      try { await navigator.clipboard.writeText(text || ""); toast(`${what} is copied.`); } catch { toast("It could not be copied: select it and copy it.", "warn"); }
    };
    const field = (label, text, c) => (text ? [h("h3", {}, label), h("pre", { class: "text" }, text), h("div", { class: "choices" }, h("button", { type: "button", class: "btn", onclick: copy(text, `The ${c.name} ${label.toLowerCase()}`) }, `Copy the ${label.toLowerCase()}`))] : []);
    const link = h("input", { type: "url", inputmode: "url", placeholder: "https://www.instagram.com/reel/...", "aria-label": "The post's link (optional)" });
    const problem = h("p", { class: "small bad-text", role: "alert" });
    const posted = async () => {
      try {
        const r = await post("/api/posted", { job: m.job, link: link.value });
        if (!r.ok) { problem.textContent = (await r.json()).error || "Not recorded"; return; }
        toast("Recorded as posted: the cap, the spacing and the stats count it.");
        tick();
      } catch (e) { noAnswer(e, "Not recorded"); }
    };
    const c = { name: "Instagram" };
    const steps = [h("h3", {}, "On Instagram"),
        kv([["Post as", state.account ? `@${state.account}` : ""], ["Post type", "Reel"], ["Crop", "Original (the film's own shape), not the square"], ["Cover", cover ? "Edit, Cover, Select from computer: the cover above" : "Instagram's first frame"],
          ...(track ? [["Music", `In Instagram's music: "${track.title}" by ${track.artist}, starting at ${at}, on the film without music (Meta licenses it for this post only: never for an ad, nor on another platform${others ? `: on ${others} post the film with its music bed` : ""}). Not offered (a business account gets only Instagram's royalty-free music): post the film with its music bed instead, and add none`]] : []),
          ...(library ? [["Music", `None to add: the film carries its own licensed bed ("${library.title}"${library.artist ? ` by ${library.artist}` : ""}). Or, as a business account may use only Instagram's commercial music library, post the film without music and add one of its tracks: search "${library.mood || "instrumental"}", one near ${Math.round(library.bpm) || "the film's"} bpm, its volume low under the narration`]] : []),
          ["Share to feed", "On"], ...(aiLabel ? [["AI label", "On (Advanced settings, Add AI label): the reel is made with AI tools"]] : []), ["Caption", "The text above, whole: its credits are owed to the people whose work the reel uses, and its hashtags are its last line"]])];
    return card("Post it yourself",
      h("p", { class: "muted" }, `${state.post ? "Posting is on: Post now (above) posts it for you. Or post" : "Posting is off, so this reel waits for you. Post"} it from the Instagram app or instagram.com with what the automatic post would use, then press I posted it: the daily cap, the spacing and the stats count it, and it is never posted again.`),
      h("div", { class: "choices" }, bare ? h("a", { class: "btn", href: bare, download: `${name}-no-music.mp4` }, "Download the film without music") : null, reel ? h("a", { class: "btn", href: reel, download: `${name}.mp4` }, track || library ? "Download the film with its music bed" : "Download the film") : null,
        cc0 ? h("a", { class: "btn", href: cc0, download: `${name}-cc0.mp4` }, "Download the film with a CC0 bed") : null, cover ? h("a", { class: "btn", href: cover, download: `${name}-cover.jpg` }, "Download the cover") : null),
      ...(caption ? field("Text", caption, c) : [empty("No caption.")]), ...steps,
      fieldRow("The post's link", link, "Optional: the stats find the post by it"),
      problem,
      h("div", { class: "choices" }, h("button", { type: "button", class: "btn primary", onclick: posted }, "I posted it")));
  }

  // ---- the taste page: the owner's taste rules (lib/taste.js), each on or off, or deleted ----------------------
  async function tastePage() {
    let rules = [];
    try { rules = (await getJson("/api/taste")).rules; } catch (e) { failedPage("taste", "Your taste", e); return; }
    if (page !== "taste") return;
    const change = async (body) => {
      let ok = false;
      try { ok = (await post("/api/taste", body)).ok; } catch { /* not saved */ }
      toast(ok ? (body.remove ? "Deleted." : body.on ? "On: the next reels follow it." : "Off: the next reels leave it out.") : "Not saved.", ok ? "ok" : "bad");
      return ok;
    };
    // (a rule switched is changed in place: the switch keeps the keyboard's focus)
    const turn = async (e, r) => {
      const box = e.target;
      if (await change({ id: r.id, on: box.checked })) box.closest("li").classList.toggle("off", !box.checked);
      else box.checked = !box.checked;
    };
    const remove = async (r) => { if (await dialog({ title: "Delete this rule?", body: r.rule, confirm: "Delete", danger: true }) && (await change({ id: r.id, remove: true }))) tastePage(); };
    const from = (r) => h("div", { class: "src" }, r.job ? h("a", { href: `#/job/${encodeURIComponent(r.job)}` }, `From line ${r.card} of a reel`) : `Line ${r.card}`, ` · ${when(r.at)}`);
    // (STU-12: a board note is one reel's line; what the factory keeps of it is the principle behind it, kept or dropped here)
    const suggestions = rules.filter((r) => r.suggested);
    const own = rules.filter((r) => !r.suggested);
    const suggestRow = (r) => h("li", {}, h("div", {}, h("div", { class: "rule" }, r.rule), r.principle ? null : h("div", { class: "small muted" }, "Still in your own words: its principle is being written."), from(r)),
      h("div", { class: "choices" }, h("button", { type: "button", class: "btn sm", onclick: async () => { if (await change({ id: r.id, on: true })) tastePage(); } }, "Keep"),
        h("button", { type: "button", class: "btn ghost sm", onclick: async () => { if (await change({ id: r.id, remove: true })) tastePage(); } }, "Drop")));
    $main.replaceChildren(...[
      h("header", { class: "reel-head" }, h("div", {}, h("h1", { class: "display" }, "Taste"),
        h("p", { class: "lede" }, "What you taught the factory about how your reels should look. Every rule that is on shapes each next reel; turn one off to leave it out."))),
      suggestions.length ? h("section", { class: "card" }, h("div", { class: "card-head" }, h("h2", {}, "Suggested from your last board"), h("span", { class: "counter" }, `${suggestions.length} to keep or drop`)),
        h("p", { class: "muted small" }, "Each is the principle behind a note you wrote on a line of a board, in a few words. Keep the ones you want every reel to follow; your note itself stays with its reel."),
        h("ul", { class: "rules suggested" }, suggestions.map(suggestRow))) : null,
      own.length ? h("section", { class: "card" }, h("div", { class: "card-head" }, h("h2", {}, "Your rules"), h("span", { class: "counter" }, `${own.filter((r) => r.on).length} of ${own.length} on · 30 at most, the newest first`)), h("ul", { class: "rules" }, own.map((r) => h("li", { class: r.on ? null : "off" },
        h("label", { class: "switch" }, h("input", { type: "checkbox", checked: r.on ? "" : null, "aria-label": `Use the rule: ${r.rule}`, onchange: (e) => turn(e, r) }), h("span", { "aria-hidden": "true" })),
        h("div", {}, h("div", { class: "rule" }, r.rule), from(r)),
        h("button", { type: "button", class: "btn ghost sm danger", onclick: () => remove(r) }, "Delete"))))) : null,
      !rules.length ? card(null, empty("No rules yet.")) : null].filter(Boolean));
  }

  // ---- the channel's form kit: the Channel page and the setup share it ----------------------------------------------
  const listOf = (text) => String(text).split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
  const linesOf = (text) => String(text).split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const fieldRow = (label, el, hint) => h("label", { class: "field-row" }, h("span", { class: "lbl" }, label), el, hint ? h("span", { class: "hint" }, hint) : null);
  const textIn = (get, set, { area = false, rows = 3, type = "text", mono = false, label = null, placeholder = null } = {}) => {
    const el = h(area ? "textarea" : "input", { type: area ? null : type, rows: area ? String(rows) : null, class: mono ? "mono-in" : null, spellcheck: mono ? "false" : null, "aria-label": label, placeholder: placeholder ?? label });
    el.value = get() ?? "";
    el.addEventListener("input", () => set(type === "number" ? (el.value === "" ? null : Number(el.value)) : el.value));
    return el;
  };
  /** The platforms picker (config.js channel.platforms, lib/platforms.js): one or more, in ACCOUNTS' order; the last one stays ticked. */
  const platformsIn = (c) => h("div", { class: "chips-in", role: "group", "aria-label": "The platforms" }, ACCOUNTS.map(([k, name]) => {
    const b = h("input", { type: "checkbox" });
    b.checked = (c.platforms || ["instagram"]).includes(k);
    b.addEventListener("change", () => {
      const now = new Set(c.platforms || ["instagram"]);
      if (b.checked) now.add(k); else now.delete(k);
      if (!now.size) { b.checked = true; return; }
      c.platforms = ACCOUNTS.map(([x]) => x).filter((x) => now.has(x));
    });
    return h("label", { class: "day" }, b, h("span", {}, name));
  }));
  const PLATFORMS_HINT = "a 9:16 reel keeps clear of every one's buttons and caption, and its caption fits every one's limits; the factory posts to Instagram only, the others get a caption each to post yourself";
  /** The frame picker (config.js channel.frame): each of the server's frames with its size. */
  const frameIn = (c, frames) => {
    const el = h("select", { "aria-label": "The frame" }, Object.entries(frames || {}).map(([f, [w, ht]]) => h("option", { value: f }, `${f}, ${w}x${ht}${f === "9:16" ? " (Instagram's full-screen reel)" : ""}`)));
    el.value = c.frame || "9:16";
    el.addEventListener("change", () => { c.frame = el.value; });
    return el;
  };
  /** A picker over `options` (their own words, "" = unsaid), read and set through `get` and `set`. */
  const selectIn = (options, get, set) => {
    const el = h("select", {}, options.map((o) => h("option", { value: o }, o || "Not said")));
    el.value = get();
    el.addEventListener("change", () => set(el.value));
    return el;
  };
  const PRODUCT_KINDS = ["", "software", "object", "place", "service", "person"];
  const PROVIDER_NAME = { elevenlabs: "ElevenLabs", openrouter: "ElevenLabs, through OpenRouter", local: "the voice on this computer" };
  const FORM_NAME = { explainer: "Explainer", product: "Product reel", showreel: "Showreel", "launch-story": "Launch story", story: "Your own stories", launch: "Launch film", brandfilm: "Brand film", testimonial: "Customer story", teaser: "Teaser" };
  const checkRow = (get, set, label) => { const b = h("input", { type: "checkbox" }); b.checked = !!get(); b.addEventListener("change", () => set(b.checked)); return h("label", { class: "check-row" }, b, h("span", {}, label)); };
  // The persona's questions (channel.persona), each with why it is asked: the setup and the Channel page. Never a
  // character on screen: the point of view every writer of the reels writes from.
  const PERSONA = [["purpose", "What is the channel for, for its audience?", "every question and idea is weighed against it (200 characters)"],
    ["worldview", "What does it believe that others in your niche don't?", "the hook challenges what everyone else says (240 characters)"],
    ["pain", "Which pain of your audience does it keep coming back to?", "the stakes the reels return to (200 characters)"],
    ["weakness", "What limit does it admit?", "an honest limit makes the rest believable (200 characters)"],
    ["enemy", "What does it stand against, with its audience?", "a practice, a myth or a design, never a person or a company: it gives the story a side (200 characters)"],
    ["hooks", "How do its hooks open?", "its hook style: what the first line and frame do, the way the brand's best posts open (240 characters)"]];
  const personaRows = (c) => [...PERSONA.map(([k, ask, why]) => fieldRow(ask, textIn(() => c.persona?.[k], (v) => { (c.persona ||= {})[k] = v; }, { area: true, rows: 2 }), why)),
    fieldRow("The hills it will die on", textIn(() => (c.persona?.stances || []).join("\n"), (v) => { (c.persona ||= {}).stances = linesOf(v); }, { area: true, rows: 3 }), "one a line, at most 5: the side a reel takes when it could take either (140 characters each)")];
  // The brand's story platform (channel.story), each question with why it is asked: the setup and the Channel page. Never shown
  // on screen: the writers read it beside the persona and the story judge holds a story to its proposition.
  const STORY = [["customer", "Who is your customer?", "and what their day is like (240 characters)"],
    ["want", "What do they want?", "the thing they are after, in their words (240 characters)"],
    ["problem", "What stands in their way?", "the outside problem a reel's story can put in front of them (240 characters)"],
    ["feeling", "What do they feel about it?", "the feeling under the problem (200 characters)"],
    ["proposition", "What does the brand stand for, in one sentence?", "the proposition every story on this channel serves (240 characters)"],
    ["origin", "Why does the brand exist?", "its own story: the founder's moment, the thing that was missing (300 characters)"],
    ["before", "How is the customer before?", "the starting point it promises to change (200 characters)"],
    ["after", "And after?", "the change it promises (200 characters)"]];
  const storyRows = (c) => [...STORY.map(([k, ask, why]) => fieldRow(ask, textIn(() => c.story?.[k], (v) => { (c.story ||= {})[k] = v; }, { area: true, rows: 2 }), why)),
    fieldRow("Proof points", textIn(() => (c.story?.proofs || []).join("\n"), (v) => { (c.story ||= {}).proofs = linesOf(v); }, { area: true, rows: 3 }), "one a line, at most 5, in your own words: what you can show or say is true (200 characters each)"),
    fieldRow("Your series", textIn(() => (c.story?.series || []).join("\n"), (v) => { (c.story ||= {}).series = linesOf(v); }, { area: true, rows: 3 }), "one a line, at most 6: what a story may bring back from reel to reel (a recurring character, the world, a running question); each reuse is the writer's choice, never a repeat (200 characters each)"),
    h("div", { class: "grid2" }, fieldRow("Words you use", textIn(() => (c.story?.use || []).join(", "), (v) => { (c.story ||= {}).use = listOf(v); }), "comma separated, at most 12"), fieldRow("Words you leave out", textIn(() => (c.story?.avoid || []).join(", "), (v) => { (c.story ||= {}).avoid = listOf(v); }), "comma separated, at most 12"))];
  // The series format (channel.format, STD-14): what every reel holds, proposed from the brand kit, then the owner's.
  // Each field optional; "Reset" clears it.
  const formatRows = (c) => {
    const s = () => ((c.format ||= {}).signature ||= {});
    const list = (k) => textIn(() => (c.format?.signature?.[k] || []).join(", "), (v) => { s()[k] = listOf(v); });
    const one = (k) => textIn(() => c.format?.signature?.[k] || "", (v) => { s()[k] = v; });
    const parts = c.format?.parts || [];
    return [
      h("p", { class: "muted small" }, "Proposed from your brand kit; yours to write and edit. Every reel holds it, so your feed reads as one channel; the story, the idea and the middle beats stay new, and the rules that keep reels new never count it as a repeat."),
      h("div", { class: "grid2" }, fieldRow("Faces", list("faces"), "comma separated: the families every reel sets its type in"), fieldRow("Emphasis", one("emphasis"), "the one emphasis move every reel uses (a weight, a colour, a bar)")),
      h("div", { class: "grid2" }, fieldRow("Accent", one("accent"), "#RRGGBB"), fieldRow("Neutrals", list("neutrals"), "comma separated #RRGGBB: the ground and the ink")),
      h("div", { class: "grid2" }, fieldRow("Grade", one("grade"), "the light and colour the reels share, in words"), fieldRow("Opener", one("opener"), "how every reel opens (a kit, a sting)")),
      h("div", { class: "grid2" }, fieldRow("Sound set", list("sfx"), "comma separated: the effects the reels share"), fieldRow("Joins", list("joins"), "comma separated: the transition cards the reels share")),
      parts.length ? h("ul", { class: "small" }, parts.map((x) => h("li", {}, `${x.name}: ${x.what || x.file}`))) : null,
      h("div", { class: "choices" }, h("button", { type: "button", class: "ghost", onclick: (e) => { c.format = {}; e.target.textContent = "Cleared: save to keep it"; } }, "Reset the format")),
    ];
  };
  // THE HOUSE RULES (channel.house, STD-18): the owner's word, binding every reel: the setup and the Channel page. A
  // character's picture goes to brand/house/<name>/ and is cut out once (POST /api/house/upload); empty fields are left out.
  const HOUSE_APPEARS = [["every", "In every reel, somewhere"], ["hook", "In every hook (the first 3 s)"], ["close", "In every close (the last 3 s)"], ["director", "Where the director chooses"]];
  const groupRow = (label, el, hint) => h("div", { class: "field-row", role: "group", "aria-label": label }, h("span", { class: "lbl" }, label), el, hint ? h("span", { class: "hint" }, hint) : null);
  function houseRows(c, got) {
    const demo = state?.mode === "demo";
    const house = (c.house ||= {});
    // (an emptied field is left out of channel.json; a half-filled character stays, and the save says what it lacks)
    const tidy = () => {
      for (const k of ["characters", "forms", "theme", "rules"]) if (!(Array.isArray(house[k]) ? house[k].length : house[k])) delete house[k];
      if (house.kits) { for (const k of ["must", "only"]) if (!house.kits[k]?.length) delete house.kits[k]; if (!Object.keys(house.kits).length) delete house.kits; }
    };
    const picture = (rel) => { const img = h("img", { alt: rel.split("/").pop(), class: "brand-pic", loading: "lazy" }); signed({ brand: "1", path: rel }).then((u) => { if (u) img.src = u; }).catch(() => {}); return img; };
    const list = h("div", { class: "house-chars" });
    const paint = () => list.replaceChildren(...(house.characters || []).map((ch, i) => {
      const said = h("span", { class: "hint" });
      const appears = h("select", { "aria-label": "Where it appears" }, HOUSE_APPEARS.map(([v, t]) => h("option", { value: v }, t)));
      appears.value = ch.appears || "every";
      appears.addEventListener("change", () => { ch.appears = appears.value; });
      const up = h("input", { type: "file", accept: "image/png,image/jpeg", "aria-label": "A picture of the character", disabled: demo });
      up.addEventListener("change", async () => {
        if (!ch.name?.trim()) { said.textContent = "Name the character first."; up.value = ""; return; }
        for (const f of [...up.files]) {
          said.textContent = `Adding ${f.name}.`;
          try {
            const r = await api(`/api/house/upload?${q({ character: ch.name.trim(), name: f.name })}`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: f });
            const back = await r.json();
            if (!r.ok) { said.textContent = `${f.name}: ${back.error || "not added"}`; continue; }
            ch.images = [...new Set([...(ch.images || []), back.image])];
            said.textContent = `${f.name}: ${back.note}. Save to keep it.`;
          } catch { said.textContent = `${f.name}: not added.`; }
        }
        up.value = "";
        paint();
      });
      // (its cut-outs, once made: what every reel places, never redrawn)
      const shown = h("div", { class: "house-pics" }, ...(ch.images || []).map(picture));
      if (ch.name?.trim()) getJson(`/api/house?${q({ character: ch.name.trim() })}`).then((r) => { if (r.cuts?.length) shown.append(...r.cuts.map(picture)); }).catch(() => {});
      return h("div", { class: "house-char" },
        h("div", { class: "grid2" }, fieldRow("Name", textIn(() => ch.name, (v) => { ch.name = v; })), fieldRow("Where it appears", appears)),
        fieldRow("Or describe it", textIn(() => ch.description, (v) => { if (v) ch.description = v; else delete ch.description; }, { area: true, rows: 2 }), "for a character drawn for you: the first reel draws it once and every later reel reuses it (400 characters)"),
        groupRow("Pictures", h("div", {}, shown, up, said), "a picture of the character alone (PNG or JPEG): it is cut out of its background once and placed in your reels as it is"),
        h("button", { type: "button", class: "btn", disabled: demo, onclick: () => { house.characters.splice(i, 1); tidy(); paint(); } }, "Remove this character"));
    }), h("button", { type: "button", class: "btn", disabled: demo, onclick: () => { (house.characters ||= []).push({ name: "", appears: "every" }); paint(); } }, "Add a character"));
    paint();
    // (a kit picker: each kit by its id, grouped by medium; a medium ticked stands for every kit of it)
    const kitsIn = (key) => {
      const sel = new Set(house.kits?.[key] || []);
      const set = () => { house.kits ||= {}; house.kits[key] = [...sel]; tidy(); };
      const tick = (id, label) => { const b = h("input", { type: "checkbox" }); b.checked = sel.has(id); b.addEventListener("change", () => { if (b.checked) sel.add(id); else sel.delete(id); set(); }); return h("label", { class: "day" }, b, h("span", {}, label)); };
      const media = [...new Set((got.kits || []).map((k) => k.medium))];
      return h("details", { class: "fold" }, h("summary", {}, sel.size ? [...sel].join(", ") : "None: pick kits"), ...media.map((m) => h("div", { class: "chips-in" }, tick(m, `all ${m}`), ...(got.kits || []).filter((k) => k.medium === m).map((k) => tick(k.id, k.id)))));
    };
    const formsIn = h("div", { class: "chips-in", role: "group", "aria-label": "Kinds of reel allowed" }, (got.forms || []).map((f) => {
      const b = h("input", { type: "checkbox" });
      b.checked = (house.forms || []).includes(f);
      b.addEventListener("change", () => { house.forms = got.forms.filter((x) => (x === f ? b.checked : (house.forms || []).includes(x))); tidy(); });
      return h("label", { class: "day" }, b, h("span", {}, FORM_NAME[f] || f));
    }));
    return [
      h("p", { class: "muted small" }, "Rules every reel on your channel keeps, by your word: a recurring character, the kits every reel uses, the kinds of reel, a world every story lives in. Every reel is checked against them, and every judge asks whether they were followed. Every field is optional."),
      groupRow("Characters", list),
      h("p", { class: "muted small" }, "You are responsible for the rights to any character you upload: use your own, or one you are licensed to use."),
      groupRow("Kits every reel uses", kitsIn("must"), "each reel plays every one of these somewhere"),
      groupRow("The only kits allowed", kitsIn("only"), "leave empty to allow every kit"),
      groupRow("Kinds of reel allowed", formsIn, "leave empty to allow every kind"),
      fieldRow("Theme", textIn(() => house.theme, (v) => { house.theme = v; tidy(); }, { area: true, rows: 2 }), "a world or premise every story lives in, like \"every reel is set in space\" (400 characters)"),
      fieldRow("Other rules", textIn(() => house.rules, (v) => { house.rules = v; tidy(); }, { area: true, rows: 3 }), "other must-dos and must-nots, in your words (1,000 characters)"),
    ];
  }
  // What the reels are for (channel.goal).
  const GOALS = [["both", "Both: broad topics for strangers, mechanisms and proofs for followers"], ["trust", "Trust: followers who come to believe the brand"], ["reach", "Reach: strangers who send the reel on"]];
  const goalIn = (c) => {
    const el = h("select", { "aria-label": "What the reels are for" }, GOALS.map(([v, t]) => h("option", { value: v }, t)));
    el.value = c.goal || "both";
    el.addEventListener("change", () => { c.goal = el.value; });
    return el;
  };
  // What the law makes a reel carry or never say (channel.compliance): the setup asks it of a regulated subject, the Channel
  // page always. A required line is "wording | words that make it due" (nothing after the bar: every reel).
  const REGULATED = /financ|invest|trad(e|er|ing)|crypto|bank|loan|credit|insur|health|medic|clinic|therap|supplement|pharma|alcohol|beer|wine|spirits|whisk|legal|lawyer|attorney|real estate|property|mortgage/i;
  const complianceRows = (c) => {
    c.compliance ||= { lines: [], forbid: [] };
    return [fieldRow("Lines every reel carries", textIn(() => (c.compliance.lines || []).map((l) => (l.when ? `${l.text} | ${l.when}` : l.text)).join("\n"), (v) => {
      c.compliance.lines = linesOf(v).map((x) => { const [text, ...when] = x.split("|"); return { text: text.trim(), when: when.join("|").trim() }; }).filter((l) => l.text);
    }, { area: true, rows: 3, placeholder: "Capital at risk. | returns, profit" }), "one a line: the wording, which sits word for word in the caption and on the last line; add | and the words that make it due when the reel says one (nothing after it: every reel)"),
    fieldRow("Words a reel never says", textIn(() => (c.compliance.forbid || []).join("\n"), (v) => { c.compliance.forbid = linesOf(v); }, { area: true, rows: 2 }), "one a line: a word or phrase that no line, key word or caption holds, like \"guaranteed returns\" or \"cure\"")];
  };
  // The brand's own accounts (channel.accounts): one handle per platform, the setup and the Channel page.
  const ACCOUNTS = [["instagram", "Instagram"], ["tiktok", "TikTok"], ["youtube", "YouTube"], ["x", "X"], ["linkedin", "LinkedIn"]];
  const nameIn = (c) => textIn(() => c.name, (v) => { c.name = v; });
  const accountRows = (c) => [h("div", { class: "grid3" }, ...ACCOUNTS.map(([k, name]) => fieldRow(name, textIn(() => c.accounts?.[k], (v) => {
    (c.accounts ||= {})[k] = v.trim().replace(/^@/, "");
  }), "the handle, without @")))];
  const STAGE_TEXT = { "": "Not set", unaware: "Unaware: they do not know they have the problem", "problem-aware": "Problem-aware: they know the problem, not a way out", "solution-aware": "Solution-aware: they know ways out exist, not yours", "product-aware": "Product-aware: they know your answer, not yet sure of it", "most-aware": "Most aware: they know it and trust it" };
  const PROFILE = [["life", "Their life", "a day of theirs, and where the subject comes into it"], ["problem", "Their problem", "what goes wrong, as they would say it"], ["tried", "What they tried", "and why it did not work"], ["objections", "Their objections", "why they would not believe a reel, or act on it"], ["desires", "What they want", "in their own words"]];
  /** An audience's profile and awareness stage, edited in place (a field left alone is never written). */
  function profileFields(a) {
    const stage = h("select", { "aria-label": "How aware they are" }, Object.entries(STAGE_TEXT).map(([v, t]) => h("option", { value: v }, t)));
    stage.value = a.awarenessStage || "";
    stage.addEventListener("change", () => { if (stage.value || "awarenessStage" in a) a.awarenessStage = stage.value; });
    return [h("h3", {}, "In their own words"),
      h("div", { class: "grid2" }, PROFILE.map(([k, label, hint]) => fieldRow(label, textIn(() => a.profile?.[k], (v) => { (a.profile ||= {})[k] = v; }, { area: true, rows: 2 }), hint))),
      fieldRow("How aware they are", stage, "of the problem and of an answer to it: it sets where a reel starts")];
  }
  /** An audience's own kind of reel (channel.audiences[].form), or none: the channel's. */
  function formOf(a) {
    const pick = h("select", { "aria-label": "Its kind of reel" }, h("option", { value: "" }, "The channel's"), Object.entries(FORM_NAME).map(([k, v]) => h("option", { value: k }, v)));
    pick.value = a.form || "";
    pick.addEventListener("change", () => { if (pick.value) a.form = pick.value; else delete a.form; });
    return pick;
  }
  /** The audiences of channel `c` as cards, each with the `parts` asked for: "who", "sources", "profile". */
  function audienceEditor(c, parts) {
    const has = (p) => parts.includes(p);
    const box = h("div", { class: "audiences" });
    // (the whole editor, on the Channel page, folds each audience to its name, share and who: the ones opened stay open)
    const opened = new Set();
    const fold = (a, i, set) => (parts.length < 3 ? set : h("details", { class: "audience-fold", open: opened.has(i), ontoggle: (e) => { if (e.target.open) opened.add(i); else opened.delete(i); } },
      h("summary", {}, h("b", {}, a.key || `Audience ${i + 1}`), h("span", { class: "muted small" }, [Number(a.share) > 0 ? `${Math.round(a.share * 100)}% of the reels` : null, a.who].filter(Boolean).join(" · "))), set));
    const paint = () => box.replaceChildren(...(c.audiences || []).map((a, i) => fold(a, i, h("fieldset", { class: "audience" }, h("legend", {}, a.key || `Audience ${i + 1}`),
      has("who") ? [
        h("div", { class: "grid2" }, fieldRow("Key", textIn(() => a.key, (v) => { a.key = v; }), "a short name of a-z, 0-9 and -"), fieldRow("Share of the reels", textIn(() => a.share, (v) => { a.share = v; }, { type: "number" }), "0 to 1; the shares add up to 1")),
        fieldRow("Who they are", textIn(() => a.who, (v) => { a.who = v; }, { area: true, rows: 2 }), "as every prompt names them"),
        fieldRow("Kind of reel", formOf(a), "for this audience only"),
        checkRow(() => a.insider, (v) => { a.insider = v; }, "Insiders: people who work in the subject")] : null,
      has("sources") ? h("div", { class: "grid2" },
        fieldRow("Subreddits", textIn(() => (a.subreddits || []).join(", "), (v) => { a.subreddits = listOf(v); }), "comma separated, without r/"),
        fieldRow("Feeds", textIn(() => (a.feeds || []).join("\n"), (v) => { a.feeds = listOf(v); }, { area: true, rows: 2 }), "one https address a line")) : null,
      has("profile") ? profileFields(a) : null,
      has("who") ? h("div", { class: "choices" }, h("button", { type: "button", class: "btn ghost sm danger", onclick: () => { c.audiences.splice(i, 1); paint(); } }, "Remove the audience")) : null))),
    ...(has("who") ? [h("div", { class: "choices" }, h("button", { type: "button", class: "btn sm", onclick: () => { (c.audiences ||= []).push({ key: "", share: 0, who: "", insider: false, subreddits: [], feeds: [] }); opened.add(c.audiences.length - 1); paint(); } }, "Add an audience"))] : []));
    paint();
    return box;
  }
  /** The doctor's problems as the page lists them, each with its fix, and a button to its step when `goTo` names one. */
  const problemList = (problems, goTo = null) => h("div", { class: "banner bad" }, h("div", {}, h("p", {}, badge("Not saved", "bad"), " The doctor found these; nothing was written:"),
    h("ul", { class: "notes" }, problems.map((p) => h("li", {}, h("b", {}, p.path), ` ${p.problem}`, goTo && goTo(p) ? [" ", h("button", { type: "button", class: "btn ghost sm", onclick: goTo(p).go }, `Fix it: ${goTo(p).title}`)] : null)))));

  // ---- the research (lib/research.js): Claude in Chrome on the owner's own browser, read only; the market evidence goes
  // straight to the writers, the channel's changes are proposals, never applied alone
  /**
   * The research card on draft `d` ({ channel, topics }): the owner's own addresses, competitors and communities, a
   * button that starts one session, and what the last one proposes for the channel (each audience's profile, words,
   * feeds and subreddits, the brief and point of view, with what they were), each ticked to accept or edited; Apply
   * lays the accepted ones on the draft (`onApplied(next)`), and only the page's own save writes them.
   */
  function researchCard(d, { again = false, onApplied }) {
    const box = h("div", { class: "research" });
    const ins = { own: null, competitors: null, communities: null };
    const run = h("button", { type: "button", class: `btn ${again ? "" : "primary"}`, disabled: state?.mode === "demo" }, again ? "Research again" : "Research with Claude in Chrome");
    run.addEventListener("click", async () => {
      const competitors = linesOf(ins.competitors.value).map((l) => { const m = /^(.*?)\s*(https?:\/\/\S+)?$/.exec(l); return { name: m[1].replace(/[,;]$/, "").trim(), url: m[2] || "" }; });
      run.disabled = true;
      try {
        const r = await post("/api/research", { topic: d.channel.topic, platforms: d.channel.platforms, audiences: (d.channel.audiences || []).map((a) => ({ key: a.key, who: a.who })), accounts: d.channel.accounts || {}, own: linesOf(ins.own.value), competitors, communities: listOf(ins.communities.value) });
        if (!r.ok) toast((await r.json()).error || "The research did not start.", "bad");
      } catch (e) { noAnswer(e, "The research did not start"); }
      paint();
    });
    async function proposalBox() {
      let r;
      try { const res = await post("/api/research/proposal", d); if (!res.ok) return null; r = await res.json(); } catch { return null; }
      const pr = r.proposal;
      const accept = { feeds: new Set(), subreddits: new Set() };
      const audiences = {};
      // (the brand's proposed brief and point of view: each ticked one sent as the owner edited it)
      const brand = { brief: null, persona: {} };
      const proposed = (label, value, before, on) => {
        const box = h("textarea", { rows: label === "Brief" ? 8 : 2 });
        box.value = value;
        const b = h("input", { type: "checkbox", checked: "" });
        const sync = () => on(b.checked ? box.value : null);
        b.addEventListener("change", sync);
        box.addEventListener("input", sync);
        sync();
        return h("div", { class: "proposal" }, h("label", { class: "check-row" }, b, h("span", {}, h("b", {}, label))), box, h("p", { class: "muted small" }, `Was: ${before || "nothing"}`));
      };
      const b = pr.brand;
      const tick = (set, v, label, ...detail) => {
        set.add(v);
        const b = h("input", { type: "checkbox", checked: "" });
        b.addEventListener("change", () => (b.checked ? set.add(v) : set.delete(v)));
        const more = detail.filter(Boolean);
        return h("label", { class: "check-row proposal" }, b, h("span", {}, h("b", {}, label), more.length ? [h("br"), h("span", { class: "muted small" }, more.join(" · "))] : null));
      };
      const section = (title, items) => (items.length ? [h("h3", {}, title), ...items] : []);
      const parts = [
        ...(b ? [h("h3", {}, "Your brand"), h("p", { class: "muted small" }, [b.hooks.length && `Hooks: ${b.hooks.join(" | ")}`, b.rhythm && `Rhythm: ${b.rhythm}`, b.look && `Look: ${b.look}`, b.voice && `Voice: ${b.voice}`].filter(Boolean).join(" · ")),
          ...[["Best posts", b.best], ["Worst posts", b.worst]].filter(([, ps]) => ps.length).map(([t, ps]) => h("p", { class: "small" }, h("b", {}, `${t}: `), ps.map((p) => `${p.views ? `${p.views}, ` : ""}${p.hook}${p.why ? ` (${p.why})` : ""}`).join(" · "))),
          b.proposal.brief ? proposed("Brief", b.proposal.brief.now, b.proposal.brief.before, (v) => { brand.brief = v; }) : null,
          ...Object.entries(b.proposal.persona).map(([k, v]) => proposed(k === "hooks" ? "Hook style" : (PERSONA.find(([x]) => x === k) || [, k])[1], v.now, v.before, (x) => { if (x === null) delete brand.persona[k]; else brand.persona[k] = x; }))].filter(Boolean) : []),
        ...section("The audiences", pr.audiences.map((s) => {
          const a = { profile: { ...s.profile }, awarenessStage: s.awarenessStage };
          audiences[s.key] = a;
          const b = h("input", { type: "checkbox", checked: "" });
          b.addEventListener("change", () => { if (b.checked) audiences[s.key] = a; else delete audiences[s.key]; });
          return h("fieldset", { class: "audience" }, h("legend", {}, s.key), h("label", { class: "check-row" }, b, h("span", {}, "Use this profile (edit it first if you like)")),
            profileFields(a), h("p", { class: "muted small" }, `Was: ${PROFILE.map(([k, l]) => s.before.profile[k] && `${l}: ${s.before.profile[k]}`).filter(Boolean).join("; ") || "nothing"}${s.before.awarenessStage ? `; ${s.before.awarenessStage}` : ""}`));
        })),
        ...section("Feeds", pr.feeds.map((u) => tick(accept.feeds, u, u))),
        ...section("Subreddits", pr.subreddits.map((s) => tick(accept.subreddits, s, `r/${s}`))),
      ];
      if (!parts.length) return h("p", { class: "muted" }, `The research of ${r.date} proposes nothing new for this channel; what it found of the market reaches the writers.`);
      const applyBtn = h("button", { type: "button", class: "btn" }, "Apply the ticked ones");
      applyBtn.addEventListener("click", async () => {
        const body = { channel: d.channel, topics: d.topics, accept: { ...Object.fromEntries(Object.entries(accept).map(([k, s]) => [k, [...s]])), audiences, brand } };
        try {
          const res = await post("/api/research/apply", body);
          const next = await res.json();
          if (!res.ok) { toast(next.error || "Not applied.", "bad"); return; }
          toast("Laid on your draft: save it to keep it.");
          onApplied(next);
        } catch (e) { noAnswer(e, "Not applied"); }
      });
      return h("div", { class: "proposals" }, h("p", { class: "muted small" }, `What the research of ${r.date} proposes for your channel, against what you have now. Nothing changes until you apply it, and nothing is kept until you save. What it found of the market (competitors, their best reels, formats, the market map, what the audience says) already reaches the writers.`), parts, h("div", { class: "choices" }, applyBtn));
    }
    async function paint() {
      let got;
      try { got = await getJson("/api/research"); } catch { box.replaceChildren(empty("The research could not be read.")); return; }
      const last = got.last || {};
      if (!ins.own) {
        const li = last.inputs || {};
        ins.own = textIn(() => (li.own || []).join("\n"), () => {}, { area: true, rows: 2, placeholder: "https://www.instagram.com/your-account/\nhttps://your-site.example" });
        ins.competitors = textIn(() => (li.competitors || []).map((c) => [c.name, c.url].filter(Boolean).join(" ")).join("\n"), () => {}, { area: true, rows: 3, placeholder: "A rival https://www.instagram.com/a-rival/" });
        ins.communities = textIn(() => (li.communities || []).join("\n"), () => {}, { area: true, rows: 2, placeholder: "r/AskBaking\nhttps://a-forum.example/board" });
      }
      const status = got.running ? h("p", {}, badge("Researching", "run"), " Claude in Chrome is reading the pages on your own browser: the market, then the competitors' best posts, then your own accounts. It takes about an hour; you can go on meanwhile.")
        : last.status === "skipped" ? h("div", { class: "banner warn" }, h("p", {}, badge("Skipped", "warn"), ` ${last.why}. Everything else works without it.`))
        : last.status === "stopped" ? h("div", { class: "banner warn" }, h("p", {}, badge("Stopped", "warn"), " The studio closed during the last research: run it again."))
        : null;
      run.disabled = got.running || state?.mode === "demo";
      box.replaceChildren(...[
        h("p", { class: "muted small" }, `The writers' market evidence: ${got.updated ? `last updated ${got.updated}` : "none yet"}${last.at ? ` · the last session ${when(last.at)}` : ""}`),
        h("div", { class: "grid3" }, fieldRow("Your own pages", ins.own, "your account and site, one address a line"), fieldRow("Competitors", ins.competitors, "a name, an address or both, one a line; it finds more"), fieldRow("Where your audience talks", ins.communities, "subreddits as r/name or addresses; it finds more")),
        (got.carried || []).length ? h("p", { class: "muted small" }, `Read again beside yours, from the last research (rising ones first): ${got.carried.map((c) => c.name || c.url).join(", ")}.`) : null,
        h("p", { class: "muted small" }, "Claude in Chrome sessions on your own Chrome, read only: they never log in, post, comment, follow, like, fill a form, upload or download, and keep to each site's terms. They are told your topic, your audiences and your accounts' handles, never your name, e-mail or brand brief. With demand on (Sources), the competitors' best reels are read again once a week."),
        h("p", { class: "muted small" }, RESEARCH_CHOICE),
        h("div", { class: "choices" }, run), status,
        !got.running && last.status === "done" ? await proposalBox() : null].filter(Boolean));
      if (got.running) setTimeout(() => { if (box.isConnected) paint(); }, 4000);
    }
    paint();
    return box;
  }

  // ---- the channel page: config.js's channel and its topic sources, saved to channel.json (lib/channelFile.js) -------
  // ---- more than one brand (STD-12b): the studio edits and makes for one brand at a time; the others are parked, with their own
  // format, taste and reels, and a switch brings one back (never while a reel is being made)
  function brandsCard() {
    const brands = state?.brands || [];
    if (state?.mode === "demo" || !brands.length) return null;
    const go = async (body, said) => {
      try {
        const r = await post("/api/channels", body);
        const j = await r.json();
        if (!r.ok) return toast(j.error || "Not changed", "bad");
        toast(said);
        await refresh();
        location.hash = body.action === "add" ? "#/setup" : "#/channel";
        if (body.action === "add") resetSetup();
        else channelPage();
      } catch (e) { noAnswer(e, "Not changed"); }
    };
    return h("section", { class: "card" }, h("div", { class: "card-head" }, h("h2", {}, "Your brands")),
      h("p", { class: "muted small" }, "Each brand has its own channel, format, taste and reels, kept apart. Switching changes who the studio edits and makes for; it waits while a reel is being made."),
      h("ul", { class: "small" }, brands.map((b) => h("li", {}, b.name, " ", b.current ? badge("Now", "ok") : h("button", { type: "button", class: "btn sm", onclick: () => go({ action: "switch", id: b.id }, `The studio is now ${b.name}'s.`) }, "Switch to this brand")))),
      h("div", { class: "choices" }, h("button", { type: "button", class: "btn", onclick: () => go({ action: "add" }, "Your other brand is kept: set up the new one.") }, "Add another brand")));
  }
  async function channelPage(keep = null) {
    let got;
    try { got = await getJson("/api/channel"); } catch (e) { failedPage("channel", "The channel", e); return; }
    if (page !== "channel") return;
    // (the stamp of the file as read: a save over a file changed since is refused)
    const draft = keep || { channel: structuredClone(got.channel), topics: structuredClone(got.topics), stamp: got.stamp };
    const c = draft.channel;
    const demo = state?.mode === "demo";
    const [field, text, check] = [fieldRow, textIn, checkRow];
    // (no form is preselected: the owner picks one)
    const form = h("select", { "aria-label": "The form" }, h("option", { value: "", disabled: true }, "Pick one"), got.forms.map((f) => h("option", { value: f }, FORM_NAME[f] || f)));
    form.value = c.form;
    form.addEventListener("change", () => { c.form = form.value; });
    c.site ||= {};
    c.offer ||= {};
    const jsonBox = (key, rows) => { const el = h("textarea", { rows: String(rows), class: "mono-in", spellcheck: "false", "aria-label": key }); el.value = c[key] === undefined ? "" : JSON.stringify(c[key], null, 2); return { key, el }; };
    const subject = jsonBox("subject", 18);
    const product = jsonBox("product", 7);
    const problems = h("div", { role: "alert" });
    const saveBtn = h("button", { type: "button", class: "btn primary big", disabled: demo }, "Save the channel");
    saveBtn.addEventListener("click", async () => {
      problems.replaceChildren();
      for (const j of [subject, product]) {
        try { c[j.key] = JSON.parse(j.el.value); } catch (e) { problems.replaceChildren(h("div", { class: "banner bad" }, h("p", {}, badge("Not saved", "bad"), ` ${j.key} is not JSON: ${e.message}`))); return; }
      }
      saveBtn.disabled = true;
      try {
        const r = await post("/api/channel", draft);
        const body = await r.json();
        if (!r.ok) { problems.replaceChildren(problemList(body.problems || [{ path: "", problem: body.error }])); return; }
        toast("Saved: the next reel uses it.");
        wear(body.channel.name);
        channelPage();
      } catch { toast("Not saved.", "bad"); } finally { saveBtn.disabled = demo; }
    });
    // (each part a tile with its own id; the index beside them scrolls to one: the address keeps the page)
    const part = (id, title, ...kids) => { const el = card(title, ...kids); el.id = `ch-${id}`; return el; };
    const parts = [
      part("identity", "Name and topic", field("Name", nameIn(c)),
        field("Topic", text(() => c.topic, (v) => { c.topic = v; }, { area: true, rows: 2 }), "what the channel is about, in one line")),
      part("brand", "Brand kit", brandCard(c)),
      part("reels", "Reels", h("div", { class: "grid2" }, field("Kind of reel", form, "an audience may have its own (Audiences, below)"), field("Stories folder", text(() => c.stories, (v) => { c.stories = v; }), "for the story kind: the folder of your own true stories")),
        field("Frame", frameIn(c, got.frames), "the film's shape: 9:16 fills a phone; 4:5 and 3:4 fill the feed; 16:9 is wide"),
        field("What the reels are for", goalIn(c), "reach, trust or both"),
        field("Made for", platformsIn(c), PLATFORMS_HINT)),
      part("audiences", "Audiences", h("p", { class: "muted small" }, "Who the reels are for. Open one to change its share of the reels, where its questions come from, and what you know of them in their own words."), audienceEditor(c, ["who", "sources", "profile"])),
      part("persona", "Point of view", h("p", { class: "muted small" }, "The point of view every writer of your reels writes from, the same in every reel. Never a character on screen. Every answer is optional."), ...personaRows(c)),
      part("story", "Brand story", h("p", { class: "muted small" }, "Who your customer is, what stands in their way, what the brand stands for and the change it promises. Never shown on screen: every writer reads it and every story is held to its proposition. Every answer is optional."), ...storyRows(c)),
      part("format", "Series format", ...formatRows(c)),
      part("house", "House rules", ...houseRows(c, got)),
      part("compliance", "Compliance", h("p", { class: "muted small" }, "For a regulated brand (finance, health, alcohol, legal, real estate): the lines the law makes a reel carry and the words it never says. Each is checked before a reel is made. Leave both empty if none applies."), ...complianceRows(c)),
      part("brief", "Brand brief", field("Your brief", text(() => c.brief, (v) => { c.brief = v; }, { area: true, rows: 12, mono: true }), "tone, words to use and avoid, topics never covered, the call to action; never the look, your brand kit holds it (4,000 characters at most)")),
      part("captions", "Captions", h("div", { class: "grid2" }, field("Closing line", text(() => c.site.line, (v) => { c.site.line = v; }), "a plain line some captions end with"), field("How often", text(() => c.site.every, (v) => { c.site.every = v; }, { type: "number" }), "one caption in this many ends with it")),
        h("div", { class: "grid3" }, field("Comment keyword", text(() => c.offer.keyword, (v) => { c.offer.keyword = v; })), field("What it sends", text(() => c.offer.sends, (v) => { c.offer.sends = v; })), field("How", text(() => c.offer.how, (v) => { c.offer.how = v; }))),
        h("p", { class: "muted small" }, "With no keyword, a reel promises nothing and its caption ends on a question.")),
      part("accounts", "Your accounts", h("p", { class: "muted small" }, "Your brand's own handles. Reels post to the Instagram one, from your normal Chrome while it is logged in as it; the research reads them all."), ...accountRows(c)),
      part("research", "Research", h("p", { class: "muted small" }, "Claude in Chrome reads your accounts, your competitors and where your audience talks. What it learns of the market goes straight to the writers; what it suggests for your channel shows below, next to what you have, for you to accept or not."),
        researchCard(draft, { again: true, onApplied: (next) => channelPage({ ...next, stamp: draft.stamp }) })),
      part("sources", "Where your audience talks", h("p", { class: "muted small" }, "The research reads these with the places it finds."),
        field("Subreddits", text(() => (draft.topics.subreddits || []).join(", "), (v) => { draft.topics.subreddits = listOf(v); }), "comma separated"),
        field("Feeds", text(() => (draft.topics.feeds || []).join("\n"), (v) => { draft.topics.feeds = listOf(v); }, { area: true, rows: 3 }), "one web address a line")),
      part("advanced", "Advanced", h("p", { class: "muted small" }, "The rest of the subject and the product, as written in the settings (JSON). Most channels never need them."),
        h("details", { class: "fold" }, h("summary", {}, "Subject in detail"), h("p", { class: "muted small" }, "What a reel may be about: its scope, what is close but off subject, the viewer's world, the stakes and the kinds of reel."), subject.el),
        h("details", { class: "fold" }, h("summary", {}, "Product"), h("p", { class: "muted small" }, "For product and launch-story reels: its name, web address, logo file, pages and feeds."), product.el)),
    ];
    const index = h("nav", { class: "page-index", "aria-label": "Parts of the channel" }, parts.map((p) => h("button", { type: "button", onclick: () => p.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" }) }, p.querySelector("h2").textContent)));
    $main.replaceChildren(
      h("header", { class: "reel-head" }, h("div", {}, eyebrow(got.saved ? "Saved" : got.problem ? "Your saved channel cannot be read" : "Not saved yet: these are the starting values"), h("h1", { class: "display" }, "Channel"),
        h("p", { class: "lede" }, "What your reels are about, who they are for and how they sound. Save checks everything first; the next reel uses it, and an update never changes it.")),
        h("div", { class: "choices" }, h("a", { class: "btn", href: "#/setup", onclick: () => resetSetup() }, "Walk me through it"))),
      ...(got.problem ? [h("div", { class: "banner bad" }, h("p", {}, badge("Cannot be read", "bad"), ` Your saved channel cannot be read (${got.problem}). No reel starts until it is fixed: fill in the fields below and save, or walk through the setup.`))] : []),
      ...(keep ? [h("div", { class: "banner warn" }, h("p", {}, badge("Not saved yet", "warn"), " The research you accepted is in the fields below: save the channel to keep it."))] : []),
      brandsCard(),
      h("div", { class: "channel-layout" }, index, h("div", { class: "channel" }, parts)),
      h("div", { class: "save-bar purple-mesh", "data-mesh": true }, problems, saveBtn));
  }

  // ---- the setup: the onboarding, one question at a time, saved to channel.json by the doctor's rules --------------
  const SETUP_SEEN = "studio-setup-seen";
  const setupSeen = () => { try { return localStorage.getItem(SETUP_SEEN) === "1"; } catch { return true; } };
  const markSetupSeen = () => { try { localStorage.setItem(SETUP_SEEN, "1"); } catch { /* it is offered again next time */ } };
  // (the draft and the step, kept while the owner visits another page, until a save or "Set up my channel")
  let setupDraft = null;
  // (and kept in this browser, so a reload or a closed tab comes back to it, the agent's research too; gone at Save)
  const SETUP_KEPT = "studio-setup-draft";
  const keepSetup = () => { try { if (setupDraft) localStorage.setItem(SETUP_KEPT, JSON.stringify({ ...setupDraft, entered: null, problems: null })); else localStorage.removeItem(SETUP_KEPT); } catch { /* kept for this visit only */ } };
  const keptSetup = () => { try { const k = JSON.parse(localStorage.getItem(SETUP_KEPT) || "null"); return k?.draft?.channel ? k : null; } catch { return null; } };
  const resetSetup = () => { setupDraft = null; keepSetup(); };
  /**
   * The brand kit card (BRD-16): the colours by role, the faces each set in a sample line, the logo variants, the brand's
   * pictures and other files, read from its site (a minute) or sent as files. It edits the draft's `c.brand` (the Channel
   * page's Save, or the setup's, writes it); `change` tells the setup to keep its draft. The narrator, music and motif
   * controls of the brand's sound and motion come with their own fields.
   */
  function brandCard(c, { change = () => {} } = {}) {
    const demo = state?.mode === "demo";
    const ROLES = ["ground", "ground-alt", "ink", "accent", "accent-alt", "surface", "muted"];
    const FACES = [["display", "Display face"], ["text", "Text face"], ["mono", "Code face"]];
    const LOGOS = [["full", "Full logo"], ["mark", "Mark"], ["onDark", "On dark"], ["onLight", "On light"]];
    const kit = () => (c.brand = { source: "", palette: [], faces: {}, logo: {}, shots: [], files: [], ...(c.brand || {}) });
    const box = h("div", { class: "brand-kit" });
    const status = h("div", { role: "status" });
    const adopt = (next) => { c.brand = { ...kit(), ...next }; change(); paint(); };
    const note = (text, kind = "ok") => status.replaceChildren(h("p", { class: kind === "bad" ? "banner bad" : "muted small" }, text));
    const view = async (rel) => (await signed({ brand: "1", path: rel }).catch(() => null)) || "";
    // (a face drawn through the FontFace API from the studio's own signed address: the page's style rules stay as they are)
    const sample = (f) => {
      const el = h("p", { class: "brand-sample" }, "Show, never tell. 0123");
      view(f.file).then((u) => (u ? new FontFace(`bk-${f.family}-${f.weight || 400}`, `url(${u})`, { weight: String(f.weight || 400) }).load() : null))
        .then((ff) => { if (ff) { document.fonts.add(ff); el.style.fontFamily = `"${ff.family}"`; el.style.fontWeight = String(f.weight || 400); } }).catch(() => {});
      return el;
    };
    const picture = (rel, label) => {
      const img = h("img", { alt: label, class: "brand-pic", loading: "lazy" });
      view(rel).then((u) => { if (u) img.src = u; });
      return img;
    };
    async function send(file, key = "") {
      note(`Adding ${file.name}.`);
      try {
        const r = await api(`/api/brand/upload?${q({ name: file.name, key })}`, { method: "POST", headers: { "content-type": "application/octet-stream", "x-brand-kit": encodeURIComponent(JSON.stringify(kit())) }, body: file });
        const got = await r.json();
        if (!r.ok) return note(`${file.name}: ${got.error || "not added"}`, "bad");
        adopt(got.kit);
        note(`${file.name}: ${got.note}.`);
      } catch (e) { noAnswer(e, "The file was not added"); }
    }
    const sendIn = (label, key, accept) => {
      const el = h("input", { type: "file", accept: accept || null, "aria-label": label, disabled: demo });
      el.addEventListener("change", async () => { for (const f of [...el.files]) await send(f, key); el.value = ""; });
      return el;
    };
    const drop = (what, then) => h("button", { type: "button", class: "btn", "aria-label": `Remove ${what}`, onclick: () => { then(); change(); paint(); } }, "Remove");
    const colour = (p) => {
      const pick = h("input", { type: "color", "aria-label": `Pick the ${p.role} colour` });
      pick.value = /^#[0-9a-f]{6}$/i.test(p.hex) ? p.hex : "#808080";
      const hex = textIn(() => p.hex, (v) => { p.hex = v; if (/^#[0-9a-f]{6}$/i.test(v)) pick.value = v; change(); }, { label: `The ${p.role} colour, #RRGGBB` });
      pick.addEventListener("input", () => { p.hex = pick.value.toUpperCase(); hex.value = p.hex; change(); });
      const role = h("select", { "aria-label": "Its role" }, ROLES.includes(p.role) ? null : h("option", { value: p.role }, p.role), ROLES.map((r) => h("option", { value: r }, r)));
      role.value = p.role;
      role.addEventListener("change", () => { p.role = role.value; change(); });
      return h("div", { class: "brand-row" }, h("div", { class: "accent-in" }, pick, hex), role, drop(`the ${p.role} colour`, () => kit().palette.splice(kit().palette.indexOf(p), 1)));
    };
    const face = ([key, title]) => {
      const f = kit().faces[key];
      return h("div", { class: "brand-face" }, h("span", { class: "lbl" }, title),
        f ? [h("p", {}, h("b", {}, f.family), h("span", { class: "muted small" }, ` ${f.weight || 400} · ${f.licence || "the brand's own"}`)), sample(f)] : h("p", { class: "muted small" }, "None: the film's own faces set it."),
        h("div", { class: "brand-send" }, sendIn(`Send the ${title.toLowerCase()} file`, key, ".ttf,.otf,.woff,.woff2"), f ? drop(title.toLowerCase(), () => delete kit().faces[key]) : null));
    };
    const logo = ([key, title]) => {
      const rel = kit().logo[key];
      return h("div", { class: "brand-face" }, h("span", { class: "lbl" }, title), rel ? picture(rel, title) : h("p", { class: "muted small" }, "None."),
        h("div", { class: "brand-send" }, sendIn(`Send the ${title.toLowerCase()} file`, key, ".svg,.png,.jpg,.jpeg,.webp"), rel ? drop(title.toLowerCase(), () => delete kit().logo[key]) : null));
    };
    const read = h("input", { type: "url", maxlength: "500", placeholder: "https://your-brand.example or a Figma file link", "aria-label": "The brand's address or Figma file" });
    const go = h("button", { type: "button", class: "btn primary", disabled: demo }, "Read the brand");
    read.value = kit().source || c.product?.url || "";
    go.addEventListener("click", async () => {
      go.disabled = true;
      const figma = /figma\.com\//i.test(read.value);
      note(figma ? "Reading the Figma file through Figma's API." : "Reading the site in a browser: its colours, fonts and logo. This takes about a minute.");
      try {
        const r = await post("/api/brand/read", { url: read.value.trim(), kit: figma ? kit() : undefined });
        const got = await r.json();
        if (!r.ok) return note(got.error || (figma ? "The Figma file was not read." : "The site was not read."), "bad");
        // (a site's read replaces the colours, faces and logos and keeps the files; a Figma file's fills the free ones of the draft: its kit is the draft with them)
        adopt(got.figma ? got.kit : { ...got.kit, files: kit().files });
        note(got.figma ? `Read: ${got.note}. Check each colour and logo below, then save.` : ["Read. Check each colour and face below, then save.", ...(got.notes || [])].join(" "));
      } catch (e) { noAnswer(e, "The site was not read"); } finally { go.disabled = demo; }
    });
    function paint() {
      const k = kit();
      const free = ROLES.find((r) => !k.palette.some((p) => p.role === r)) || "muted";
      box.replaceChildren(
        h("p", { class: "muted small" }, "The brand's own look: every stage of a reel reads it, so its colours, faces and logo hold across the whole film. Read it from the site or a Figma file, then correct or add what it missed. Fonts, SVG and PNG logos, a PDF guide (its words are read), a GLB or FBX model, a Lottie or Rive animation and a motif clip (a ProRes 4444 or WebM with alpha keeps it) can all be sent. A Figma link needs your own Figma token in .env (FIGMA_TOKEN)."),
        fieldRow("Brand address or Figma file", h("div", { class: "brand-read" }, read, go), "https only; nothing is posted"),
        status,
        h("h3", {}, "Colours"), ...k.palette.map(colour),
        h("button", { type: "button", class: "btn", onclick: () => { k.palette.push({ hex: "#808080", role: free }); change(); paint(); } }, "Add a colour"),
        h("h3", {}, "Faces"), h("div", { class: "grid3" }, FACES.map(face)),
        h("h3", {}, "Logo"), h("div", { class: "grid2" }, LOGOS.map(logo)),
        h("h3", {}, "Pictures and other files"),
        k.shots.length ? h("div", { class: "brand-pics" }, k.shots.map((rel) => h("div", {}, picture(rel, "A picture of the brand"), drop("this picture", () => k.shots.splice(k.shots.indexOf(rel), 1))))) : null,
        ...k.files.map((f) => h("p", {}, h("b", {}, f.kind), ` ${f.file.split("/").pop()}${f.note ? `: ${f.note}` : ""} `, drop(f.file.split("/").pop(), () => k.files.splice(k.files.indexOf(f), 1)))),
        fieldRow("Send a file", sendIn("Send a brand file", "", null), "a font goes to the first free face, an SVG to the full logo, a picture to the brand's pictures"),
        h("h3", {}, "Sound"), sound(k));
    }
    // (the brand's voice, music taste and sonic logo, BRD-15: every reel's narrator, track and close read them)
    function sound(k) {
      k.voice = { narrator: "", own: false, clone: { voiceId: "", consent: false }, local: "", ...(k.voice || {}) };
      k.voice.clone = { voiceId: "", consent: false, ...(k.voice.clone || {}) };
      k.music = { likes: [], bpm: null, avoid: [], ...(k.music || {}) };
      const v = k.voice, m = k.music;
      const narrator = narratorSelect("None: each reel casts its own", { pick: v.narrator || "", "aria-label": "The brand's narrator" });
      narrator.addEventListener("change", () => { v.narrator = narrator.value; change(); });
      const hear = h("button", { type: "button", class: "btn", disabled: demo }, "Hear");
      hear.addEventListener("click", async () => {
        if (!narrator.value) return note("Pick a narrator to hear.", "bad");
        hear.disabled = true;
        note(`Speaking a sample in ${narrator.value}'s voice (a few seconds; a cent at most).`);
        try {
          const r = await api(`/api/voice/sample?${q({ name: narrator.value })}`);
          if (!r.ok) return note((await r.json()).error || "No sample.", "bad");
          new Audio(URL.createObjectURL(await r.blob())).play();
          note(`${narrator.value}'s sample.`);
        } catch (e) { noAnswer(e, "No sample"); } finally { hear.disabled = demo; }
      });
      const tick = (label, get, set) => { const el = h("input", { type: "checkbox", "aria-label": label }); el.checked = !!get(); el.addEventListener("change", () => { set(el.checked); change(); }); return h("label", { class: "check-row" }, el, h("span", {}, label)); };
      const words = (get, set, label) => textIn(() => get().join(", "), (x) => { set(x.split(",").map((w) => w.trim()).filter(Boolean).slice(0, 12)); change(); }, { label });
      const bpm = (i) => textIn(() => m.bpm?.[i] ?? "", (x) => { const b = [...(m.bpm || [null, null])]; b[i] = x; m.bpm = b.every((n) => Number.isFinite(n)) ? b : null; change(); }, { type: "number", label: i ? "Highest bpm" : "Lowest bpm" });
      return h("div", { class: "brand-sound" },
        fieldRow("Narrator", h("div", { class: "brand-read" }, narrator, hear), "every reel is read in this voice; none: each reel casts its own and auditions them"),
        tick("I read the scripts myself (record each reel's script on its Sound page)", () => v.own, (x) => { v.own = x; }),
        fieldRow("Cloned voice", textIn(() => v.clone.voiceId, (x) => { v.clone.voiceId = x.trim(); change(); }, { label: "An ElevenLabs voice id", mono: true }), "with your own ElevenLabs key only"),
        tick("The person whose voice this is has given written consent to clone it", () => v.clone.consent, (x) => { v.clone.consent = x; }),
        fieldRow("Music it likes", words(() => m.likes, (x) => { m.likes = x; }, "Genres, moods, artists or track titles, by commas"), "the track is picked beside these; a track named by its title may come back reel after reel"),
        fieldRow("Tempo", h("div", { class: "brand-read" }, bpm(0), bpm(1)), "bpm, or leave empty"),
        fieldRow("Music it avoids", words(() => m.avoid, (x) => { m.avoid = x; }, "Genres, moods or artists, by commas")),
        fieldRow("Sonic logo", h("div", { class: "brand-send" }, k.sonic ? h("span", { class: "muted small" }, `${k.sonic.split("/").pop()} `) : null, sendIn("Send the sonic logo", "sonic", "audio/*"), k.sonic ? drop("the sonic logo", () => { k.sonic = ""; }) : null), "laid under the logo at each reel's close, 8 s at most"));
    }
    paint();
    return box;
  }
  /**
   * The setup's steps, in docs/STUDIO.md's order: each a plain question, its fields filled with what config.js (or
   * channel.json) holds now, and the paths of the doctor's problems it fixes; `when` leaves out a step the channel does
   * not need (the product for a product reel, the stories for a story reel).
   */
  // (the setup's six parts, in its steps' order, and the steps a channel can leave as they are)
  const SETUP_PART = { topic: "The basics", identity: "The basics", brand: "The basics", form: "The basics", length: "The basics", audiences: "Your audience",
    subject: "Your subject", goal: "Your audience", product: "Your subject", stories: "Your subject", brief: "Your voice", persona: "Your voice", story: "Your voice", house: "Your voice", compliance: "Your voice", captions: "Your voice",
    accounts: "Accounts and research", research: "Accounts and research", profile: "Accounts and research", sources: "Accounts and research", chrome: "Accounts and research", tools: "This computer" };
  const SETUP_OPTIONAL = new Set(["brand", "brief", "persona", "story", "house", "goal", "compliance", "captions", "research", "profile", "sources", "chrome", "tools"]);
  function setupSteps(s, got) {
    const c = s.draft.channel;
    const t = s.draft.topics;
    c.subject ||= {};
    c.product ||= {};
    c.site ||= {};
    c.offer ||= {};
    const usesForm = (...names) => [c.form, ...(c.audiences || []).map((a) => a?.form)].some((f) => names.includes(f));
    const forms = () => h("div", { class: "forms-in", role: "radiogroup", "aria-label": "The kind of reel" }, got.forms.map((f) => {
      const r = h("input", { type: "radio", name: "form", value: f });
      r.checked = c.form === f;
      r.addEventListener("change", () => { if (r.checked) c.form = f; });
      return h("label", { class: "check-row" }, r, h("span", {}, h("b", {}, FORM_NAME[f] || f), h("span", { class: "muted small" }, ` ${got.formsAbout?.[f] || ""}`)));
    }));
    // (one a line, "name: what": a topic class's key as the doctor takes it, a-z, 0-9 and "-")
    const keyOf = (k) => k.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const classes = () => textIn(() => Object.entries(c.subject.classes || {}).map(([k, w]) => `${k}: ${w}`).join("\n"), (v) => {
      c.subject.classes = Object.fromEntries(linesOf(v).map((l) => { const [k, ...w] = l.split(":"); return [keyOf(k), w.join(":").trim()]; }).filter(([k, w]) => k && w));
    }, { area: true, rows: 3, placeholder: "behind-the-scenes: how the work gets made\nin-use: the product in someone's day" });
    const all = [
      { key: "topic", title: "About", ask: "What is the channel or brand about?", help: "One line about the subject (not the audience). Every writer reads it.", paths: ["channel.topic"],
        body: () => [fieldRow("Topic", textIn(() => c.topic, (v) => { c.topic = v; }, { area: true, rows: 2 }), "for example: specialty coffee and the people who roast it")] },
      { key: "identity", title: "Name", ask: "What is the brand called?", help: "The studio shows the name.", paths: ["channel.name"],
        body: () => [fieldRow("Name", nameIn(c))] },
      { key: "brand", title: "Brand kit", ask: "What does the brand look like?", help: "Give its address and the factory reads its colours, faces and logo from the site, then send what it missed: its fonts, a logo file, a PDF guide. Every reel is made inside this look. Skip it and the reels use the film's own.", paths: ["channel.brand"],
        body: () => [brandCard(c, { change: keepSetup })] },
      { key: "form", title: "Kind of reel", ask: "What kind of reel?", help: "Pick one. An audience can have its own kind later, on the Channel page.", paths: ["channel.form"], body: () => [forms()] },
      { key: "frame", title: "Frame", ask: "What shape should a reel be, and where is it posted?", help: "The frame is the film's shape, and the platforms it is made for. A film's length belongs to its kind of reel, and to each New reel.", paths: ["channel.frame", "channel.platforms"],
        body: () => [fieldRow("Frame", frameIn(c, got.frames), "9:16 fills a phone; 4:5 and 3:4 fill the feed; 16:9 is wide"),
          fieldRow("Made for", platformsIn(c), PLATFORMS_HINT)] },
      { key: "audiences", title: "Audiences", ask: "Who is it for?", help: "One to four groups, each with its share of the reels (the shares add up to 1, so 0.5 is half).", paths: ["channel.audiences"], body: () => [audienceEditor(c, ["who"])] },
      { key: "goal", title: "What the reels are for", ask: "What are the reels for?", help: "Trust, reach or both. Reach reels are broad, for strangers; trust reels show a mechanism or a proof, for followers.", paths: ["channel.goal"],
        body: () => [fieldRow("The reels are for", goalIn(c))] },
      { key: "subject", title: "Subject", ask: "What may a reel be about, and what is close but off subject?", help: "The rest of the subject, if you ever need it, is under Advanced on the Channel page.", paths: ["channel.subject"],
        body: () => [fieldRow("What a reel may be about", textIn(() => c.subject.scope, (v) => { c.subject.scope = v; }, { area: true, rows: 3 })), fieldRow("Close, but off subject", textIn(() => c.subject.nearMisses, (v) => { c.subject.nearMisses = v; }, { area: true, rows: 2 })),
          fieldRow("Kinds of topic", classes(), "at least one, one a line: a short name, a colon, then what a reel of this kind is about"),
          fieldRow("Your viewer's own world", textIn(() => (c.subject.viewerWorld || []).join("\n"), (v) => { c.subject.viewerWorld = linesOf(v); }, { area: true, rows: 2, placeholder: "your phone\nyour bill" }), "at least one, one a line: things the viewer would call theirs; a reel's payoff lands on them"),
          fieldRow("What is at stake for them", textIn(() => c.subject.stakes, (v) => { c.subject.stakes = v; }, { area: true, rows: 2 }), "what makes a reel matter to them")] },
      { key: "product", title: "Product", ask: "The product's name, address, logo, pages, release feeds and running app", help: "A product reel and a launch story end on it, and quote their facts from its own pages.", paths: ["channel.product"], when: () => usesForm("product", "launch-story", "launch", "testimonial", "teaser"),
        body: () => [h("div", { class: "grid2" }, fieldRow("Name", textIn(() => c.product.name, (v) => { c.product.name = v; })), fieldRow("Address", textIn(() => c.product.url, (v) => { c.product.url = v; }), "https://")),
          h("div", { class: "grid2" }, fieldRow("What do you sell?", selectIn(PRODUCT_KINDS, () => c.product.kind || "", (v) => { c.product.kind = v; }), "a piece of software, an object, a place, a service or a person (a coach, an artist)"),
            fieldRow("What does it look like in use?", textIn(() => c.product.inUse || "", (v) => { c.product.inUse = v; }), "one line: a barista pulling a shot, a customer in the chair, a dashboard filling up")), fieldRow("Logo file", textIn(() => c.product.logo, (v) => { c.product.logo = v; }), "a file in the factory folder"),
          fieldRow("Pages", textIn(() => (c.product.pages || []).join("\n"), (v) => { c.product.pages = linesOf(v); }, { area: true, rows: 3 }), "its own https pages, one a line"), fieldRow("Release feeds", textIn(() => (c.product.feeds || []).join("\n"), (v) => { c.product.feeds = linesOf(v); }, { area: true, rows: 2 }), "for a launch story: its https feeds"),
          h("div", { class: "grid2" }, fieldRow("The running app", textIn(() => c.product.app || "", (v) => { c.product.app = v.trim(); }), "its address, a local one too (http://localhost:3000): its real screens are recorded in use"),
            fieldRow("Never shown", textIn(() => (c.product.hide || []).join("\n"), (v) => { c.product.hide = linesOf(v); }, { area: true, rows: 2 }), "words blurred in every capture of the app, one a line (a name, a company); email addresses always are")),
          (() => { const b = h("input", { type: "checkbox", "aria-label": "This is a test account" }); b.checked = c.product.demo === true; b.addEventListener("change", () => { c.product.demo = b.checked; }); return h("label", { class: "check-row" }, b, h("span", {}, "The account signed in there is a test account: films may act on it (sign up, create, send), never pay, delete it or sign out")); })(),
          fieldRow("Your recordings", textIn(() => c.product.captures || "", (v) => { c.product.captures = v.trim(); }), "a folder in the factory folder of your own screen recordings and screenshots"),
          h("button", { type: "button", class: "btn", onclick: async (e) => { const r = await post("/api/app-login", { url: c.product.app || "" }); e.target.textContent = r.ok ? "A Chrome window is open: sign in, then close it" : (await r.json().catch(() => ({}))).error || "Not opened"; } }, "Sign in to the app once")] },
      { key: "stories", title: "Your stories", ask: "Your own true stories", help: "A story reel tells one of them, in your words: one .md or .txt file a story in this folder.", paths: ["channel.stories"], when: () => usesForm("story"),
        body: () => [fieldRow("Stories folder", textIn(() => c.stories, (v) => { c.stories = v; }), "a folder in the factory folder, like stories")] },
      { key: "brief", title: "Brand brief", ask: "Tone, words to use and avoid, colours and type to keep, topics never covered, the call to action", help: "Plain text, 4,000 characters at most. It stays on this computer.", paths: ["channel.brief"],
        body: () => [fieldRow("Brand brief", textIn(() => c.brief, (v) => { c.brief = v; }, { area: true, rows: 12, mono: true }))] },
      { key: "persona", title: "Point of view", ask: "What does the channel stand for?", help: "Not a character on screen: the point of view every writer of your reels writes from. It picks the side a reel takes and what the hook pushes against. A sentence or two each.", paths: ["channel.persona"],
        body: () => personaRows(c) },
      { key: "story", title: "Brand story", ask: "What is your brand's story?", help: "Your customer and what stands in their way, what you stand for, why you exist and the change you promise. Not a character on screen: the ground every story on your channel stands on, and the proposition it is held to. The research drafts it from your own pages: edit it, or leave it empty.", paths: ["channel.story"],
        body: () => storyRows(c) },
      { key: "house", title: "House rules", ask: "Anything every reel must have?", help: "A recurring character, the kits every reel uses, the kinds of reel, a world every story lives in: your word binds every reel. Skip it and each reel is free.", paths: ["channel.house"],
        body: () => houseRows(c, got) },
      { key: "compliance", title: "Compliance", ask: "What must every reel carry, and what must it never say?", help: "Your subject is regulated: a required line (like \"Capital at risk\") sits in every caption and on the last line, and a forbidden word or phrase is refused before a reel is made. Leave both empty if none applies.", paths: ["channel.compliance"], when: () => REGULATED.test(`${c.topic || ""} ${c.subject.scope || ""}`),
        body: () => complianceRows(c) },
      { key: "captions", title: "Captions", ask: "A line the caption may end with, and a comment offer", help: "Add an offer only if someone really sends it. With no keyword, a reel promises nothing and its caption ends on a question.", paths: ["channel.site", "channel.offer"],
        body: () => [h("div", { class: "grid2" }, fieldRow("Site line", textIn(() => c.site.line, (v) => { c.site.line = v; }), "a plain line, no #hashtag or @handle"), fieldRow("Every", textIn(() => c.site.every, (v) => { c.site.every = v; }, { type: "number" }), "one caption in this many (0: never)")),
          h("div", { class: "grid3" }, fieldRow("Comment keyword", textIn(() => c.offer.keyword, (v) => { c.offer.keyword = v; })), fieldRow("What it sends", textIn(() => c.offer.sends, (v) => { c.offer.sends = v; })), fieldRow("How", textIn(() => c.offer.how, (v) => { c.offer.how = v; })))] },
      { key: "accounts", title: "Your accounts", ask: "The brand's own accounts", help: "One handle per platform, without @. Stay logged in to them in your normal Chrome: reels post to the Instagram one, and the research reads them all.", paths: ["channel.accounts"],
        body: () => accountRows(c) },
      { key: "research", title: "Research", ask: "Research your account and your market (optional)", help: "Claude in Chrome reads your accounts, your competitors' best posts and where your audience talks, then suggests a brief, a point of view and a profile of each audience for you to accept. About an hour, in the background. Skip it and everything else works.", paths: [],
        body: () => [researchCard(s.draft, { onApplied: (next) => { s.draft = { ...next, stamp: s.draft.stamp }; s.paint(); } })] },
      { key: "profile", title: "In their words", ask: "The audience in their own words", help: "Their life and problem, what they tried, why they doubt, what they want, and how aware they are. The judges and the topic picker read it.", paths: [], body: () => [audienceEditor(c, ["profile"])] },
      { key: "sources", title: "Sources", ask: "The public feeds and subreddits of your competitors and your market", help: "Where each audience's questions come from. Leave them and the factory uses its own.", paths: ["topics"],
        body: () => [audienceEditor(c, ["sources"]), h("div", { class: "grid2" }, fieldRow("Channel subreddits", textIn(() => (t.subreddits || []).join(", "), (v) => { t.subreddits = listOf(v); }), "comma separated"), fieldRow("Channel feeds", textIn(() => (t.feeds || []).join("\n"), (v) => { t.feeds = listOf(v); }, { area: true, rows: 3 }), "one https address a line"))] },
      { key: "chrome", title: "Claude in Chrome", ask: "Is Claude in Chrome connected, and are you logged in?", help: "The Claude in Chrome extension lets the factory use your own Chrome: to post, and to read (everything else only reads). Check my logins says, site by site, whether that Chrome is logged in.", paths: [],
        body: () => [loginsCard(() => c.accounts?.instagram), h("h3", {}, "What uses it"), kv([
          ["Posting", "posts from your normal Chrome, logged in as your Instagram handle"],
          ["Research", "reads your accounts, your competitors and where your audience talks, read only, and your posted reels' numbers"]])] },
      { key: "tools", title: "This computer", ask: "Does this computer have every tool a reel needs?", help: "The doctor's checks of the tools: each one missing has an Install button that runs this system's own installer (it may ask for your password), with its progress here. npm run setup offered the same in the terminal.", paths: [],
        body: () => [toolsCard()] },
      { key: "save", title: "Save", ask: "Check and save", help: "Every answer is checked first. Nothing is saved while one fails, and each problem says how to fix it.", paths: [], body: () => [s.problems || h("p", {}, "Save keeps your answers on this computer. You can change any of them later on the Channel page."),
        // (what the agent filled, each part with its why and the way back to it)
        ...(Object.keys(s.filled || {}).length ? [h("h3", {}, "What the agent filled"), h("ul", { class: "filled-list" }, AGENT_ORDER.filter((k) => s.filled[k]).map((k) => h("li", {}, h("button", { type: "button", class: "link", onclick: () => s.go(k) }, all.find((x) => x.key === k).title), h("span", { class: "muted small" }, s.filled[k]))))] : [])] },
    ];
    return all.filter((x) => !x.when || x.when()).map((x) => ({ ...x, part: SETUP_PART[x.key] || null, optional: SETUP_OPTIONAL.has(x.key) }));
  }
  /** The step that fixes a problem at the doctor's `path` (the profile by its own fields). */
  function stepFor(steps, path) {
    const by = (k) => steps.find((x) => x.key === k);
    if (/\.(profile|awarenessStage)\b/.test(path)) return by("profile");
    if (/^channel\.audiences\[\d+\]\.(feeds|subreddits)/.test(path)) return by("sources");
    return steps.find((x) => x.paths.some((p) => path === p || path.startsWith(`${p}.`) || path.startsWith(`${p}[`))) || null;
  }
  /** The live preview: what the reels' prompts will say of the draft (the server builds it by the prompts' own code). */
  function previewPane() {
    const title = h("summary", {}, h("h2", {}, "Preview: how the factory names your channel"));
    // (folded: asked for only while it is open)
    const box = h("details", { class: "card fold preview" }, title, empty("Fill in a step to see it."));
    let timer = null;
    let last = null;
    box.addEventListener("toggle", () => { if (box.open && last) update(last); });
    const update = (draft) => {
      last = draft;
      if (!box.open) return;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const r = await post("/api/channel/preview", draft);
          if (!r.ok) return;
          const p = await r.json();
          box.replaceChildren(title, h("p", { class: "muted small" }, `The factory calls it ${p.channel || "(no topic yet)"}.`));
        } catch { /* the next edit tries again */ }
      }, 350);
    };
    return { el: box, update };
  }
  async function setupPage() {
    let got;
    try { got = await getJson("/api/channel"); } catch (e) { failedPage("setup", "The channel", e); return; }
    if (page !== "setup") return;
    // (path: null until the owner picks one, "agent" or "manual"; the agent's phase: "ask", "wait", then "review")
    const s = setupDraft ||= keptSetup() || { draft: { channel: structuredClone(got.channel), topics: structuredClone(got.topics), stamp: got.stamp }, at: "topic", entered: null, problems: null, path: null, phase: null, filled: {} };
    const preview = previewPane();
    const demo = state?.mode === "demo";
    const head = (lede) => h("header", { class: "reel-head" }, h("div", {}, eyebrow(got.saved ? "Saved: change anything you like" : "Nothing saved yet"), h("h1", { class: "display" }, "Set up your channel"), h("p", { class: "lede" }, lede)),
      h("div", { class: "choices" }, h("button", { type: "button", class: "btn ghost", onclick: () => { markSetupSeen(); location.hash = "#/"; } }, "Not now")));
    s.paint = () => {
      keepSetup();
      if (!s.path) return choosePath(s, head);
      if (s.path === "agent" && s.phase !== "review") return agentSetup(s, head, demo);
      const steps = setupSteps(s, got);
      const i = Math.max(0, steps.findIndex((x) => x.key === s.at));
      const step = steps[i];
      s.at = step.key;
      // (Skip puts the step back as it was when the owner came to it)
      s.entered ||= JSON.stringify(s.draft);
      const go = s.go = (k) => { s.at = k; s.entered = null; s.paint(); window.scrollTo({ top: 0 }); };
      const save = async () => {
        try {
          const r = await post("/api/channel", s.draft);
          const body = await r.json();
          if (!r.ok) {
            s.problems = problemList(body.problems || [{ path: "", problem: body.error }], (p) => { const x = stepFor(steps, p.path); return x && { title: x.title, go: () => go(x.key) }; });
            return go("save");
          }
          markSetupSeen();
          resetSetup();
          wear(body.channel.name);
          toast("Saved: the next reel uses it. Change any of it here, any time.");
          location.hash = "#/channel";
        } catch (e) { noAnswer(e, "Not saved"); }
      };
      const filled = s.filled || {};
      // (the steps in six short parts, each part a heading over its steps; one the agent filled carries a violet dot)
      const nav = h("ol", { class: "setup-steps" }, steps.flatMap((x, j) => [x.part && x.part !== steps[j - 1]?.part ? h("li", { class: "part", "aria-hidden": "true" }, x.part) : null,
        h("li", { class: [j === i ? "on" : j < i ? "past" : "", x.part ? "" : "alone", filled[x.key] ? "filled" : ""].join(" ").trim() || null }, h("button", { type: "button", class: "link", "aria-current": j === i ? "step" : null, onclick: () => go(x.key) }, x.title, x.optional ? h("span", { class: "sr" }, " (optional)") : null, filled[x.key] ? h("span", { class: "sr" }, " (filled by the agent)") : null))]));
      const bar = h("div", { class: "setup-progress", role: "progressbar", "aria-label": "How far through the setup", "aria-valuemin": "1", "aria-valuemax": String(steps.length), "aria-valuenow": String(i + 1) }, h("i"));
      bar.firstChild.style.width = `${Math.round((100 * (i + 1)) / steps.length)}%`;
      const body = h("section", { class: "card setup-body" }, bar, eyebrow(step.part, `${i + 1} of ${steps.length}`, step.optional ? "optional" : null), h("h2", { class: "ask" }, step.ask), h("p", { class: "muted" }, step.help),
        filled[step.key] ? filledMark(filled[step.key]) : null, step.body(),
        h("div", { class: "choices" },
          i > 0 ? h("button", { type: "button", class: "btn ghost", onclick: () => go(steps[i - 1].key) }, "Back") : null,
          step.key === "save" ? null : h("button", { type: "button", class: "btn ghost", onclick: () => { s.draft = JSON.parse(s.entered); go(steps[i + 1].key); } }, "Skip"),
          step.key === "save" ? h("button", { type: "button", class: "btn primary big", disabled: demo, onclick: save }, "Save the channel") : h("button", { type: "button", class: "btn primary", onclick: () => go(steps[i + 1].key) }, "Next")));
      body.addEventListener("input", () => { preview.update(s.draft); keepSetup(); });
      body.addEventListener("change", () => preview.update(s.draft));
      body.addEventListener("click", () => preview.update(s.draft));
      $main.replaceChildren(head(Object.keys(filled).length ? "The agent filled the parts marked in violet. Check each one and change anything you like: nothing is kept until you press Save."
        : "Plain questions in six short parts, each already filled with a good starting answer. Skip anything; you can change it all later on the Channel page."),
        h("div", { class: "setup" }, nav, h("div", { class: "setup-main" }, body, preview.el)));
      preview.update(s.draft);
    };
    s.paint();
  }
  /** "Filled by the agent" and its one line of why (where research gave none, a starting answer from the topic says so). */
  const filledMark = (why) => h("p", { class: "filled-by" }, badge("Filled by the agent", "run"), h("span", {}, why));
  /** The setup's start: the agent's path (recommended) or every question by hand. */
  function choosePath(s, head) {
    const go = (path) => { s.path = path; s.phase = path === "agent" ? "ask" : null; s.at = "topic"; s.paint(); window.scrollTo({ top: 0 }); };
    $main.replaceChildren(head("Two ways in. Either way you check every answer, and nothing is kept until you press Save."),
      h("div", { class: "paths" },
        h("section", { class: "tile path purple-mesh", "data-mesh": true, "aria-labelledby": "path-agent" }, eyebrow("Recommended"), h("h2", { id: "path-agent" }, "Let the agent set it up"),
          h("p", { class: "lede" }, "Answer a few questions only you can answer. The agent researches the rest in your Chrome, read only, and fills it in for you to check."),
          h("p", { class: "small" }, "About five questions, then up to an hour in the background. You can leave and come back."),
          h("div", { class: "choices" }, h("button", { type: "button", class: "btn primary big", onclick: () => go("agent") }, "Let the agent set it up"))),
        h("section", { class: "tile path", "aria-labelledby": "path-manual" }, eyebrow("Every question"), h("h2", { id: "path-manual" }, "Answer every question myself"),
          h("p", { class: "lede" }, "About fifteen short questions in six parts, each with a starting answer you can keep or change."),
          h("div", { class: "choices" }, h("button", { type: "button", class: "btn big", onclick: () => go("manual") }, "Answer them myself")))));
  }
  // (the research's sessions as the page names them; the brand's only when the owner gave their accounts or pages)
  // (the steps the agent fills, in the setup's order: the review starts on the first one it filled)
  const AGENT_ORDER = ["brand", "form", "audiences", "goal", "subject", "brief", "persona", "story", "captions", "profile", "sources"];
  /**
   * The setup's agent path. "ask": only the questions research cannot answer (lib/research.js says why these); "wait":
   * the research running in the studio, its session's last lines read every few seconds (the owner may leave: it goes on while the
   * studio runs, and the draft is kept in this browser); then its answers laid on the draft (POST /api/research/fill)
   * and the owner checks them step by step. No Chrome or no Claude: said plainly, with starting answers or every
   * question by hand.
   */
  function agentSetup(s, head, demo) {
    const c = s.draft.channel;
    c.product ||= {};
    c.offer ||= {};
    const a = s.ask ||= { own: "", competitors: "", communities: "" };
    const box = h("section", { class: "card setup-body agent-setup" });
    $main.replaceChildren(head(s.phase === "ask" ? "A few questions only you can answer. The agent researches the rest and fills it in for you to check." : "The agent is researching. You can leave this page: your answers are filled in when you come back."), box);
    const manual = () => { s.path = "manual"; s.phase = null; s.at = "topic"; s.paint(); };
    const fillIn = async (research) => {
      try {
        const r = await post("/api/research/fill", { channel: s.draft.channel, topics: s.draft.topics, research });
        const next = await r.json();
        if (!r.ok) { toast(next.error || "Not filled.", "bad"); return; }
        Object.assign(s, { draft: { channel: next.channel, topics: next.topics, stamp: s.draft.stamp }, filled: next.filled, phase: "review", entered: null, at: AGENT_ORDER.find((k) => next.filled[k]) || "save" });
        toast(research ? "Filled in by the agent: check each part, then save." : "Filled with starting answers: check each part, then save.");
        s.paint();
        window.scrollTo({ top: 0 });
      } catch (e) { noAnswer(e, "Not filled"); }
    };
    if (s.phase === "ask") {
      const area = (k, rows, placeholder) => textIn(() => a[k], (v) => { a[k] = v; keepSetup(); }, { area: true, rows, placeholder });
      const problem = h("div", { role: "alert" });
      const start = h("button", { type: "button", class: "btn primary big", disabled: demo }, "Start the research");
      start.addEventListener("click", async () => {
        if (!String(c.topic || "").trim()) { problem.replaceChildren(h("div", { class: "banner bad" }, h("p", {}, badge("Not yet", "bad"), " Say what the channel is about first: every search starts from it."))); return; }
        start.disabled = true;
        start.textContent = "Starting…";
        try {
          const r = await post("/api/research", { setup: true, topic: c.topic, platforms: c.platforms, accounts: c.accounts || {}, own: linesOf(a.own), competitors: linesOf(a.competitors), communities: listOf(a.communities), product: { name: c.product.name, url: c.product.url } });
          const body = await r.json();
          if (!r.ok) { problem.replaceChildren(h("div", { class: "banner bad" }, h("p", {}, badge("Not started", "bad"), ` ${body.error || "The research did not start."}`))); return; }
          s.phase = "wait";
          s.paint();
        } catch (e) { noAnswer(e, "The research did not start"); } finally { start.disabled = demo; start.textContent = "Start the research"; }
      });
      box.replaceChildren(eyebrow("Only you can answer these"), h("h2", { class: "ask" }, "A few questions first"),
        h("p", { class: "muted" }, "The agent works out the rest from your market: who your audience is, the subject, the kind and length of reel, your voice and your sources."),
        fieldRow("What is the channel or brand about?", textIn(() => c.topic, (v) => { c.topic = v; keepSetup(); }, { area: true, rows: 2 }), "one line about the subject, not the audience: every search starts from it"),
        fieldRow("Name", nameIn(c)),
        h("h3", {}, "Your accounts"), h("p", { class: "muted small" }, "One handle per platform, without @. The agent reads what your best posts do."), ...accountRows(c),
        h("h3", {}, "What you already know (optional)"),
        h("div", { class: "grid3" }, fieldRow("Your own pages", area("own", 2, "https://your-site.example"), "your site and pages, one a line"),
          fieldRow("Competitors", area("competitors", 3, "A rival https://www.instagram.com/a-rival/"), "a name, an address or both, one a line; it finds more"),
          fieldRow("Where your audience talks", area("communities", 2, "r/AskBaking"), "r/name or addresses; it finds more")),
        h("details", { class: "fold", open: !!(c.product.name || c.offer.keyword) }, h("summary", {}, "If you sell something (optional)"),
          h("div", { class: "grid2" }, fieldRow("What you sell", textIn(() => c.product.name, (v) => { c.product.name = v; })), fieldRow("Its address", textIn(() => c.product.url, (v) => { c.product.url = v; }), "https://")),
          h("div", { class: "grid3" }, fieldRow("Comment keyword", textIn(() => c.offer.keyword, (v) => { c.offer.keyword = v; }), "a word a viewer comments"), fieldRow("What it sends", textIn(() => c.offer.sends, (v) => { c.offer.sends = v; })), fieldRow("How", textIn(() => c.offer.how, (v) => { c.offer.how = v; }))),
          h("p", { class: "muted small" }, "Name an offer only if someone really sends it.")),
        problem,
        h("p", { class: "muted small" }, "Claude in Chrome reads public pages in your own Chrome, read only: it never logs in, posts, comments, follows or fills a form. It is told your topic, your handles and the pages above, never your name or e-mail."),
        h("div", { class: "choices" }, h("button", { type: "button", class: "btn ghost", onclick: () => { s.path = null; s.paint(); } }, "Back"), h("button", { type: "button", class: "btn ghost", onclick: manual }, "Answer every question myself"), start));
      return;
    }
    // (the wait: the research's progress, or why it could not run and the ways on)
    const status = h("div", { role: "status" });
    box.replaceChildren(eyebrow("The agent is researching"), h("h2", { class: "ask" }, "Researching your market"), status);
    // (what the session does now, its last lines as the Making tab shows a film's)
    const progress = (last, lines = []) => [lines.length ? h("ol", { class: "notes small" }, lines.map((l) => h("li", {}, l.kind === "tool" ? h("code", {}, l.text) : l.text))) : empty("The session is starting."),
      h("p", { class: "muted small" }, `Started ${when(last.at)}. It takes up to an hour. You can leave this page or close the tab: it goes on while the studio runs, and your answers are filled in when you come back.`)];
    const why = (last) => (last.status === "stopped" ? "The studio was closed while it researched."
      : last.why ? `It stopped: ${last.why}.` : "The research did not finish.");
    const poll = async () => {
      if (!status.isConnected) return;
      let got;
      try { got = await getJson("/api/research"); } catch { status.replaceChildren(empty("The studio is not answering: it tries again in a moment.")); setTimeout(poll, 8000); return; }
      const last = got.last || {};
      if (got.running) { status.replaceChildren(...progress(last, got.lines)); setTimeout(poll, 4000); return; }
      if (last.status === "done") { status.replaceChildren(empty("Filling in your answers.")); return fillIn(true); }
      box.replaceChildren(eyebrow("The agent's research"), h("h2", { class: "ask" }, "The agent could not research"), status);
      $main.querySelector(".reel-head .lede").textContent = "No research this time: you can still have the agent's parts filled in, or answer them yourself.";
      status.replaceChildren(h("div", { class: "banner warn" }, h("p", {}, badge("Not researched", "warn"), ` ${why(last)}`)),
        h("p", {}, "You can still go on: fill the agent's parts with starting answers from your topic and check them, or answer every question yourself."),
        h("div", { class: "choices" }, h("button", { type: "button", class: "btn primary", onclick: () => fillIn(false) }, "Fill with starting answers"),
          h("button", { type: "button", class: "btn", onclick: manual }, "Answer every question myself"),
          h("button", { type: "button", class: "btn ghost", onclick: () => { s.phase = "ask"; s.paint(); } }, "Try again")));
    };
    poll();
  }

  // ---- Check my logins (POST /api/logins): one read-only Claude in Chrome session of a few minutes that says, site by
  // site, whether the owner's normal Chrome is logged in; one check at a time, kept across pages (a second press joins it)
  let loginsCheck = null;
  // (the last check this page made, shown again when its card is made again)
  let loginsLast = null;
  /** A doctor's line of the logins: "<Site> login", or "logins" when no browser is connected. */
  const isLogin = (r) => / login$/.test(r.name) || r.name === "logins";
  function loginRows(lines) {
    return h("ul", { class: "checks logins" }, lines.map((r) => {
      const site = r.name === "logins" ? "Claude in Chrome" : r.name.replace(/ login$/, "");
      const [word, kind] = r.level === "PASS" ? ["Logged in", "ok"] : r.level !== "WARN" ? ["Not checked", "plain"] : r.name === "logins" ? ["Not connected", "warn"] : /logged out/.test(r.detail) ? ["Logged out", "warn"] : ["Needs a look", "warn"];
      return h("li", { class: `c-${kind}` }, badge(word, kind), h("div", {}, h("div", { class: "t" }, site), r.detail ? h("div", { class: "why" }, r.detail) : null, r.fix && r.level !== "PASS" ? h("div", { class: "fix" }, `For better reels: ${r.fix}`) : null));
    }));
  }
  /**
   * The logins card (the setup's Claude in Chrome step and the Machine page): its button, the check's progress and its
   * lines; `el.last(lines)` shows the last saved check. `handle`: the setup's draft Instagram handle, not saved yet, so
   * the check reads that account's type (a business account gets no trending track).
   */
  function loginsCard(handle = () => "") {
    const list = h("div", {}, loginsLast ? loginRows(loginsLast.results) : empty("Not checked from here yet."));
    const note = h("p", { class: "small muted", role: "status" });
    const btn = h("button", { type: "button", class: "btn primary", disabled: state?.mode === "demo" }, "Check my logins");
    const wait = (check) => {
      btn.disabled = true;
      btn.textContent = "Checking…";
      note.classList.add("working");
      note.textContent = "Claude in Chrome is opening each site in your normal Chrome, read only. It takes a few minutes: you can keep working, and the result shows here.";
      check.then((got) => { loginsLast = got; list.replaceChildren(loginRows(got.results)); note.textContent = `Checked ${when(got.at)}.`; },
        (e) => { if (e?.status !== 401) note.textContent = `The check did not finish: ${e?.status ? e.message : "the studio is not answering"}.`; })
        .finally(() => { note.classList.remove("working"); btn.disabled = state?.mode === "demo"; btn.textContent = "Check again"; });
    };
    btn.addEventListener("click", () => {
      loginsCheck ||= getJson("/api/logins", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ instagram: handle() || "" }) }).finally(() => { loginsCheck = null; });
      wait(loginsCheck);
    });
    if (loginsCheck) wait(loginsCheck);
    const el = h("section", { class: "card logins-card", "aria-labelledby": "logins-title" }, h("div", { class: "card-head" }, h("h2", { id: "logins-title" }, "Your logins"), btn),
      h("p", { class: "muted small" }, "Claude in Chrome reads Instagram (as the brand account), TikTok, X, Pinterest and Google Search Console in your normal Chrome, read only. Logged out, each still works as any visitor sees it; logged in, the reels get more to work with."),
      note, list);
    el.last = (lines) => { if (!loginsCheck && !loginsLast && lines.length) list.replaceChildren(loginRows(lines)); };
    return el;
  }

  /** The setup's tools step: the doctor's lines of the tools and what installs them, those to fix first, each with its Install. */
  function toolsCard() {
    const list = h("div", {}, skeleton());
    const load = async () => {
      let got;
      try { got = await getJson("/api/doctor"); } catch (e) { list.removeAttribute("aria-busy"); list.replaceChildren(empty(`The checks could not run: ${e?.status ? e.message : "the studio is not answering"}.`)); return; }
      const tools = got.results.filter((r) => r.tool);
      const todo = tools.filter((r) => r.level !== "PASS");
      list.replaceChildren(h("p", { class: "counter" }, todo.length ? `${todo.length} to install or fix · ${tools.length - todo.length} ready` : `All ${tools.length} ready`),
        todo.length ? rows(todo, { running: got.installing, done: load }) : "",
        tools.length > todo.length ? h("details", { class: "passed" }, h("summary", {}, `${tools.length - todo.length} ready`), rows(tools.filter((r) => r.level === "PASS"))) : "");
    };
    load();
    return h("section", { class: "card" }, h("div", { class: "card-head" }, h("h2", {}, "Tools"), h("button", { type: "button", class: "btn", onclick: () => load() }, "Check again")), list);
  }

  // ---- the machine page: the doctor's checks (lib/doctor.js), each with its fix, and the logins ----------------------
  const LEVEL = { FAIL: ["Must fix", "bad"], WARN: ["Advice", "warn"], INFO: ["Info", "plain"], PASS: ["OK", "ok"] };
  async function machinePage() {
    const list = h("div", { class: "card", "aria-busy": "true" }, h("p", { class: "muted small", role: "status" }, "Checking this computer: about a minute."), skeleton());
    const logins = loginsCard();
    $main.replaceChildren(
      h("header", { class: "reel-head" }, h("div", {}, h("h1", { class: "display" }, "Machine"),
        h("p", { class: "lede" }, "What this computer has for making reels: its tools, keys and settings, the library, and the sites your Chrome is logged in to. Anything that stops a reel comes first, with how to fix it."))),
      list, qualityCard(), claudeCard(), projectCard(), reportsCard(), logins);
    let got;
    try { got = await getJson("/api/doctor"); } catch (e) { list.replaceChildren(empty(`The checks could not run: ${e?.status ? e.message : "the studio is not answering"}.`), h("div", { class: "choices" }, h("button", { type: "button", class: "btn", onclick: () => machinePage() }, "Try again"))); return; }
    if (page !== "machine") return;
    list.removeAttribute("aria-busy");
    logins.last(got.results.filter(isLogin));
    const results = got.results.filter((r) => !isLogin(r));
    const n = (l) => results.filter((r) => r.level === l).length;
    const order = ["FAIL", "WARN", "INFO", "PASS"];
    list.replaceChildren(
      h("div", { class: "card-head" }, h("div", {}, h("h2", {}, n("FAIL") ? `${n("FAIL")} to fix before a reel can start` : "Ready to make reels"),
        h("p", { class: "counter" }, `${n("PASS")} OK · ${n("WARN")} advice · ${n("FAIL")} to fix · checked ${when(got.at)}`)),
        h("button", { type: "button", class: "btn", onclick: () => machinePage() }, "Check again")),
      // (what stops a run first, then the advice and the facts; what passed folded under them)
      rows([...results].filter((r) => r.level !== "PASS").sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level)), { running: got.installing }),
      n("PASS") ? h("details", { class: "passed" }, h("summary", {}, `${n("PASS")} checks passed`), rows(results.filter((r) => r.level === "PASS"))) : null);
  }
  // (how the Claude calls sign in, lib/opus.js auth: the plan, or the Anthropic API key in .env, and the daily cap for carrying a plan limit on the key)
  function claudeCard() {
    const onKey = h("input", { type: "checkbox", "aria-label": "Run on my Anthropic API key" });
    const cap = h("input", { type: "number", min: "0", max: "10000", step: "any", inputmode: "decimal" });
    const problem = h("p", { class: "small bad-text", role: "alert" });
    getJson("/api/settings").then((s) => { onKey.checked = s.claude === "apiKey"; cap.value = String(s.keyUsdDay); }, () => {});
    const save = async (ev) => {
      ev.preventDefault();
      problem.textContent = "";
      try {
        const r = await post("/api/settings", { claude: onKey.checked ? "apiKey" : "plan", keyUsdDay: Number(cap.value) || 0 });
        if (!r.ok) { problem.textContent = (await r.json()).error || "Not saved"; return; }
        toast(onKey.checked ? "The calls run on your API key." : "The calls run on your Claude plan.");
        machinePage();
      } catch (e) { noAnswer(e, "Not saved"); }
    };
    return h("form", { class: "card", onsubmit: save }, h("div", { class: "card-head" }, h("h2", {}, "Claude: your plan or an API key")),
      h("p", {}, "Every Claude step runs Claude Code on your Claude plan. You can run it on an Anthropic API key (ANTHROPIC_API_KEY in .env, from platform.claude.com) instead, or keep the plan and let the key carry a run past a plan limit, up to a daily cap, instead of waiting. A key is paid from the Console's own credits: a Max or Team plan's monthly API credits do not pay for Claude Code. A key that is missing or refused never stops a run: it goes on the plan."),
      h("div", { class: "sched-row" }, h("label", { class: "switch" }, onKey, h("span", { "aria-hidden": "true" })), h("span", {}, "Run on my Anthropic API key")),
      fieldRow("Past a plan limit, USD a day", cap, "On the plan: what the key may spend a day carrying a run past a plan limit. 0 waits for the plan."),
      problem,
      h("div", { class: "choices" }, h("button", { type: "submit", class: "btn primary" }, "Save")));
  }
  // (the most a film's project export may hold, STU-4: its source is kept beside the reel as project.zip, so a posted film is a cheap re-render)
  function projectCard() {
    const cap = h("input", { type: "number", min: "0", max: "20000", step: "any", inputmode: "decimal", "aria-label": "The most a film's project may hold, in megabytes" });
    const problem = h("p", { class: "small bad-text", role: "alert" });
    getJson("/api/settings").then((s) => { cap.value = String(s.projectMB); }, () => {});
    const save = async (ev) => {
      ev.preventDefault();
      problem.textContent = "";
      try {
        const r = await post("/api/settings", { projectMB: Number(cap.value) });
        if (!r.ok) { problem.textContent = (await r.json()).error || "Not saved"; return; }
        toast("Saved: the next film's project keeps to it.");
      } catch (e) { noAnswer(e, "Not saved"); }
    };
    return h("form", { class: "card", onsubmit: save }, h("div", { class: "card-head" }, h("h2", {}, "Project files")),
      h("p", {}, "Every film keeps its project beside the reel (project.zip: its code, plans, narration, music and the material it used), so a film that was posted can be re-rendered later. A project over this size leaves out its biggest material files first, and its README says which; they are fetched again from their sources. Your own footage is never in it: it stays whole until you delete the job."),
      fieldRow("Most a project may hold, MB", cap, "300 by default; 0 keeps no project."),
      problem,
      h("div", { class: "choices" }, h("button", { type: "submit", class: "btn primary" }, "Save")));
  }
  // (the reel-quality switches, lib/checkpoints.js QUALITY: each on unless turned off, with setup's own line, and the
  // Instagram account's type: a business account gets no trending track, and the page says what that loses)
  const QUALITY_NAMES = { downloadFilms: "Download reference films for study", viewPlatforms: "Research and viewing on Instagram, X and YouTube", aiLabel: "AI mark and Instagram's AI label", autoResearch: "Research starts by itself" };
  // (setup's line opens with the switch's own name, which the page shows beside it already)
  const unlabelled = (said, name) => { const rest = said.startsWith(name) ? said.slice(name.length).replace(/^:?\s*/, "") : said; return rest.charAt(0).toUpperCase() + rest.slice(1); };
  function qualityCard() {
    const body = h("div", {}, skeleton());
    const paint = (s) => {
      const toggle = (k) => {
        const on = h("input", { type: "checkbox", "aria-label": QUALITY_NAMES[k] });
        on.checked = s[k] !== false;
        on.addEventListener("change", async () => {
          try {
            const r = await post("/api/settings", { [k]: on.checked });
            if (!r.ok) { on.checked = !on.checked; toast((await r.json()).error || "Not saved", "bad"); return; }
            toast(`${QUALITY_NAMES[k]}: ${on.checked ? "on" : "off"}.`);
          } catch (e) { on.checked = !on.checked; noAnswer(e, "Not saved"); }
        });
        return h("div", {}, h("div", { class: "sched-row" }, h("label", { class: "switch" }, on, h("span", { "aria-hidden": "true" })), h("span", {}, QUALITY_NAMES[k])),
          h("p", { class: "small muted" }, unlabelled(s.quality?.said?.[k] || "", QUALITY_NAMES[k])));
      };
      const account = h("select", { "aria-label": "Your Instagram account type" }, ...[["", "Not known (made as for a creator)"], ["creator", "Creator"], ["personal", "Personal"], ["business", "Business"]].map(([v, t]) => h("option", { value: v }, t)));
      account.value = s.igAccount || "";
      account.addEventListener("change", async () => {
        try {
          const r = await post("/api/settings", { igAccount: account.value });
          if (!r.ok) { toast((await r.json()).error || "Not saved", "bad"); return; }
          paint(await r.json());
        } catch (e) { noAnswer(e, "Not saved"); }
      });
      // (the schedule, lib/checkpoints.js reelEvery: off unless set)
      // (a pick of the usual rhythms, never a number to type: a schedule set some other way (1-60 days) keeps its own entry)
      const days = Number(s.reelEvery) || 0;
      const rhythms = [[0, "Off: each reel starts from New reel"], [1, "Every day"], [2, "Every 2 days"], [3, "Every 3 days"], [7, "Every week"], [14, "Every 2 weeks"], [30, "Every month"]];
      if (!rhythms.some(([d]) => d === days)) rhythms.push([days, `Every ${days} days`]);
      const every = h("select", { "aria-label": "Make a reel by itself" }, rhythms.sort((a, b) => a[0] - b[0]).map(([d, t]) => h("option", { value: String(d) }, t)));
      every.value = String(days);
      let saved = every.value;
      every.addEventListener("change", async () => {
        try {
          const r = await post("/api/settings", { reelEvery: Number(every.value) });
          if (!r.ok) { every.value = saved; toast((await r.json()).error || "Not saved", "bad"); return; }
          saved = every.value;
          toast(Number(every.value) ? `A reel by itself ${every.selectedOptions[0].textContent.toLowerCase()}: picked from your channel and the day's research, then made.` : "No reel by itself: each starts from New reel.");
        } catch (e) { every.value = saved; noAnswer(e, "Not saved"); }
      });
      body.replaceChildren(...Object.keys(QUALITY_NAMES).map(toggle),
        fieldRow("A reel by itself", every, "Off, the default. On, the studio picks the next reel from your channel, its research and the day's trends, then makes it while it is open; posting stays behind its own switch."),
        fieldRow("Instagram account", account, s.igAccount ? "as you set it" : s.quality?.account ? `the login check read it as ${s.quality.account}` : "the login check has not read it yet"),
        s.quality?.businessNote ? h("p", { class: "banner warn" }, s.quality.businessNote) : "");
    };
    getJson("/api/settings").then(paint, () => body.replaceChildren(empty("The settings could not be read.")));
    return h("div", { class: "card" }, h("div", { class: "card-head" }, h("h2", {}, "Reel quality")),
      h("p", {}, "Each one is on for the best reels. Logged-in research (search trends, competitors' reels) is a topic source on the Channel page, Sources."), body);
  }
  // (the run reports, lib/debugReport.js: off unless turned on; the same words as setup's step 8 and the privacy page)
  function reportsCard() {
    const on = h("input", { type: "checkbox", "aria-label": "Send the run reports" });
    getJson("/api/settings").then((s) => { on.checked = s.reports === true; }, () => {});
    const save = async () => {
      try {
        const r = await post("/api/settings", { reports: on.checked });
        if (!r.ok) { on.checked = !on.checked; toast((await r.json()).error || "Not saved", "bad"); return; }
        toast(on.checked ? "Reports are posted publicly." : "Reports stay on this machine.");
      } catch (e) { on.checked = !on.checked; noAnswer(e, "Not saved"); }
    };
    on.addEventListener("change", save);
    return h("div", { class: "card" }, h("div", { class: "card-head" }, h("h2", {}, "Reports")),
      h("p", {}, "Run reports are posted publicly as GitHub issues on github.com/CosLynxAI/content-factory, so anyone can read them. They hold numbers made by code, never your brand, channel, topic, captions, story, files, paths, accounts or e-mail. After every run your copy sends one through coslynx.com with this copy's free token. The outcome, the judges' scores and rounds, time per stage, Claude calls, tokens, cost and plan-limit waits, your choices and edits here (which field changed, never your words), the kit and medium of each beat, the factory's version, days from install to the first reel and reels a week; later, how each posted reel did. A run that fails or passes something below the bar also sends an issue report: what happened at which stage, and the director's own flaw and fix with every link, path, handle and word of your brand or topic taken out. Off by default. Every report is kept in state/reports/ too."),
      h("div", { class: "sched-row" }, h("label", { class: "switch" }, on, h("span", { "aria-hidden": "true" })), h("span", {}, "Post the run reports publicly")));
  }
  // ---- Install (POST /api/install): a doctor's line one command fixes, run by the studio, one at a time, its output as it comes
  let installWatch = null;
  /** Polls the install running until it ends: `see(installing)` hears each look; resolves with the last. */
  function watchInstall(see) {
    installWatch ||= (async () => {
      for (;;) {
        const { installing } = await getJson("/api/install");
        see(installing);
        if (!installing || installing.done) return installing;
        await new Promise((r) => setTimeout(r, 1500));
      }
    })().finally(() => { installWatch = null; });
    return installWatch.then((last) => { see(last); return last; });
  }
  const lastLine = (out) => String(out || "").trim().split(/\r?\n/).filter((l) => l.trim()).pop() || "";
  /** A line's Install: its button and the command it runs, then its progress, and what failed with how to do it by hand; `done()` checks again. */
  function installBox(r, running, done) {
    const i = r.install;
    if (i.how) return h("p", { class: "small muted" }, i.how);
    const said = h("p", { class: "small", role: "status" });
    const out = h("pre", { class: "install-out" });
    const more = h("details", { class: "install-log", hidden: true }, h("summary", {}, "What it printed"), out);
    const btn = h("button", { type: "button", class: "btn sm primary", disabled: state?.mode === "demo" }, i.label);
    const see = (x) => {
      if (!x || x.name !== r.name) return;
      out.textContent = x.out || "";
      more.hidden = !x.out;
      if (!x.done) { btn.disabled = true; btn.textContent = "Installing…"; said.className = "small working"; said.textContent = lastLine(x.out) || "Starting…"; return; }
      btn.disabled = state?.mode === "demo";
      btn.textContent = x.ok ? i.label : "Try again";
      said.className = x.ok ? "small" : "small bad-text";
      said.textContent = x.ok ? "Done: checking again." : `It did not finish: ${lastLine(x.out) || "it printed nothing"}. You can also run it yourself in a terminal: ${i.cmd}`;
    };
    const follow = () => watchInstall(see).then((last) => { if (last?.name === r.name && last.ok) { toast(`${i.label}: done.`); done(); } }, () => { said.textContent = "The studio is not answering."; });
    btn.addEventListener("click", async () => {
      said.className = "small"; said.textContent = "";
      try {
        const res = await post("/api/install", { name: r.name });
        if (!res.ok) { said.className = "small bad-text"; said.textContent = (await res.json()).error || "Not started"; return; }
        follow();
      } catch (e) { noAnswer(e, "Not started"); }
    });
    if (running && running.name === r.name && !running.done) { see(running); follow(); }
    return h("div", { class: "install" }, h("div", { class: "choices" }, btn, h("code", { class: "small muted" }, i.cmd)), said, more);
  }
  function rows(results, { running = null, done = () => machinePage() } = {}) {
    return h("ul", { class: "checks" }, results.map((r) => {
      const [word, kind] = LEVEL[r.level] || [r.level, "plain"];
      const problem = r.level === "FAIL" || r.level === "WARN";
      return h("li", { class: `c-${kind}` }, badge(word, kind),
        h("div", {}, h("div", { class: "t" }, r.name), r.detail ? h("div", { class: "why" }, r.detail) : null, r.fix && problem ? h("div", { class: "fix" }, `Fix: ${r.fix}`) : null,
          // (a value of the channel is fixed here in the studio: the way to it)
          problem && /^(channel|config\.js channel)(\.|$| )/.test(r.name) ? h("p", {}, r.name === "channel" ? h("a", { class: "btn sm primary", href: "#/setup" }, "Set up my channel") : h("a", { class: "btn sm", href: "#/channel" }, "Fix it on the Channel page")) : null,
          problem && r.install ? installBox(r, running, done) : null));
    }));
  }

  // ---- the library page: the shelf the film agent studies, the music and the sound effects (read only) -----------------
  // (the library tab and mood shown, kept while the studio is open)
  let libTab = "films", libMood = "";
  async function libraryPage() {
    let got;
    try { got = await getJson("/api/library"); } catch (e) { failedPage("library", "The library", e); return; }
    if (page !== "library") return;
    // (one player for the page; a button shows Stop while its sound plays)
    const player = h("audio", { preload: "none" });
    let on = null;
    const reset = () => { if (on && player.paused) { on.textContent = on.dataset.text; on.setAttribute("aria-pressed", "false"); on = null; } };
    player.addEventListener("pause", reset);
    player.addEventListener("ended", reset);
    const play = (src, label, text = "Play") => h("button", { type: "button", class: "btn ghost sm", "aria-pressed": "false", "aria-label": `Play ${label}`, onclick: (e) => {
      const b = e.currentTarget;
      if (on === b) return player.pause();
      if (on) { on.textContent = on.dataset.text; on.setAttribute("aria-pressed", "false"); }
      on = b;
      b.dataset.text = text;
      b.textContent = "Stop";
      b.setAttribute("aria-pressed", "true");
      player.src = src;
      // (a play cut short by the next Play is no failure; a failed one resets only its own button)
      player.play().catch((err) => {
        if (err.name === "AbortError") return;
        toast("It could not play.", "bad");
        if (on === b) { b.textContent = text; b.setAttribute("aria-pressed", "false"); on = null; }
      });
    } }, text);
    const mmss = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");
    const moods = [...new Set(got.music.map((t) => t.mood))].sort();
    if (libMood && !moods.includes(libMood)) libMood = "";
    // (one part of the library at a time, as tabs: the films, the music by mood, the sound effects)
    const panel = h("div", { class: "lib-panel", role: "tabpanel", id: "lib-panel", tabindex: "0" });
    const PARTS = [["films", "Films", got.shelf.length], ["music", "Music", got.music.length], ["sfx", "Sound effects", got.sfx.length], ...(got.unused?.reels ? [["unused", "Never used", Object.values(got.unused.never).reduce((a, xs) => a + xs.length, 0)]] : [])];
    const tabs = h("div", { class: "seg tabs", role: "tablist", "aria-label": "The library" }, PARTS.map(([k, t, n], i) => h("button", {
      type: "button", role: "tab", id: `lib-${k}`, "aria-controls": "lib-panel", onclick: () => show(k),
      onkeydown: (ev) => {
        const d = { ArrowRight: 1, ArrowLeft: -1 }[ev.key];
        if (!d) return;
        ev.preventDefault();
        const next = PARTS[(i + d + PARTS.length) % PARTS.length][0];
        show(next);
        document.getElementById(`lib-${next}`).focus();
      },
    }, t, h("span", { class: "n" }, n))));
    const films = () => [h("p", { class: "muted small" }, `The films the agent studies before it builds a reel${got.avoid ? `; ${got.avoid} more are kept as what not to make` : ""}.`),
      got.shelf.length ? h("div", { class: "shelf" }, got.shelf.map((f) => h("figure", {},
        f.sheet ? h("img", { src: f.sheet, alt: `${f.title}: frames of the film`, loading: "lazy" }) : h("div", { class: "no-sheet" }, f.url ? link(f.url, "Watch the original") : "No frames here"),
        h("figcaption", {}, h("div", { class: "t" }, f.title), h("div", { class: "chips" }, h("span", { class: "chip" }, f.group), f.author ? h("span", { class: "chip" }, f.author) : null),
          h("p", { class: "muted small" }, f.device))))) : empty("No films on the shelf yet.")];
    const music = () => {
      const list = got.music.filter((t) => !libMood || t.mood === libMood);
      return [h("div", { class: "chips-in moods", role: "group", "aria-label": "Mood" }, ["", ...moods].map((m) => h("button", { type: "button", class: "mood-pick", "aria-pressed": String(libMood === m), onclick: () => { libMood = m; show("music"); } }, m || "All moods"))),
        list.length ? h("ul", { class: "tracks" }, list.map((t) => h("li", { class: t.off ? "off" : null },
          t.play ? play(t.play, `${t.title} by ${t.artist}`) : h("span", { class: "muted small" }, "Not here yet"),
          h("div", {}, h("div", { class: "t" }, t.title), h("div", { class: "muted small" }, [t.artist, libMood ? null : t.mood].filter(Boolean).join(" · "))),
          h("div", { class: "meta" }, [t.bpm ? `${t.bpm} bpm` : null, mmss(t.seconds), t.vocals ? "vocals" : null, t.off ? "never picked" : null].filter(Boolean).join(" · "))))) : empty("No music yet."),
        h("p", { class: "muted small" }, "To add your own: put ", h("code", {}, "Title - Artist.mp3"), " in a mood folder of ", h("code", {}, "library/music"), " and run ", h("code", {}, "npm run library"), ".")];
    };
    const sfx = () => [h("p", { class: "muted small" }, "The sounds a reel's cuts land on. Press one to hear it."), got.sfx.length ? h("div", { class: "sfx" }, got.sfx.map((x) => play(x.play, x.name, x.name))) : empty("No sound effects yet.")];
    // (what the last reels never reached, by kind: lib/usage.js's rollup, the next fixes read from it)
    const unused = () => {
      const u = got.unused;
      if (!u?.reels) return [empty("No reel has been made yet.")];
      return [h("p", { class: "muted small" }, `What the factory has that none of the last ${u.reels} reel${u.reels === 1 ? "" : "s"} used.`),
        h("dl", { class: "unused" }, Object.entries(u.never).flatMap(([k, xs]) => [h("dt", {}, `${k}: ${xs.length} of ${u.of[k]}`), h("dd", { class: "muted small" }, xs.join(", ") || "all used")]))];
    };
    function show(k) {
      libTab = k;
      if (on) player.pause();
      for (const b of tabs.children) { const yes = b.id === `lib-${k}`; b.setAttribute("aria-selected", String(yes)); b.tabIndex = yes ? 0 : -1; }
      panel.setAttribute("aria-labelledby", `lib-${k}`);
      panel.replaceChildren(...({ films, music, sfx, unused }[k] || films)());
    }
    $main.replaceChildren(
      h("header", { class: "reel-head" }, h("div", {}, h("h1", { class: "display" }, "Library"),
        h("p", { class: "lede" }, "What your reels are made from: the films the factory learns from, the music it scores with and the sound effects its cuts land on. Anything not on this computer yet comes the first time a reel needs it."))),
      player, h("section", { class: "card library" }, tabs, panel));
    show(libTab);
  }

  // ---- routing -------------------------------------------------------------------------------------------
  let page = null;
  async function route() {
    takeToken();
    if (!token()) return noToken();
    if (!state) await refresh();
    if (!state) return;
    const [, kind, id, tab] = /^#\/(run|job)\/([^/]+)(?:\/(\w+))?$/.exec(location.hash) || [];
    page = { "#/taste": "taste", "#/channel": "channel", "#/setup": "setup", "#/library": "library", "#/machine": "machine" }[location.hash] || null;
    // (no channel.json yet: the setup opens by itself once in this browser; after that Home offers it)
    if (!page && !kind && state.setup && !setupSeen()) { markSetupSeen(); location.hash = "#/setup"; return; }
    document.body.classList.toggle("at-home", !page && !kind);
    // (the setup is the channel's; a reel's page is Home's)
    const here = page === "setup" ? "channel" : page || "home";
    for (const [el, p] of [[$home, "home"], [$taste, "taste"], [$channel, "channel"], [$library, "library"], [$machine, "machine"]]) if (p === here) el.setAttribute("aria-current", "page"); else el.removeAttribute("aria-current");
    if (page) {
      // (a reel's stream stops; Home's, when it was open, goes on: a checkpoint still notifies and shows in the status)
      if (view) { view = null; homeRun = undefined; close(); }
      await ({ taste: tastePage, channel: () => channelPage(), setup: setupPage, library: libraryPage, machine: machinePage })[page]();
    } else if (kind) {
      homeRun = null;
      // (an address cut or typed by hand may hold a broken escape: it opens as the name it says, which no reel has)
      let name = id;
      try { name = decodeURIComponent(id); } catch { /* as typed */ }
      runView(kind, name, tab);
    } else {
      view = null;
      homeRun = undefined;
      await home();
    }
    window.scrollTo({ top: 0 });
    $main.focus({ preventScroll: true });
  }
  // A browser gives a site six connections and each open stream holds one, so a hidden tab lets its stream go; the
  // first studio tab open (the one holding the lock) keeps its own, so a checkpoint still notifies with every tab hidden.
  let leader = false;
  let paused = false;
  try { navigator.locks?.request("studio-stream", () => { leader = true; return new Promise(() => {}); }); } catch { /* every tab keeps its stream */ }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !leader) { paused = true; close(); homeRun = undefined; }
    else if (!document.hidden && paused) { paused = false; route(); }
  });
  async function tick() {
    if (!token() || paused) return;
    if (view) { await refresh(); schedule(); } else await home();
  }
  // ---- the theme (the system's, light or dark; this browser's choice) and the keyboard ------------------------
  const THEME = "studio-theme";
  const $theme = document.getElementById("theme");
  const THEME_NAME = { system: "as the system", light: "light", dark: "dark" };
  function showTheme(t) {
    if (t === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
    $theme.dataset.theme = t;
    $theme.dataset.tip = `Theme: ${THEME_NAME[t]}`;
    $theme.setAttribute("aria-label", $theme.dataset.tip);
  }
  try { showTheme(THEME_NAME[localStorage.getItem(THEME)] ? localStorage.getItem(THEME) : "system"); } catch { showTheme("system"); }
  $theme.addEventListener("click", () => {
    const next = { system: "light", light: "dark", dark: "system" }[$theme.dataset.theme] || "system";
    showTheme(next);
    try { localStorage.setItem(THEME, next); } catch { /* it lasts this page */ }
  });
  const GO = { h: "#/", c: "#/channel", t: "#/taste", l: "#/library", m: "#/machine" };
  function keysDialog() {
    const row = (keys, what) => [h("dt", {}, keys.map((k) => h("kbd", {}, k))), h("dd", {}, what)];
    $dialog.replaceChildren(h("section", {}, h("h2", { id: "dialog-title" }, "Keyboard shortcuts"),
      h("dl", { class: "keys" }, row(["N"], "New reel"), row(["G", "H"], "Home"), row(["G", "C"], "Channel"), row(["G", "T"], "Taste"), row(["G", "L"], "Library"), row(["G", "M"], "Machine"), row(["←", "→"], "The run mode, or a reel's parts, once focused"), row(["?"], "These shortcuts")),
      h("div", { class: "choices" }, h("button", { type: "button", class: "btn", onclick: () => $dialog.close("") }, "Close"))));
    $dialog.onclose = null;
    $dialog.showModal();
  }
  document.getElementById("keys").addEventListener("click", keysDialog);
  let chord = 0;
  document.addEventListener("keydown", (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || $dialog.open || !token() || document.body.classList.contains("no-key")) return;
    if (ev.target.closest?.("input, textarea, select, [contenteditable]")) return;
    const k = ev.key.toLowerCase();
    if (Date.now() - chord < 1200 && GO[k]) { chord = 0; ev.preventDefault(); location.hash = GO[k]; return; }
    chord = k === "g" ? Date.now() : 0;
    if (k === "n" && !$new.disabled) { ev.preventDefault(); $new.click(); }
    else if (ev.key === "?") { ev.preventDefault(); keysDialog(); }
  });

  window.addEventListener("hashchange", route);
  loadMode();
  setInterval(tick, 5000);
  route();
})();
