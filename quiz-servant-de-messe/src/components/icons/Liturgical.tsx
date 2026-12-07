import type { SVGProps } from 'react'

/** Icônes liturgiques dessinées pour le projet (trait fin, 24×24, couleur héritée du texte). */
type IconProps = SVGProps<SVGSVGElement> & { size?: number | string }

function Svg({ size = 24, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  )
}

export const CrossIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 2.5v19" />
    <path d="M6.5 8h11" />
  </Svg>
)

export const ChaliceIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6.5 3h11l-.7 5.4a4.8 4.8 0 0 1-9.6 0L6.5 3Z" />
    <path d="M7 6.5h10" />
    <path d="M12 13.2V18" />
    <path d="M9.4 18h5.2" />
    <path d="M7.5 21h9" />
  </Svg>
)

export const BibleIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 5.2c2.6-1.1 5.2-.9 8 .9 2.8-1.8 5.4-2 8-.9v13.1c-2.6-1.1-5.2-.9-8 .9-2.8-1.8-5.4-2-8-.9V5.2Z" />
    <path d="M12 6.1v13.1" />
    <path d="M15.6 8.4v3.6M14.3 9.7h2.6" />
  </Svg>
)

export const CenserIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="3.4" r="1.2" />
    <path d="M12 4.6v3.1" />
    <path d="M12 7.7 8 11M12 7.7l4 3.3" />
    <path d="M7.2 12.4a4.8 4.8 0 0 1 9.6 0" />
    <path d="M6.2 12.4h11.6c-.2 4-2.4 6.4-5.8 6.4s-5.6-2.4-5.8-6.4Z" />
    <path d="M10 21.2h4" />
  </Svg>
)

export const VestmentIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8.2 3 12 5l3.8-2L20 6.6l-2.4 3.3v11.1H6.4V9.9L4 6.6 8.2 3Z" />
    <path d="M9.2 3.6c.7 1.6 1.7 2.4 2.8 2.4s2.1-.8 2.8-2.4" />
    <path d="M12 6v14.6" />
  </Svg>
)

export const CandleIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 2c2.3 2.5 2.8 4.1.2 6.2C9.3 6.1 9.8 4.4 12 2Z" />
    <path d="M9 10.5h6V21H9z" />
    <path d="M7.5 21h9" />
    <path d="M12 8.4v2.1" />
  </Svg>
)

export const BellIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3v1.6" />
    <path d="M5.8 17.5c0-1.4 1.2-1.9 1.2-5.2a5 5 0 0 1 10 0c0 3.3 1.2 3.8 1.2 5.2H5.8Z" />
    <path d="M10.3 20a1.8 1.8 0 0 0 3.4 0" />
  </Svg>
)

export const PrayingHandsIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 21.3c-3.2-2.1-6.3-4.8-6.3-8.9V6.6l3.2 2.7V4.1l3.1 3.2 3.1-3.2v5.2l3.2-2.7v5.8c0 4.1-3.1 6.8-6.3 8.9Z" />
    <path d="M12 7.3v13.2" />
  </Svg>
)

const ICONS: Record<string, (p: IconProps) => React.JSX.Element> = {
  croix: CrossIcon,
  calice: ChaliceIcon,
  bible: BibleIcon,
  encensoir: CenserIcon,
  aube: VestmentIcon,
  cierge: CandleIcon,
  cloche: BellIcon,
  mains: PrayingHandsIcon,
}

/** Icône d'une catégorie à partir de son nom d'icône stocké en base. */
export function CategoryIcon({ name, ...p }: IconProps & { name: string }) {
  const Icon = ICONS[name] ?? BibleIcon
  return <Icon {...p} />
}

export const ICON_NAMES = Object.keys(ICONS)
