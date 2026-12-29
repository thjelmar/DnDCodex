// D&D Codex voice bot (T-43, shared across servers since T-304).
//
// Watches the Discord voice channels that campaigns are linked to and mirrors
// each roster (who's connected, muted, deafened, and speaking) to the app. It
// POSTs to the app's /api/voice-roster endpoint with a shared secret; that
// endpoint broadcasts on each linked campaign's PRIVATE Realtime channel, which
// only the campaign's members can join (security audit 2, N2). The bot holds no
// database key: it asks the app which channels to watch.
//
// It reads NO audio. The bot joins a voice channel only to receive the
// "speaking" start/stop signal; it never subscribes to anyone's audio stream, so
// nothing is decoded or recorded. Recording stays entirely with the Craig bot.
//
// Slash commands: /roll (see dice.js), /link and /unlink (server managers).

import 'dotenv/config'
import {
  ApplicationCommandOptionType,
  ApplicationIntegrationType,
  ChannelType,
  Client,
  GatewayIntentBits,
  Events,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
} from 'discord.js'
import { joinVoiceChannel, getVoiceConnection, getVoiceConnections, VoiceConnectionStatus } from '@discordjs/voice'
import { formatRoll, rollExpression } from './dice.js'
import { channelKey, createAttemptLimiter, pickChannel, removedGuilds, syncWatchList, takeSend } from './channels.js'
import { createApi } from './api.js'

const {
  DISCORD_BOT_TOKEN,
  CODEX_APP_URL,
  VOICE_ROSTER_SECRET,
  RECORDER_NAME_MATCH = 'craig',
  MIN_UPDATE_MS = '1000',
} = process.env

for (const [k, v] of Object.entries({ DISCORD_BOT_TOKEN, CODEX_APP_URL, VOICE_ROSTER_SECRET })) {
  if (!v) {
    console.error(`Missing required env var ${k}. Copy .env.example to .env and fill it in.`)
    process.exit(1)
  }
}
if (!CODEX_APP_URL.startsWith('https://')) {
  console.error('CODEX_APP_URL must be an https:// address, so the secret never travels in the clear.')
  process.exit(1)
}

const recorderMatch = RECORDER_NAME_MATCH.toLowerCase()
const minGapMs = Math.max(1000, Number(MIN_UPDATE_MS) || 1000)
/** How often the watch list is fetched again. */
const WATCH_REFRESH_MS = 30_000

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
})

const api = createApi(CODEX_APP_URL, VOICE_ROSTER_SECRET)
/** "guildId/channelId" -> that channel's state (see channels.js). */
const states = new Map()

const lastErrorLogAt = new Map()
/** Log one kind of problem at most once a minute, so an outage doesn't flood the log. */
function logProblem(what, msg) {
  const now = Date.now()
  if (now - (lastErrorLogAt.get(what) ?? 0) < 60_000) return
  lastErrorLogAt.set(what, now)
  console.error(`${what}: ${msg}`)
}

function problemFor(status) {
  if (status === 401) return 'the app rejected VOICE_ROSTER_SECRET (401). Check it matches the Pages setting.'
  return `the app answered ${status}.`
}

// --- Roster delivery -------------------------------------------------------
let sentThisHour = 0
setInterval(() => {
  if (sentThisHour) console.log(`Sent ${sentThisHour} roster updates in the last hour.`)
  sentThisHour = 0
}, 60 * 60_000)

const channelFor = (state) => client.guilds.cache.get(state.guildId)?.channels.cache.get(state.channelId)
const humansIn = (state) => channelFor(state)?.members.filter((m) => !m.user.bot).size ?? 0

function buildRoster(state, channel) {
  const members = [...channel.members.values()]
    // Our own bot is in the channel to listen; don't show it in the roster.
    .filter((m) => m.id !== client.user?.id)
    .map((m) => ({
      id: m.id,
      name: m.displayName || m.user.username,
      avatar: m.user.displayAvatarURL({ size: 64, extension: 'png' }),
      bot: Boolean(m.user.bot),
      muted: Boolean(m.voice.selfMute || m.voice.serverMute),
      deafened: Boolean(m.voice.selfDeaf || m.voice.serverDeaf),
      speaking: state.speaking.has(m.id),
    }))
  const recording = members.some((m) => m.bot && m.name.toLowerCase().includes(recorderMatch))
  return { channelId: state.channelId, members, recording }
}

async function deliver(state, roster) {
  state.inFlight = true
  sentThisHour += 1
  try {
    const res = await api.postRoster({ guildId: state.guildId, ...roster, updatedAt: new Date().toISOString() })
    if (!res.ok) logProblem('Voice roster delivery failed', problemFor(res.status))
  } catch (err) {
    logProblem('Voice roster delivery failed', err?.message ?? String(err))
  } finally {
    state.inFlight = false
  }
}

/** Send whatever is due. Runs a few times a second; takeSend applies the limits. */
function tick() {
  if (!client.isReady()) return
  const now = Date.now()
  for (const state of states.values()) {
    const channel = channelFor(state)
    if (!channel) continue
    const roster = buildRoster(state, channel)
    if (takeSend(state, roster, now, minGapMs)) void deliver(state, roster)
  }
}

// --- Voice connections -----------------------------------------------------
/** Join the channel that needs listening to in this server, or leave. */
function ensureVoice(guild) {
  const conn = getVoiceConnection(guild.id)
  const current = conn?.joinConfig.channelId ?? null
  const next = pickChannel(states, guild.id, current, humansIn)
  if (next === current) return
  if (conn) leave(conn, guild.id)
  if (next) joinAndListen(guild.channels.cache.get(next), states.get(channelKey({ guildId: guild.id, channelId: next })))
}

function leave(conn, guildId) {
  conn.destroy()
  for (const state of states.values()) if (state.guildId === guildId) state.speaking.clear()
}

function joinAndListen(channel, state) {
  if (!channel.joinable) {
    logProblem(`Cannot join "${channel.name}"`, 'the bot needs View Channel and Connect there.')
    return
  }
  let conn
  try {
    conn = joinVoiceChannel({
      channelId: channel.id,
      guildId: channel.guild.id,
      adapterCreator: channel.guild.voiceAdapterCreator,
      // We never transmit; we stay un-deafened so the speaking signal flows.
      selfMute: true,
      selfDeaf: false,
    })
  } catch (err) {
    console.error('Could not join the voice channel:', err.message)
    return
  }
  // Without a handler, a voice error would stop the whole bot.
  conn.on('error', (err) => logProblem('Voice connection error', err.message))
  conn.once(VoiceConnectionStatus.Ready, () => console.log(`Listening for who's speaking in "${channel.name}".`))
  // Receiver events are metadata only: we never call receiver.subscribe(), so no
  // audio stream is ever opened.
  conn.receiver.speaking.on('start', (userId) => state.speaking.add(userId))
  conn.receiver.speaking.on('end', (userId) => state.speaking.delete(userId))
  conn.on(VoiceConnectionStatus.Disconnected, () => leave(conn, channel.guild.id))
}

// --- Watch list ------------------------------------------------------------
let refreshing = null
let refreshAgain = false
let sweptRemoved = false

/** Fetch the channels to watch. A failed fetch keeps the last list. */
function refreshWatchList() {
  if (refreshing) {
    refreshAgain = true
    return refreshing
  }
  refreshing = (async () => {
    do {
      refreshAgain = false
      await applyWatchList()
    } while (refreshAgain)
  })().finally(() => {
    refreshing = null
  })
  return refreshing
}

async function applyWatchList() {
  let list
  try {
    list = await api.watchList(client.application.id)
  } catch (err) {
    logProblem('Could not fetch the watch list', err.status ? problemFor(err.status) : err.message)
    return
  }
  // A dropped channel's connection is closed by ensureVoice below.
  syncWatchList(states, list)
  if (!sweptRemoved) {
    // Servers that removed the bot while it was offline. An unavailable server
    // (a Discord outage) stays in the cache, so it isn't counted.
    sweptRemoved = true
    for (const guildId of removedGuilds(list, (id) => client.guilds.cache.has(id))) void removeLinks(guildId)
  }
  for (const guild of client.guilds.cache.values()) {
    if (guild.available !== false) ensureVoice(guild)
  }
}

async function removeLinks(guildId) {
  try {
    await api.unlink({ botId: client.application.id, guildId })
  } catch (err) {
    logProblem('Could not remove a server’s links', err.status ? problemFor(err.status) : err.message)
  }
}

// --- Slash commands --------------------------------------------------------
const serverOnly = {
  contexts: [InteractionContextType.Guild],
  integration_types: [ApplicationIntegrationType.GuildInstall],
}
const managersOnly = { ...serverOnly, default_member_permissions: String(PermissionFlagsBits.ManageGuild) }
const voiceChannelOption = (required, description) => ({
  type: ApplicationCommandOptionType.Channel,
  name: 'channel',
  description,
  channel_types: [ChannelType.GuildVoice],
  required,
})

const COMMANDS = [
  {
    ...serverOnly,
    name: 'roll',
    description: 'Roll dice, for example 2d6+3 or d20+5',
    options: [
      {
        type: ApplicationCommandOptionType.String,
        name: 'dice',
        description: 'What to roll: 2d6+3, d20+5, 1d8+1d6-1',
        required: true,
        max_length: 100,
      },
      {
        type: ApplicationCommandOptionType.String,
        name: 'mode',
        description: 'Roll every single d20 twice and keep one',
        required: false,
        choices: [
          { name: 'Advantage', value: 'advantage' },
          { name: 'Disadvantage', value: 'disadvantage' },
        ],
      },
    ],
  },
  {
    ...managersOnly,
    name: 'link',
    description: 'Link a voice channel to a Squonk’s Table campaign',
    options: [
      {
        type: ApplicationCommandOptionType.String,
        name: 'code',
        description: 'The code your DM got from the campaign’s Discord settings',
        required: true,
        max_length: 20,
      },
      voiceChannelOption(true, 'The voice channel your group plays in'),
    ],
  },
  {
    ...managersOnly,
    name: 'unlink',
    description: 'Stop sharing voice channels with Squonk’s Table',
    options: [voiceChannelOption(false, 'One channel. Leave empty to unlink every channel in this server.')],
  },
]

/** Register for all servers, and clear the old server-only /roll so it isn't listed twice. */
async function registerCommands() {
  try {
    await client.application.commands.set(COMMANDS)
    console.log('Slash commands registered: /roll, /link, /unlink.')
  } catch (err) {
    console.error('Could not register slash commands:', err.message)
    return
  }
  for (const guild of client.guilds.cache.values()) {
    try {
      if ((await guild.commands.fetch()).size) await guild.commands.set([])
    } catch (err) {
      console.error(`Could not clear old commands in "${guild.name}":`, err.message)
    }
  }
}

async function roll(interaction) {
  const result = rollExpression(interaction.options.getString('dice', true), {
    mode: interaction.options.getString('mode') ?? 'normal',
  })
  if (!result) {
    await interaction.reply({
      content: "I can't read that. Try `2d6+3` or `d20+5` (up to 100 dice, up to 1000 sides each).",
      flags: MessageFlags.Ephemeral,
    })
    return
  }
  const who = interaction.member?.displayName ?? interaction.user.username
  // allowedMentions stops a name or nickname from pinging anyone.
  await interaction.reply({ content: formatRoll(result, who), allowedMentions: { parse: [] } })
}

const attempts = createAttemptLimiter()
const UNREACHABLE = "I couldn't reach Squonk's Table. Try again in a minute."

/** Answers only the person who ran the command, and only if they manage the server. */
async function managerReply(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral })
  const reply = (content) => interaction.editReply({ content, allowedMentions: { parse: [] } })
  if (!interaction.inCachedGuild() || !interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
    await reply('You need the Manage Server permission for that.')
    return null
  }
  return reply
}

async function link(interaction) {
  const reply = await managerReply(interaction)
  if (!reply) return
  const { guild } = interaction
  if (attempts.blocked(guild.id)) return reply('Too many tries. Wait 10 minutes.')
  const channel = interaction.options.getChannel('channel', true)
  const needs = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect]
  const me = guild.members.me ?? (await guild.members.fetchMe())
  if (!channel.permissionsFor?.(me)?.has(needs)) return reply('I need View Channel and Connect on that channel.')

  let campaign
  try {
    campaign = await api.link({
      botId: client.application.id,
      code: interaction.options.getString('code', true),
      guildId: guild.id,
      channelId: channel.id,
      guildName: guild.name,
      channelName: channel.name,
    })
  } catch (err) {
    logProblem('/link failed', err.status ? problemFor(err.status) : err.message)
    return reply(UNREACHABLE)
  }
  if (campaign === null) {
    attempts.fail(guild.id)
    return reply("That code doesn't work. Ask your DM for a new one.")
  }
  await reply(`Linked #${channel.name} to the campaign ${campaign || '(unnamed)'}.`)
  await refreshWatchList()
}

async function unlink(interaction) {
  const reply = await managerReply(interaction)
  if (!reply) return
  const channel = interaction.options.getChannel('channel')
  let removed
  try {
    removed = await api.unlink({ botId: client.application.id, guildId: interaction.guild.id, channelId: channel?.id })
  } catch (err) {
    logProblem('/unlink failed', err.status ? problemFor(err.status) : err.message)
    return reply(UNREACHABLE)
  }
  const where = channel ? `#${channel.name}` : 'this server'
  if (!removed) return reply(`Nothing was linked to ${where}.`)
  await reply(`Unlinked ${removed} ${removed === 1 ? 'campaign' : 'campaigns'} from ${where}.`)
  await refreshWatchList()
}

const HANDLERS = { roll, link, unlink }

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return
  try {
    await HANDLERS[interaction.commandName]?.(interaction)
  } catch (err) {
    console.error(`/${interaction.commandName} failed:`, err.message)
  }
})

// --- Events ----------------------------------------------------------------
client.once(Events.ClientReady, async (c) => {
  console.log(`Discord: logged in as ${c.user.tag}.`)
  setInterval(tick, 250)
  setInterval(() => void refreshWatchList(), WATCH_REFRESH_MS)
  await refreshWatchList()
  await registerCommands()
})

client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  const guild = newState.guild ?? oldState.guild
  const watched = [oldState.channelId, newState.channelId].some(
    (channelId) => channelId && states.has(channelKey({ guildId: guild.id, channelId })),
  )
  if (!watched) return
  // Someone who left a channel stops "speaking" there.
  if (oldState.channelId !== newState.channelId) {
    states.get(channelKey({ guildId: guild.id, channelId: oldState.channelId }))?.speaking.delete(newState.id)
  }
  ensureVoice(guild)
})

// Fired when the bot is removed from a server. An outage fires GuildUnavailable instead.
client.on(Events.GuildDelete, (guild) => {
  if (guild.available === false) return
  const conn = getVoiceConnection(guild.id)
  if (conn) leave(conn, guild.id)
  for (const [key, state] of states) if (state.guildId === guild.id) states.delete(key)
  void removeLinks(guild.id)
})

client.login(DISCORD_BOT_TOKEN)

// Leave calls cleanly on shutdown.
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    for (const conn of getVoiceConnections().values()) conn.destroy()
    client.destroy()
    process.exit(0)
  })
}
