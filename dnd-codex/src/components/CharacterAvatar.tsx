import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { TokenIcon } from './TokenIcon'
import { characterAutoIcon } from '../lib/characters'
import { GENERIC_TOKEN_ICON, isTokenIcon } from '../lib/tokenIcons'
import type { PlayerNote } from '../db/types'

/**
 * A round picture for a list row (T-138): characters and NPCs. Same order as the token: an icon
 * picked on purpose, then the portrait (a stored image, or an inline data URL for a library
 * character), then the automatic icon.
 */
export function EntityAvatar({
  imageId,
  portrait,
  tokenIcon,
  autoIcon,
  size = 40,
}: {
  imageId?: string | null
  portrait?: string | null
  tokenIcon?: string | null
  autoIcon: string | null
  size?: number
}) {
  const picked = isTokenIcon(tokenIcon)
  const stored = useLiveQuery(() => (imageId && !picked && !portrait ? db.images.get(imageId) : undefined), [imageId, picked, portrait])
  const image = picked ? undefined : portrait ? { dataUrl: portrait } : stored
  return (
    <span className="char-avatar" style={{ width: size, height: size }} aria-hidden="true">
      {image ? (
        <img src={image.dataUrl} alt="" />
      ) : (
        <TokenIcon id={(picked ? tokenIcon : autoIcon) ?? GENERIC_TOKEN_ICON} size={Math.round(size * 0.62)} />
      )}
    </span>
  )
}

/** The avatar of a player character: a campaign note or a library record. */
export function CharacterAvatar({
  note,
  size = 40,
}: {
  note: Pick<PlayerNote, 'title' | 'tokenIcon' | 'characterData'> & { imageId?: string | null; portrait?: string | null }
  size?: number
}) {
  return <EntityAvatar imageId={note.imageId} portrait={note.portrait} tokenIcon={note.tokenIcon} autoIcon={characterAutoIcon(note)} size={size} />
}
