/** What a person should be told about saved maps a backup leaves out, or null when nothing is left out.
 *  `hidden`: saved maps of an account that isn't signed in. `missing`: saved maps whose image isn't on this device. */
export function backupWarning(hidden: number, missing: number): string | null {
  const maps = (n: number) => `${n} saved map${n === 1 ? '' : 's'}`
  const parts: string[] = []
  if (hidden > 0) parts.push(`${maps(hidden)} belong${hidden === 1 ? 's' : ''} to an account you aren't signed in to, so ${hidden === 1 ? 'it isn' : 'they aren'}'t in the backup. Sign in, then back up again.`)
  if (missing > 0) parts.push(`${maps(missing)} ${missing === 1 ? 'is' : 'are'} in the backup without ${missing === 1 ? 'its image' : 'their images'}, because ${missing === 1 ? 'it isn' : 'they aren'}'t on this device yet.`)
  return parts.length ? parts.join(' ') : null
}

/** The note shown where saved maps are listed, when some belong to an account that isn't signed in. */
export function hiddenMapsNote(hidden: number): string | null {
  if (hidden <= 0) return null
  return `${hidden} saved map${hidden === 1 ? ' belongs' : 's belong'} to an account you aren't signed in to. Sign in to see ${hidden === 1 ? 'it' : 'them'}.`
}
