// @description Moves the people you pick (up to 5) to the voice channel you join / يسحب اللي تحددهم (5 كحد أقصى) للروم الصوتي اللي تدخله
// @version 1.0.2
// @author 9at & Claude
// @permissions gateway discord-read discord-write
// @platform desktop
// @min-sunbird 2026.12.21

(() => {
  const MAX = 5; // people on the list
  const LIMIT = 10; // moves allowed per WINDOW, for someone who keeps switching channels
  const WINDOW = 30000;
  // Drawn as this plugin's own icon with the 9at icon pack on, and as Discord's without it
  const ICON = "res://ic_mana_user_arrow_diagonal_bottom_right";

  const TEXT = {
    ar: {
      add: "ضيفه لقائمة السحب",
      remove: "شيله من قائمة السحب",
      open: "قائمة السحب",
      added: (name, count) => `${name} صار في قائمة السحب (${count}/${MAX})`,
      removed: (name) => `${name} انشال من قائمة السحب`,
      full: `القائمة ممتلئة، الحد ${MAX} أشخاص`,
      empty: "قائمة السحب فاضية",
      title: (count) => `قائمة السحب (${count}/${MAX}): اختر شخص عشان تشيله`,
      now: "اسحبهم الحين",
      close: "إغلاق",
      join: "ادخل روم صوتي أول",
      nobody: "ما فيه أحد ينسحب الحين",
      denied: (names) => `ديسكورد رفض سحب ${names}، تأكد من صلاحية Move Members`,
      failed: (names, why) => `ما ضبط سحب ${names}: ${why}`,
    },
    en: {
      add: "Add to pull list",
      remove: "Remove from pull list",
      open: "Pull list",
      added: (name, count) => `${name} is on the pull list (${count}/${MAX})`,
      removed: (name) => `${name} is off the pull list`,
      full: `The list is full, ${MAX} people at most`,
      empty: "The pull list is empty",
      title: (count) => `Pull list (${count}/${MAX}): pick someone to remove`,
      now: "Pull them now",
      close: "Close",
      join: "Join a voice channel first",
      nobody: "Nobody to pull right now",
      denied: (names) => `Discord refused to move ${names}, check that you have Move Members`,
      failed: (names, why) => `Couldn't move ${names}: ${why}`,
    },
  };

  const settings = phoenix.settings.define({
    language: {
      type: "select",
      title: "Language / اللغة",
      description: "Messages and right-click menu / الرسائل وقائمة كلك يمين",
      options: [{ value: "ar", label: "العربية" }, { value: "en", label: "English" }],
      default: "en",
      onChange: (language) => addMenu(language),
    },
    auto: {
      type: "switch",
      title: "Pull when I join / اسحبهم لما أدخل",
      description: "Off: only with Pull them now / إذا طفيته، بس من زر اسحبهم الحين",
      default: true,
    },
    delay: {
      type: "slider",
      title: "Delay (seconds) / التأخير (ثواني)",
      description: "Wait before each person, from 0.5 to 2 / الانتظار قبل كل شخص، من 0.5 إلى 2",
      min: 0.5,
      max: 2,
      step: 0.1,
      default: 1,
    },
    show: { type: "button", title: "Show the list / عرض القائمة", onPress: () => showList() },
  });

  const words = () => TEXT[settings.language] ?? TEXT.en;
  const delay = () => Math.min(2, Math.max(0.5, Number(settings.delay) || 1)) * 1000;
  const keyOf = (guild, user) => `${guild}:${user}`;
  const note = (...what) => phoenix.log.info(what.join(" "));

  const listed = phoenix.storage.get("listed") ?? {}; // user id -> name
  const voice = new Map(); // "guild:user" -> channel, or null once they were seen leaving
  const names = new Map();
  const myAccounts = new Set(); // Discord can have several signed in, and any of them can be the one in voice
  // { user, guild, channel, session } of the call I am in, kept for when the plugin reloads during it
  let mine = phoenix.storage.get("mine") ?? null;
  let pulling = false;
  let again = null; // what to pull for once the current pull stops
  let recent = [];
  let unloaded = false;

  const ids = () => Object.keys(listed);
  const nameOf = (user) => listed[user] || names.get(user) || user;

  function allowed() {
    const now = Date.now();
    recent = recent.filter((t) => now - t < WINDOW);
    if (recent.length >= LIMIT) return false;
    recent.push(now);
    return true;
  }

  // ---- pulling ----

  async function pull(byHand) {
    again = { byHand };
    if (pulling) return;
    pulling = true;
    try {
      while (again && !unloaded) {
        const next = again;
        again = null;
        await pullOnce(next.byHand);
      }
    } catch (err) {
      phoenix.log.error(err);
    } finally {
      pulling = false;
    }
  }

  async function pullOnce(byHand) {
    const to = mine;
    if (!to) return;
    const key = (user) => keyOf(to.guild, user);
    // Someone not seen since the plugin started may be in voice, so they get a try
    const due = (user) => {
      const channel = voice.get(key(user));
      return user in listed && channel !== to.channel && (channel !== null || byHand);
    };
    const stop = () => unloaded || again || mine?.channel !== to.channel;
    const denied = [];
    const failed = [];
    let why = "";
    let moved = 0;

    for (const user of ids()) {
      if (!due(user)) continue;
      await phoenix.sleep(delay());
      while (!stop() && !allowed()) await phoenix.sleep(3000);
      if (stop()) return;
      if (!due(user)) continue;

      let res = null;
      let reply = {};
      let problem = "";
      try {
        res = await phoenix.discord.patch(`/guilds/${to.guild}/members/${user}`, { channel_id: to.channel });
        if (!res.ok) reply = res.json() ?? {};
      } catch (err) {
        problem = String(err?.message ?? err);
      }
      note(key(user), res?.status ?? "", problem || reply.message || "");
      if (res?.ok) {
        moved += 1;
      } else if (reply.code === 40032 || res?.status === 404) { // not in voice there, or not in the server
        if (voice.get(key(user)) === undefined) voice.set(key(user), null);
      } else if (res?.status === 403) {
        denied.push(nameOf(user));
      } else {
        failed.push(nameOf(user));
        why = problem || `HTTP ${res?.status}`;
        if (res?.status === 429) break;
      }
    }

    if (denied.length) phoenix.ui.toast(words().denied(denied.join("، ")));
    if (failed.length) phoenix.ui.toast(words().failed(failed.join("، "), why));
    if (byHand && !moved && !denied.length && !failed.length) phoenix.ui.toast(words().nobody);
  }

  function pullNow() {
    if (!mine) return phoenix.ui.toast(words().join);
    pull(true);
  }

  // ---- the list ----

  const save = () => phoenix.storage.set("listed", listed);

  async function fillName(user) {
    if (listed[user]) return;
    const name = (await cachedName(user).catch(() => "")) || (await profileName(user).catch(() => "")) || names.get(user);
    if (!name || !(user in listed)) return;
    listed[user] = name;
    save();
  }

  // From Discord's own cache on this computer
  async function cachedName(user) {
    const [row] = await phoenix.stores.sql(
      `SELECT json_extract(CAST(v AS TEXT), '$.global_name') AS shown,
        json_extract(CAST(v AS TEXT), '$.username') AS name FROM users WHERE k = ?`,
      String(user).padStart(20, "0"));
    return row?.shown || row?.name;
  }

  // Discord refuses /users/<id> to people, but not their profile
  async function profileName(user) {
    const res = await phoenix.discord.get(`/users/${user}/profile?with_mutual_guilds=false&with_mutual_friends=false`);
    const found = res.ok ? res.json().user : null;
    return found?.global_name || found?.username;
  }

  async function add(user) {
    if (user in listed) return;
    if (ids().length >= MAX) return phoenix.ui.toast(words().full);
    listed[user] = names.get(user) ?? "";
    save();
    await fillName(user);
    if (!(user in listed)) return;
    phoenix.ui.toast(words().added(nameOf(user), ids().length));
  }

  function remove(user) {
    if (!(user in listed)) return;
    const name = nameOf(user);
    delete listed[user];
    save();
    phoenix.ui.toast(words().removed(name));
  }

  async function showList() {
    const users = ids();
    if (!users.length) return phoenix.ui.toast(words().empty);
    await Promise.all(users.map(fillName));
    const picked = await phoenix.ui.choose({
      title: words().title(users.length),
      options: [words().now, ...users.map(nameOf), words().close],
    });
    if (picked === 0) pullNow();
    else if (users[picked - 1]) remove(users[picked - 1]);
  }

  // ---- menu ----

  const isMe = (user) => myAccounts.has(user) || user === phoenix.here().userId;
  const voiceChannels = new Set();

  // The menu doesn't say what kind of channel it is on, so read them from Discord's cache
  async function loadChannels() {
    const found = await phoenix.stores.sql(
      "SELECT ltrim(substr(k, instr(k, ':') + 1), '0') AS id FROM channels WHERE json_extract(CAST(v AS TEXT), '$.type') IN (2, 13)");
    for (const { id } of found) voiceChannels.add(String(id));
  }
  const refreshChannels = () => loadChannels().catch((err) => note("channels:", err?.message ?? err));

  let rows = [];
  function addMenu(language) {
    for (const drop of rows) drop?.();
    const text = TEXT[language] ?? TEXT.en;
    rows = [
      phoenix.ui.addMenuAction?.({
        target: "user",
        label: text.add,
        icon: ICON,
        visible: (ctx) => !isMe(ctx.id) && !(ctx.id in listed),
        onPress: (ctx) => add(ctx.id),
      }),
      phoenix.ui.addMenuAction?.({
        target: "user",
        label: text.remove,
        icon: ICON,
        visible: (ctx) => ctx.id in listed,
        onPress: (ctx) => remove(ctx.id),
      }),
      phoenix.ui.addMenuAction?.({
        target: "channel",
        label: text.open,
        icon: ICON,
        place: { side: "after", row: "copy-link" },
        // Without the cache, better on every channel than on none
        visible: (ctx) => !voiceChannels.size || voiceChannels.has(ctx.id),
        onPress: () => showList(),
      }),
    ];
  }
  addMenu(settings.language);
  refreshChannels();

  // ---- events ----

  // Reads voice states wherever an event carries them: one, a list, or in servers.
  // `live` is false for a snapshot, which tells where I am and not that I just joined
  function read(data, live, guild) {
    if (Array.isArray(data)) return data.forEach((one) => read(one, live, guild));
    if (!data) return;
    if (data.guilds) read(data.guilds, live);
    const own = data.guild_id ?? (data.user_id ? null : data.id) ?? guild;
    if (data.voice_states) read(data.voice_states, live, own);
    if (data.user_id) readState(data, live, own);
  }

  function readState(state, live, guild) {
    const user = state.user_id;
    const channel = state.channel_id ?? null;
    const name = state.member?.nick || state.member?.user?.global_name || state.member?.user?.username;
    if (name) names.set(user, name);
    if (guild) voice.set(keyOf(guild, user), channel);
    if (channel && guild && voiceChannels.size) voiceChannels.add(channel);
    if (isMe(user)) readMine(user, guild, channel, state.session_id, live);
  }

  function readMine(user, guild, channel, session, live) {
    if (!channel || !guild) { // left, or a private call
      // Leaving the old server can be reported after joining the new one
      if (mine?.user === user && (!guild || mine.guild === guild)) setMine(null);
      return;
    }
    // Muting sends the same event as joining. The session tells a rejoin after a restart apart
    const same = mine?.user === user && mine.channel === channel && mine.session === session;
    if (same) return;
    setMine({ user, guild, channel, session });
    if (live && settings.auto && ids().length) pull(false);
  }

  function setMine(next) {
    mine = next;
    phoenix.storage.set("mine", next);
  }

  const on = (name, handler) => {
    const event = phoenix.gateway[name];
    if (event) phoenix.on(event, handler);
    else phoenix.log.warn(`no ${name} event in this build`);
  };
  on("ready", (data) => {
    if (data.user?.id) myAccounts.add(data.user.id);
  });
  on("readySupplemental", (data) => read(data, false));
  on("guildCreate", (data) => read(data, false));
  on("voiceStateUpdate", (data) => read(data, true));
  on("voiceStateUpdateBatch", (data) => read(data, true));
  on("passiveUpdateV2", (data) => {
    read(data.updated_voice_states, true, data.guild_id);
    data.removed_voice_states?.forEach((user) => voice.set(keyOf(data.guild_id, user), null));
  });

  phoenix.onAccountSwitch?.((user) => {
    if (user) myAccounts.add(user);
    refreshChannels();
  });
  phoenix.onUnload(() => {
    unloaded = true;
  });
})();
