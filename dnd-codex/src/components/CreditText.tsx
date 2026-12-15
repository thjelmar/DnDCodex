import { displayCredit, splitCredit } from '../lib/ownerCredit'
import { safeHttpUrl } from '../lib/safeUrl'

/**
 * A saved map credit. The first line is the credit line (linked when the map has a safe
 * credit link). Any artist credits follow on their own line as plain text, never a link.
 */
export function CreditText({ credit, url }: { credit: string; url?: string | null }) {
  const { line, artists } = splitCredit(displayCredit(credit))
  const href = safeHttpUrl(url ?? null)
  return (
    <>
      {href ? <a href={href} target="_blank" rel="noopener noreferrer">{line}</a> : line}
      {artists && (
        <>
          <br />
          {artists}
        </>
      )}
    </>
  )
}
