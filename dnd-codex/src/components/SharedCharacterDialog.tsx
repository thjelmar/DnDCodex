import { Modal } from './Modal'
import { CharacterSheetView } from './CharacterSheet'
import type { SharedCharacter } from '../lib/sharedCharacter'

/**
 * T-270: the Game Master's read-only view of a player's active character. Nothing on it
 * rolls or edits. Closes with the Close button, Escape, or a tap outside. The sheet scrolls
 * inside the pop-up so it fits a phone held either way up.
 */
export function SharedCharacterDialog({ character, playerName, onClose }: { character: SharedCharacter; playerName: string; onClose: () => void }) {
  return (
    <Modal
      title={character.name}
      onClose={onClose}
      footer={
        <button className="btn primary" data-testid="shared-char-close" onClick={onClose}>
          Close
        </button>
      }
    >
      <div className="faint" style={{ fontSize: 12, marginTop: -8, marginBottom: 8 }}>
        {playerName}’s character. You can look, not change. Their notes and backstory stay private.
      </div>
      <div data-testid="shared-char-sheet" style={{ maxHeight: 'calc(100dvh - 190px)', overflowY: 'auto', overscrollBehavior: 'contain' }}>
        <CharacterSheetView value={character.sheet} readOnly />
      </div>
    </Modal>
  )
}
