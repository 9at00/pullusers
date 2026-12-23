// Runs the plugin against a fake Discord. Time is 10x faster
const fs = require("fs"), path = require("path"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "..", "pullusers.js"), "utf8");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function world({ store = {}, status = {}, throws = false, db = ["C", "D"] } = {}) {
  const w = { toasts: [], log: [], store, at: {}, H: {}, menu: {}, session: "s1" };
  const R = (code, body = {}) => ({ ok: code < 300, status: code, json: () => body });
  w.emit = (id, channel, extra = {}) => {
    w.at[id] = channel;
    w.H.voiceStateUpdate({ guild_id: "G", user_id: id, channel_id: channel, session_id: id === "me" ? w.session : "x", member: { user: { username: "n" + id } }, ...extra });
  };
  const phoenix = {
    gateway: new Proxy({}, { get: (_, k) => k }),
    on: (name, fn) => { w.H[name] = fn; },
    settings: { define: (spec) => (w.spec = spec, w.settings = Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, v.default]))) },
    storage: { get: (k) => store[k] && JSON.parse(store[k]), set: (k, v) => { store[k] = JSON.stringify(v); } },
    stores: { sql: async (q, id) => { if (!db) throw new Error("no db"); if (q.includes("FROM users")) return w.cached?.[id.replace(/^0+/, "")] ?? []; return db.map((id) => ({ id })); } },
    here: () => ({ userId: "me", guildId: null, channelId: null }),
    sleep: (ms) => wait(ms / 10),
    log: { info() {}, warn() {}, error: (err) => { w.err = err; } },
    onUnload: (fn) => { w.unload = fn; },
    onAccountSwitch: (fn) => { w.sw = fn; },
    ui: {
      toast: (t) => w.toasts.push(t),
      choose: async (o) => (w.choice = o, w.pick ?? -1),
      addMenuAction: (a) => { w.menu[a.label] = a; return () => delete w.menu[a.label]; },
    },
    discord: {
      get: async (p) => { const id = p.match(/^\/users\/(\w+)\/profile\?/)?.[1]; return id && !w.down ? R(200, { user: { username: "u" + id } }) : R(403); },
      patch: async (p, body) => {
        const id = p.split("/").pop();
        w.log.push([p, body.channel_id, Date.now()]);
        await wait(2);
        if (throws) throw new Error("no session");
        if (status[id]) return R(status[id], { message: "no" });
        if (!w.at[id]) return R(400, { code: 40032 });
        w.emit(id, body.channel_id);
        return R(200);
      },
    },
  };
  new Function("phoenix", "Date", src)(phoenix, class extends Date { static now() { return Date.now() * 10; } });
  w.add = (id) => w.menu["Add to pull list"].onPress({ id });
  w.ops = () => w.log.map((l) => l[0].split("/").pop() + ">" + l[1]).join();
  w.list = () => Object.keys(JSON.parse(store.listed ?? "{}"));
  return w;
}

(async () => {
  let w;
  const ok = (name) => { assert.equal(w.err, undefined); console.log("ok " + name); };

  w = world(); w.emit("a", "D"); w.emit("b", "D"); w.emit("x", "D"); await w.add("a"); await w.add("b"); await wait(150); assert.equal(w.log.length, 0);
  w.emit("me", "C"); await wait(350); assert.equal(w.ops(), "a>C,b>C"); assert.equal(w.log[0][0], "/guilds/G/members/a"); assert(w.log[1][2] - w.log[0][2] >= 95); ok("pulls only the picked ones when I join, spaced by the delay");
  w.emit("me", "C", { self_mute: true }); await wait(250); assert.equal(w.log.length, 2); ok("muting myself pulls nobody");
  w.emit("a", "D"); await wait(250); assert.equal(w.log.length, 2); ok("leaving my channel later is allowed");
  w.log = []; w.emit("me", "D"); await wait(350); assert.equal(w.ops(), "b>D"); ok("switching pulls whoever is not there yet");
  w.log = []; w.emit("me", null); await wait(250); assert.equal(w.log.length, 0); ok("leaving voice pulls nobody");

  w = world(); for (const id of "abcdef") { w.emit(id, "D"); await w.add(id); } assert.equal(w.list().length, 5); assert.match(w.toasts.at(-1), /full/);
  w.emit("me", "C"); await wait(900); assert.equal(w.log.length, 5); ok("five at most");

  w = world(); await w.add("a"); w.emit("a", "D"); w.emit("a", null); w.emit("me", "C"); await wait(250); assert.equal(w.log.length, 0); ok("someone known to be out of voice is not tried");
  w = world(); w.at.a = "D"; await w.add("a"); w.emit("me", "C"); await wait(250); assert.equal(w.ops(), "a>C"); ok("in voice since before the plugin started: tried");
  w = world(); await w.add("a"); w.emit("me", "C"); await wait(250); assert.equal(w.log.length, 1); assert.equal(w.toasts.length, 1); w.emit("me", "D"); await wait(250); assert.equal(w.log.length, 1); ok("not in voice: one quiet try");

  w = world(); for (const id of "abc") { w.emit(id, "E"); await w.add(id); } w.emit("me", "C"); await wait(130); w.emit("me", "D"); await wait(700); assert.equal(w.ops(), "a>C,a>D,b>D,c>D"); ok("I switch in the middle: everyone ends in the new channel");
  w = world(); for (const id of "ab") { w.emit(id, "E"); await w.add(id); } w.emit("me", "C"); await wait(130); w.emit("me", null); await wait(300); assert.equal(w.log.length, 1); ok("I leave in the middle: stops");
  w = world(); w.emit("a", "D"); await w.add("a"); w.emit("me", "C"); await wait(30); w.menu["Remove from pull list"].onPress({ id: "a" }); await wait(200); assert.equal(w.log.length, 0); ok("removed in the middle");
  w = world(); w.emit("a", "D"); await w.add("a"); w.emit("me", "C"); w.unload(); await wait(200); assert.equal(w.log.length, 0); ok("unload stops it");

  w = world({ status: { a: 403, b: 403 } }); for (const id of "abc") { w.emit(id, "D"); await w.add(id); } w.toasts = []; w.emit("me", "C"); await wait(500); assert.equal(w.log.length, 3); assert.equal(w.toasts.length, 1); assert.match(w.toasts[0], /na، nb.*Move Members/); ok("no permission: one message");
  w = world({ throws: true }); w.emit("a", "D"); await w.add("a"); w.emit("me", "C"); await wait(250); assert.match(w.toasts.at(-1), /no session/); ok("a failure is shown");
  w = world({ status: { a: 429 } }); for (const id of "ab") { w.emit(id, "D"); await w.add(id); } w.emit("me", "C"); await wait(400); assert.equal(w.log.length, 1); ok("rate limited: stops");
  w = world(); for (const id of "abcde") { w.emit(id, "E"); await w.add(id); } w.settings.delay = 0; for (let i = 0; i < 4; i++) { w.emit("me", i % 2 ? "C" : "D"); await wait(420); } assert(w.log.length <= 10); w.unload(); ok("at most 10 moves in 30s, delay never under 0.5");

  w = world(); w.settings.auto = false; w.emit("a", "D"); await w.add("a"); w.emit("me", "C"); await wait(200); assert.equal(w.log.length, 0);
  w.pick = 0; await w.menu["Pull list"].onPress({ id: "C" }); assert.deepEqual(w.choice.options, ["Pull them now", "na", "Close"]); await wait(200); assert.equal(w.ops(), "a>C");
  await w.menu["Pull list"].onPress({ id: "C" }); await wait(200); assert.match(w.toasts.at(-1), /Nobody/); w.emit("me", null); await w.menu["Pull list"].onPress({ id: "C" }); assert.match(w.toasts.at(-1), /Join a voice/); ok("auto off, and pull now");
  w.pick = 2; await w.menu["Pull list"].onPress({ id: "C" }); assert.equal(w.list().length, 1); w.pick = 1; await w.menu["Pull list"].onPress({ id: "C" }); assert.equal(w.list().length, 0); await w.menu["Pull list"].onPress({ id: "C" }); assert.match(w.toasts.at(-1), /empty/); ok("removing from the list");
  assert(w.menu["Pull list"].visible({ id: "C" }) && !w.menu["Pull list"].visible({ id: "text" })); assert(!w.menu["Add to pull list"].visible({ id: "me" })); w.spec.language.onChange("ar"); assert(w.menu["قائمة السحب"] && !w.menu["Pull list"]); ok("voice channels only, not on myself, language");

  { const store = {}; w = world({ store }); w.emit("a", "D"); await w.add("a"); w.emit("me", "C"); await wait(200); w.unload();
    w = world({ store }); w.at.a = "D"; w.emit("me", "C", { self_mute: true }); await wait(200); assert.equal(w.log.length, 0);
    w.unload(); w = world({ store }); w.at.a = "D"; w.session = "s2"; w.emit("me", "C"); await wait(200); assert.equal(w.ops(), "a>C"); } ok("plugin reload is not a join, coming back to the same channel after a restart is");
  w = world(); w.H.readySupplemental({ guilds: [{ id: "G", voice_states: [{ user_id: "a", channel_id: "D" }, { user_id: "me", channel_id: "C", session_id: "s1" }] }] }); await w.add("a"); await wait(200); assert.equal(w.log.length, 0); ok("a snapshot is not a join");
  w = world(); w.H.ready({ user: { id: "alt" } }); w.emit("a", "D"); await w.add("a"); w.emit("alt", "C"); await wait(200); assert.equal(w.ops(), "a>C"); ok("my other account is the one that joins");
  w = world(); w.emit("a", "D"); await w.add("a"); w.H.voiceStateUpdate({ guild_id: null, user_id: "me", channel_id: "DM", session_id: "s1" }); await wait(200); assert.equal(w.log.length, 0); ok("private calls are left alone");
  w = world(); w.H.voiceStateUpdate({ guild_id: "G2", user_id: "me", channel_id: "Z", session_id: "s1" }); w.emit("a", "D"); await w.add("a"); w.emit("me", "C"); w.H.voiceStateUpdate({ guild_id: "G2", user_id: "me", channel_id: null, session_id: "s1" }); await wait(200); assert.equal(w.ops(), "a>C"); ok("switching servers, with the leave reported last");
  w = world(); w.cached = { a: [{ shown: "Ali", name: "a1" }] }; await w.add("a"); await w.add("b"); assert.deepEqual(JSON.parse(w.store.listed), { a: "Ali", b: "ub" }); ok("names from the cache, then the profile");
  w = world(); w.down = true; await w.add("a"); assert.equal(JSON.parse(w.store.listed).a, ""); w.down = false; await w.menu["Pull list"].onPress({ id: "C" }); await wait(20); assert(w.choice.options.includes("ua")); ok("a missing name is filled in when the list opens");
})().catch((err) => { console.log("FAIL", err); process.exit(1); });
