# D&D Codex voice bot

A small always-on bot that any DM can add to their own Discord server. It mirrors
the roster of each linked **voice channel** — who's connected, muted, deafened,
and speaking — to the app. It posts the roster to the app's `/api/voice-roster`
endpoint with a shared secret, and the app broadcasts it on a private Supabase
Realtime channel for each campaign linked to that voice channel
(`voice:<campaign id>`). Only that campaign's members can receive it, and nobody
else can send a roster. The bot holds no database key: it asks the app which
channels to watch. The app shows the live roster in Run mode and the player
session (T-43, T-304).

It reads **no audio**. The bot joins the voice channel only to receive the
"speaking" signal; it never subscribes to anyone's audio stream, so nothing is
decoded or recorded. Session recording stays with the [Craig](https://craig.chat)
bot — and when Craig is in the channel, the app shows a **Recording** indicator
automatically.

## Set up the Discord bot

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications)
   and **New Application**.
2. **Bot** → **Reset Token**, copy the token (this is your `DISCORD_BOT_TOKEN`).
   No privileged intents are needed.
3. Turn on **Public Bot** (**Bot** page), so other people can add it to their
   servers. Set the **Privacy Policy URL** (**General Information** page) to the
   site's privacy page.
4. Invite it with this URL (replace `CLIENT_ID` with your app's Application ID).
   Scopes `bot` and `applications.commands`; permissions **View Channel** +
   **Connect**:

   ```
   https://discord.com/oauth2/authorize?client_id=CLIENT_ID&scope=bot%20applications.commands&permissions=1049600
   ```

   The app's **Add the bot to your server** button opens the same page. It needs
   the Application ID in the `VITE_DISCORD_BOT_ID` variable of the Cloudflare
   Pages project (Production), set before the build.

## Linking a channel

1. The DM opens the campaign's Discord voice settings and selects **Link
   Discord**. The app shows a code that works once, for 15 minutes.
2. A person with **Manage Server** in the Discord server types
   `/link code:<code> channel:#your-channel`.

A channel can serve up to 20 campaigns, and a campaign has one channel.
Linking again replaces the old link. To stop, the DM selects **Unlink**, a server
manager runs `/unlink`, or someone removes the bot from the server.

### Links made before codes existed

A channel link pasted into the app (before T-304) still works only for the
campaigns listed in the `VOICE_ROSTER_CAMPAIGNS` variable of the Cloudflare
Pages project, and only until that campaign is linked with a code. A campaign ID
is the last part of the app's address in Run mode (`/run/<campaign id>`). Unset
or blank means no old link works.

## Run it

From the repo, change into this folder, install, and copy the env template
(run the commands one per line — interactive zsh does not treat `#` as a
comment, so don't paste trailing comments):

```bash
cd dnd-codex/bot
npm install
cp .env.example .env
```

Then open `.env` and fill in the values: the bot token, the app's address
(`CODEX_APP_URL`), and the shared secret (`VOICE_ROSTER_SECRET`, the same value
as the Cloudflare Pages environment variable of that name). See `.env.example`
for the full list.

A campaign must be synced to the cloud to be linked, because only its members can
join its private channel.

Once it's filled in:

```bash
npm start
```

The bot joins a linked channel while people are in it and leaves when it
empties. A Discord bot can be in only one voice channel per server: if two linked
channels in one server are busy, both show who's there, and only the one the bot
is in shows who's speaking.

## Slash commands

| Command | Who | What it does |
| --- | --- | --- |
| `/roll dice:<expression> [mode]` | Everyone | Rolls dice such as `2d6+3`, `d20+5`, or `1d8+1d6-1` (up to 100 dice with up to 1000 sides each) and posts the result. `mode` is **Advantage** or **Disadvantage**: every single d20 rolls twice and keeps one, and the dropped die is struck through. |
| `/link code:<code> channel:<voice channel>` | Manage Server | Links the channel to the campaign that made the code. |
| `/unlink [channel]` | Manage Server | Unlinks one channel, or every channel in the server. |

The bot registers its commands for all servers each time it starts. A new command
can take a while to appear; restarting Discord (Ctrl+R) shows it sooner. The dice
rules match the app's roller in `src/lib/dice.ts`.

To try changes without touching the live bot, create a second Discord
application, invite it to a test server, and run the bot with its token. Each bot
sees only the links it made (old pasted links go to every bot).

Run the tests with `npm test`.

## Deploy (always-on)

The bot holds a persistent connection to Discord, so it needs a host that keeps a
long-lived Node process running — it can't run on Cloudflare Pages (serverless).
Any always-on box works: a Raspberry Pi, a small VPS, Fly.io, Railway, or an
Oracle Cloud Always Free VM. It talks to Discord and the app over **outbound**
connections only — no inbound port or public URL — so nothing needs opening on
your router.

### On a Raspberry Pi (the reference deployment)

Runs on a Raspberry Pi 3 with 64-bit Raspberry Pi OS Lite, reached over SSH /
Tailscale.

1. Install Node (22.12 or later; the voice library needs it) and git:

   ```
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
   sudo apt install -y nodejs git
   ```

2. Clone and install:

   ```
   git clone https://github.com/thjelmar/DnDCodex.git
   cd DnDCodex/dnd-codex/bot
   npm install
   ```

3. Create `.env`. The quickest way, with no retyping, is to `scp` an already
   filled-in `.env` from another machine:

   ```
   scp /path/to/dnd-codex/bot/.env <user>@<host>:DnDCodex/dnd-codex/bot/.env
   ```

4. Install the systemd service so it auto-starts on boot and restarts on crash.
   Edit `codexbot.service` first — set `User=` and the `WorkingDirectory=` path to
   match your box — then:

   ```
   sudo cp codexbot.service /etc/systemd/system/codexbot.service
   sudo systemctl daemon-reload
   sudo systemctl enable --now codexbot
   systemctl status codexbot
   ```

   `status` should show `active (running)`.

#### Update an installed bot

Check the Node version first. It must be 22.12 or later (`node --version`).

```
cd DnDCodex
git pull
cd dnd-codex/bot
npm install
sudo systemctl restart codexbot
journalctl -u codexbot -f
```

When updating from a version that watched one channel, also delete the
`DISCORD_GUILD_ID` and `DISCORD_VOICE_CHANNEL_ID` lines from `.env` (they're
ignored now).

With someone in a linked voice channel, the log should show
`Listening for who's speaking in "<channel>".` Discord requires
end-to-end encrypted (DAVE) voice connections, which
`@discordjs/voice` 0.19 and later provides.

Handy afterwards:

```
journalctl -u codexbot -f        # live logs
sudo systemctl restart codexbot  # restart after a config change
sudo systemctl stop codexbot     # stop
```
