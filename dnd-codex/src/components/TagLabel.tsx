import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { tagHue, tagText } from '../lib/noteBoard'

/** The one way a tag looks: a colored label with just the word (T-211). With `to`
 *  it is a link. `children` follow the word (a count, a remove button). */
export function TagLabel({
  tag,
  to,
  size,
  children,
}: {
  tag: string
  to?: string
  size?: 'small' | 'large'
  children?: ReactNode
}) {
  const className = size ? `tag-label ${size}` : 'tag-label'
  const style = { '--tag-hue': tagHue(tag) } as CSSProperties
  if (to) {
    return (
      <Link to={to} className={className} style={style} onClick={(e) => e.stopPropagation()}>
        {tagText(tag)}
        {children}
      </Link>
    )
  }
  return (
    <span className={className} style={style}>
      {tagText(tag)}
      {children}
    </span>
  )
}
