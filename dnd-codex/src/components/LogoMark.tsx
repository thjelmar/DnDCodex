import logoUrl from '../assets/logo-mark.svg?url'

// The favicon artwork as the brand icon (T-205). It is painted as a mask in the
// theme's accent colour, so it stays sharp at any pixel density and reads on
// both the dark and the light theme. Decorative: the app name sits next to it.
export function LogoMark({ size }: { size: number }) {
  return (
    <span
      className="logo-mark"
      aria-hidden
      style={{ width: size, height: size, WebkitMaskImage: `url(${logoUrl})`, maskImage: `url(${logoUrl})` }}
    />
  )
}
