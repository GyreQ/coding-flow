import type { JSX, SVGProps } from 'react'

type P = SVGProps<SVGSVGElement>

function base(props: P): P {
  return {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    ...props
  }
}

export function IconPlus(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

export function IconSettings(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}

export function IconSearch(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  )
}

export function IconArrowRight(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="M5 12h14m-6-6 6 6-6 6" />
    </svg>
  )
}

export function IconX(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
}

export function IconSend(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="m22 2-7 20-4-9-9-4z" />
      <path d="M22 2 11 13" />
    </svg>
  )
}

export function IconChat(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  )
}

export function IconFile(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
    </svg>
  )
}

export function IconGitBranch(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <circle cx="6" cy="6" r="2.6" />
      <circle cx="6" cy="18" r="2.6" />
      <circle cx="18" cy="8" r="2.6" />
      <path d="M6 8.6v6.8M18 10.6c0 3-2.5 4-5.5 4.5-2.4.4-4.6 1-4.6 2.9" />
    </svg>
  )
}

export function IconLayers(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="m12 2 9 5-9 5-9-5z" />
      <path d="m3 12 9 5 9-5" />
      <path d="m3 17 9 5 9-5" />
    </svg>
  )
}

export function IconSparkle(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="M12 3v3m0 12v3M5.6 5.6l2.2 2.2m8.4 8.4 2.2 2.2M3 12h3m12 0h3M5.6 18.4l2.2-2.2m8.4-8.4 2.2-2.2" />
      <circle cx="12" cy="12" r="3.2" />
    </svg>
  )
}

export function IconTrash(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
    </svg>
  )
}

export function IconDoc(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M9 13h6M9 17h6" />
    </svg>
  )
}

export function IconShield(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="M12 2 4 5.5V11c0 5 3.4 8.7 8 11 4.6-2.3 8-6 8-11V5.5z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  )
}

export function IconCode(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14" />
    </svg>
  )
}

export function IconSun(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.32-11.32 1.41-1.41" />
    </svg>
  )
}

export function IconMoon(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z" />
    </svg>
  )
}

export function IconChevronRight(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  )
}

export function IconExternal(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="M14 4h6v6M20 4l-9 9M18 13v7H4V6h7" />
    </svg>
  )
}

export function IconCheck(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="m5 12 4 4L19 6" />
    </svg>
  )
}

export function IconClock(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  )
}

export function IconInbox(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="M4 4h16v16H4z" />
      <path d="M4 14h4l2 3h4l2-3h4" />
    </svg>
  )
}

export function IconBot(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <rect x="4" y="7" width="16" height="13" rx="3" />
      <path d="M12 3v4M8 12h.01M16 12h.01M8 16h8" />
    </svg>
  )
}

export function IconPlay(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="m8 5 11 7-11 7z" />
    </svg>
  )
}

export function IconPause(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <path d="M8 5v14M16 5v14" />
    </svg>
  )
}

export function IconMore(p: P): JSX.Element {
  return (
    <svg {...base(p)}>
      <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

/** 应用 Logo：多路并行汇聚成一条流 — 与 UI 图标同语言的手绘 SVG，颜色跟随 currentColor */
export function LogoMark({ size = 22 }: { size?: number }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M3 7.5h4.5c2.7 0 3 4.5 6 4.5h3M3 16.5h4.5c2.7 0 3-4.5 6-4.5h3"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="m17 8.2 3.8 3.8-3.8 3.8"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
