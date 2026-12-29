# D&D Codex voice bot

A small always-on bot that mirrors one Discord **voice channel's roster** — who's
connected, muted, deafened, and currently speaking — to the app. It posts the
roster to the app's `/api/voice-roster` endpoint with a shared secret, and the app
broadcasts it on a private Supabase Realtime channel for each campaign that links
this voice channel (`voice:<campaign id>`). Only that campaign's members can
receive it, and nobody else can send a roster. The bot holds no Supabase key. The
app shows the live roster in Run mode and the player session (T-43).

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
3. Invite it to your server with this URL (replace `CLIENT_ID` with your app's
   Application ID). Scopes `bot` and `applications.commands` (the second one lets
   the bot register `/roll`); permissions **View Channel** + **Connect**:

   ```
   https://discord.com/api/oauth2/authorize?client_id=CLIENT_ID&scope=bot%20applications.commands&permissions=1049600
   ```

   If the bot is already in your server, open this URL again. Discord adds the new
   scope without removing the bot, and its roster keeps working.

## Run it

From the repo, change into this folder, install, and copy the env template
(run the commands one per line — interactive zsh does not treat `#` as a
comment, so don't paste trailing comments):

```bash
cd dnd-codex/bot
npm install
cp .env.example .env
```

Then open `.env` and fill in the values: the bot token, the guild +
voice-channel IDs (right-click the voice channel → **Copy Link**), the app's
address (`CODEX_APP_URL`), and the shared secret (`VOICE_ROSTER_SECRET`, the same
value as the Cloudflare Pages environment variable of that name). See
`.env.example` for the full list.

A campaign receives the roster when its DM links this voice channel in the
campaign's Discord settings (or forwards it on a live session). The campaign must
be synced to the cloud, because only its members can join its private channel.

To limit who can receive the roster, add the `VOICE_ROSTER_CAMPAIGNS` variable to
the Cloudflare Pages project (Production) with your campaign IDs, separated by
commas, then redeploy. A campaign ID is the last part of the app's address in Run
mode (`/run/<campaign id>`). Without this variable, every campaign that links the
channel receives the roster. If the ID is wrong, the bot logs
`the app answered 403`.

Once it's filled in:

```bash
npm start
```

The bot joins the channel while people are in it and leaves when it empties, so
it isn't idling in an empty call.

## Slash commands

| Command | What it does |
| --- | --- |
| `/roll dice:<expression> [mode]` | Rolls dice such as `2d6+3`, `d20+5`, or `1d8+1d6-1` (up to 100 dice with up to 1000 sides each) and posts the result. `mode` is **Advantage** or **Disadvantage**: every single d20 rolls twice and keeps one, and the dropped die is struck through. |

The bot registers its commands in your server each time it starts, so they appear
within seconds. If the log says it could not register them, re-invite the bot with
the URL in [Set up the Discord bot](#set-up-the-discord-bot). The dice rules match
the app's roller in `src/lib/dice.ts`.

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

With someone in the voice channel, the log should show
`Voice connection ready: the speaking signal is live.` Discord requires
end-to-end encrypted (DAVE) voice connections, which
`@discordjs/voice` 0.19 and later provides.

Handy afterwards:

```
journalctl -u codexbot -f        # live logs
sudo systemctl restart codexbot  # restart after a config change
sudo systemctl stop codexbot     # stop
```
