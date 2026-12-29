/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  /** The Discord bot's application ID (public), for the invite link. */
  readonly VITE_DISCORD_BOT_ID?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
