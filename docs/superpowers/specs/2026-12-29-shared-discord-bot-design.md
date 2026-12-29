# Shared Discord bot for any campaign (T-304)

- **Date:** 2026-12-29
- **Target release:** v1.5
- **Status:** Approved by the owner on 2026-12-29

## Intent

Any DM can add the Squonk's Table bot to their own Discord server and link a voice channel to their campaign. The site owner does nothing per group.

Today one hosted bot watches one server and one channel, both fixed in its settings file (`dnd-codex/bot/.env`). A DM links a channel by pasting its link, and the app trusts it. The `VOICE_ROSTER_CAMPAIGNS` setting on Cloudflare is the only thing that stops a stranger from watching a channel whose link they know.

## Goals

- A DM links a campaign to a voice channel without help from the site owner.
- A link exists only if someone who manages the Discord server agreed to it.
- One bot serves many servers at the same time.
- The owner's own campaign keeps working through the change.
- Hosting stays free at the expected size (about 20 weekly groups).

## Non-goals

- Recording or reading audio or messages.
- Letting groups run their own copy of the bot.
- Discord verification and a terms of service page. Both are needed before about 100 servers, not for v1.5.
- A screen for the site owner to list or block servers.

## Anti-goals

- A DM, or anyone else, can receive a channel's roster without a server manager's agreement.
- The bot's host holds a database key.
- The owner's voice list stops working between release and setup.

## Constraints

- `dev` and `main` share one Supabase database, so database changes only add things.
- The bot needs a long-running process with a live voice connection, so it can't run on Cloudflare.
- A Discord bot can be in only one voice channel per server.
- Discord requires end-to-end encrypted (DAVE) voice connections since 2026-03-01.
- Free plan limits: Cloudflare Functions, 100,000 requests a day (shared with the rest of the site). Supabase Realtime, 2 million messages a month, counted once per send and once per listener.

## Approaches

1. **The bot asks the app (chosen by the owner).** The bot calls the site with a shared secret, and the site reads and writes the database. The bot holds no database key. Costs a few new endpoints.
2. **The bot reads the database itself.** Less to build, but the Raspberry Pi would hold the key to all data. Rejected.
3. **Run the bot on Cloudflare.** Not possible: it can't hold the voice connection.

For proof of ownership, the owner chose a one-time code with a `/link` command over an **Add to Discord** button, so a DM who doesn't manage the server can still link.

Hosting stays on the owner's Raspberry Pi (no new cost). If the Pi's power or internet drops, voice stops for every group. The bot can move to a small rented server later without a design change.

## How linking works

```
Campaign settings → Discord voice
  Not linked:  [ Link Discord ]
  Waiting:     Code K7MQ-2F9T · expires in 15 minutes
               [ Add the bot to your server ]
               In Discord, a server manager types:  /link code:K7MQ-2F9T channel:#your-channel
  Linked:      game-night · Friday Heroes   [ Join voice ] [ Unlink ]
```

### Rules

- Only the campaign's owner (DM) can create a code. A code works once, lasts 15 minutes, and replaces any earlier unused code for that campaign.
- `/link` needs Discord's **Manage Server** permission. The command is hidden from others and works only inside a server. The bot also checks the permission itself.
- One channel per campaign. Linking again replaces the old link. Several campaigns can share a channel (up to 20, as today).
- Unlink: the DM selects **Unlink**, a server manager runs `/unlink` (one channel, or every link in the server), or someone removes the bot from the server.
- The box for pasting a channel link is removed.
- A campaign must be synced to the cloud. If it isn't, the settings say so instead of showing **Link Discord**.

### Replies to `/link`

Only the person who ran the command sees the reply.

| Case | Reply |
| --- | --- |
| Success | "Linked #game-night to the campaign Friday Heroes." |
| Wrong, used, or expired code | "That code doesn't work. Ask your DM for a new one." |
| Bot can't see or join the channel | "I need View Channel and Connect on that channel." The code stays unused. |
| Not a voice channel | Discord offers only voice channels. |
| Too many wrong codes (5 in 10 minutes per server) | "Too many tries. Wait 10 minutes." |
| Site unreachable | "I couldn't reach Squonk's Table. Try again in a minute." |

## Parts to build

### Database (one additive migration)

- `discord_links`: `campaign_id` (primary key, deleted with the campaign), `guild_id`, `channel_id`, `guild_name`, `channel_name`, `bot_id` (which Discord application made the link), `created_at`. Campaign owner and members can read. Owner can delete. No client can insert or update.
- `discord_link_codes`: hashed code, `campaign_id`, `expires_at`. No client access.
- A function that the app calls to create a code. It checks that the caller owns the campaign, removes that campaign's old codes and all expired ones, and returns the new code once.
- A code is 8 characters from an alphabet without look-alikes (no 0, O, 1, I).

The person who ran `/link` isn't stored.

### Site endpoints (Cloudflare Pages Functions)

All need the bot's shared secret (`VOICE_ROSTER_SECRET`).

| Endpoint | Purpose |
| --- | --- |
| `POST /api/discord-link` | Redeem a code for a server and channel. Returns the campaign name. |
| `DELETE /api/discord-link` | Remove links for a server, or for one channel in it. |
| `GET /api/discord-links` | List the channels the bot must watch, including old-style links (see Old links). |
| `POST /api/voice-roster` | Same request as today. Finds campaigns through `discord_links`, plus old-style links. |

A code is used up only when the link is saved.

The bot sends its application ID with every request. `GET` and `DELETE` act only on that bot's links, so a test bot can't see or delete the live bot's links. `GET` returns old-style links to every bot.

### App

- The Discord settings show the three states above. While a code is showing, the app checks every few seconds for the new link.
- Run mode and the player session take the channel from `discord_links`. They fall back to the old campaign fields.
- **Add the bot to your server** opens Discord's invite page with the bot's public ID, permissions View Channel and Connect, and the `applications.commands` scope.
- Demo mode shows no linking controls.

### Bot

- Drop `DISCORD_GUILD_ID` and `DISCORD_VOICE_CHANNEL_ID`.
- Fetch the watch list at start, every 30 seconds, and right after `/link` or `/unlink`. If the fetch fails, keep the last list.
- Keep separate state for each channel (speaking, pending send, last send).
- When two watched channels in one server are busy, both send who's there. The bot stays in the first until it empties, so only that one shows speaking.
- Register `/roll`, `/link`, and `/unlink` for all servers. Clear the old server-only `/roll` so it doesn't show twice.
- When the bot is removed from a server, delete that server's links. After startup, do the same for linked servers the bot is no longer in. A Discord outage must not count as removal.

### Sending less

- Send only for watched channels.
- At most one update a second per channel.
- Every 15 seconds while people are in the channel and nothing changes (today: 5).
- When a channel empties, send the empty list three times, 15 seconds apart, then stop.

The shortest gap between updates (one second) is a bot setting.

Estimate, not measured: about 1,000 updates per table-hour. With five listeners, that's about 330 table-hours a month within Supabase's free plan, or about 20 weekly groups. The worst case (an update every second) is about a quarter of that.

Each update is also one Cloudflare request, out of 100,000 a day for the whole site. Twenty four-hour games on one day would use about 80,000 at the estimate. At the worst case, about 28 table-hours in a day would use them all, and the rest of the site's functions would stop until midnight UTC. So, while testing the speaking highlight, count the updates in a real session. If it's well above 1,000 an hour, raise the gap to two seconds or more.

### Speaking highlight

The bot uses `@discordjs/voice` 0.18.0, which predates DAVE support, so the highlight is probably broken today (not tested). Upgrade to 0.19.2 or later, which needs Node 22.12 or later on the Pi. Build and test this first, on a real server: it can ship on its own. If speaking still can't be read, stop and ask the owner.

### Privacy page

Add to `site/src/pages/privacy.astro`, in plain words:

- When a server manager links a voice channel, the service stores the server and channel IDs and names.
- While people are in that channel, the campaign's members see their Discord display names, pictures, muted and deafened state, and who's speaking.
- None of that is saved. No audio or messages are read or recorded.
- Unlinking or removing the bot deletes the stored link.

Update `dnd-codex/bot/README.md` to match the new setup.

## Old links

Today's links live on the campaign record and on the live session, and the DM's browser can write both. They are trusted only for campaigns listed in `VOICE_ROSTER_CAMPAIGNS`, and only until that campaign has a verified link.

This changes one rule: an empty `VOICE_ROSTER_CAMPAIGNS` now means **no** old-style link works (today it means all do). Check that the setting holds the owner's campaign before the release.

A campaign with only an old link shows "Link this campaign again" in settings, with **Link Discord** and **Unlink**.

An old link must not come back after an unlink:

- When the app sees a verified link, it clears the old fields on the campaign and the live session.
- **Unlink** in the app clears them too.

`/unlink` and bot removal delete only the verified link. That's enough, because linking already cleared the old fields.

## Owner setup, once, in this order

1. Run the database change in Supabase.
2. Confirm `VOICE_ROSTER_CAMPAIGNS` holds your campaign, then release.
3. Update the bot on the Pi: check the Node version, pull, install, remove the two old settings, restart.
4. In the Discord Developer Portal, turn on **Public Bot** and set the privacy policy link.
5. Link your campaign with a code.
6. Delete `VOICE_ROSTER_CAMPAIGNS` in Cloudflare.

## Testing

- Database rules: a member can read a link but not create or change one; a stranger sees nothing; only the owner can create a code.
- Endpoints: wrong secret, wrong code, expired code, used code, old-style link with and without the list.
- Bot: separate state for two servers, send limits, removal compared with outage.
- By hand: a second Discord application and a test server, so the live bot stays untouched.

## Left to the builder

- Exact wording and styling in the settings card.
- Whether the old-link code is removed in v1.5 or a later release.
- How the preview site gets test secrets. Any preview that can write to the database writes to the live one, so ask the owner before adding a secret there.
