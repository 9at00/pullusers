<div align="center">

# pullusers

**A [Sunbird](https://github.com/sunbird-tools/sunbird) plugin that moves the people you pick to the voice channel you join.**

![Platform](https://img.shields.io/badge/platform-desktop-111)
![Free to modify](https://img.shields.io/badge/free%20to-modify-2ea44f)

**English** · [العربية](README.ar.md)

</div>

---

## Installation, with automatic updates

1. In Discord, open **Settings → Sunbird** and go to the plugin catalog.
2. Choose **Add Repository** and paste:
   ```
   https://raw.githubusercontent.com/9at00/pullusers/main/external.json
   ```
3. Install **pullusers** from that repository and turn it on.

With Sunbird's auto update on, new versions install when Discord starts. A copy put in the plugins folder by hand does not update.

Requires Sunbird `2026.12.21` or newer.

## Usage

- **Add someone:** right-click them and choose **Add to pull list**. The list holds 5 people.
- **Join a voice channel:** the people on the list who are in voice in that server are moved to you, one at a time. Switching channels moves them again.
- **See the list:** right-click a voice channel and choose **Pull list**. Pick a name to remove it, or **Pull them now**.

| Setting | Default | |
|---|---|---|
| Language | English | Language of messages and menus |
| Pull when I join | On | Off: only with **Pull them now** |
| Delay | 1 second | Wait before each person, from 0.5 to 2 seconds |

## Icons (optional)

The menu rows use the plugin's own icon when the **9at** icon pack is on. In Sunbird's theme settings, under **Icon packs**, import this link:

```
https://raw.githubusercontent.com/9at00/voiceblacklist/main/icon-pack/manifest.json
```

The pack redraws two of Discord's icons, `VoiceX` and `UserArrowDiagonalBottomRight`, wherever Discord uses them. Without it, the rows show Discord's own icons.

## Limits

- You need **Move Members**. Requests go out as the account that is open in Discord.
- Discord only moves people who are already in a voice channel of the same server.
- Someone who leaves afterwards is not brought back until you switch channels or choose **Pull them now**.
- At most 10 moves every 30 seconds. Server protection bots may still remove your role for fast repeated actions.

## Plugin permissions

| Permission | Why |
|---|---|
| `gateway` | See when you join a channel, who is in voice, and which channels are voice channels |
| `discord-read` | Look up the name of someone you add |
| `discord-write` | Move people |

Nothing is sent anywhere except Discord.

## Releasing a change

Edit `pullusers.js` and raise `// @version` at the top. Sunbird ignores a change whose version did not go up. An update that asks for new permissions has to be reinstalled by hand.

Tests need only Node.js: `node test/sim.js`

## Disclaimer

Client modifications are against Discord's Terms of Service, and using one can get your account banned. Use it at your own risk, and only in servers where you are allowed to moderate. Not affiliated with Discord or Sunbird.

## Authors

Made by **9at** and **Claude**. Anyone is free to use, change and share this plugin, with no conditions.
