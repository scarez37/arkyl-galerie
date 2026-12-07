import { useId, type ReactNode } from 'react'

/**
 * Illustrations originales (SVG) des huit catégories. Elles ne contiennent aucun texte et sont purement
 * décoratives (aria-hidden) : le nom de la catégorie est toujours écrit dans la carte.
 * Pour les remplacer par de vraies photos de votre paroisse, voir docs/PERSONNALISER_LE_DESIGN.md.
 */
const W = 400
const H = 240

function Frame({ id, from, to, glow = '#d4aa4d', glowAt = [200, 110] as [number, number], children }: { id: string; from: string; to: string; glow?: string; glowAt?: [number, number]; children: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}bg`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
        <radialGradient id={`${id}glow`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor={glow} stopOpacity="0.55" />
          <stop offset="1" stopColor={glow} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f1dc9d" />
          <stop offset="0.5" stopColor="#d4aa4d" />
          <stop offset="1" stopColor="#a47a2c" />
        </linearGradient>
        <linearGradient id={`${id}ivory`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e8e0cc" />
        </linearGradient>
        <linearGradient id={`${id}flame`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#e2792b" />
          <stop offset="0.6" stopColor="#ffd25a" />
          <stop offset="1" stopColor="#fff4c4" />
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#${id}bg)`} />
      <circle cx={glowAt[0]} cy={glowAt[1]} r="170" fill={`url(#${id}glow)`} />
      <g opacity="0.5">
        {Array.from({ length: 9 }, (_, r) =>
          Array.from({ length: 16 }, (_, c) => <circle key={`${r}-${c}`} cx={12 + c * 26 + (r % 2) * 13} cy={10 + r * 28} r="1" fill="#d4aa4d" opacity="0.28" />),
        )}
      </g>
      {children}
    </svg>
  )
}

const Flame = ({ x, y, s = 1, id }: { x: number; y: number; s?: number; id: string }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <circle r="22" fill="#ffd25a" opacity="0.22" />
    <path d="M0 -20c9 10 11 17 0 25-11-8-9-15 0-25Z" fill={`url(#${id}flame)`} />
  </g>
)

const Cross = ({ x, y, h = 30, color, w = 4 }: { x: number; y: number; h?: number; color: string; w?: number }) => (
  <path d={`M${x} ${y}v${h}M${x - h * 0.34} ${y + h * 0.3}h${h * 0.68}`} stroke={color} strokeWidth={w} strokeLinecap="round" fill="none" />
)

/* ── 1. Liturgie et déroulement de la messe : autel, calice, hostie, cierges ── */
function Liturgie({ id }: { id: string }) {
  return (
    <Frame id={id} from="#0a1229" to="#22325f" glowAt={[200, 80]}>
      <g fill="none" stroke="#d4aa4d" strokeOpacity="0.22" strokeWidth="2">
        <path d="M30 170V70a30 30 0 0 1 60 0v100M310 170V70a30 30 0 0 1 60 0v100" />
      </g>
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2
        return <line key={i} x1={200 + Math.cos(a) * 30} y1={64 + Math.sin(a) * 30} x2={200 + Math.cos(a) * 46} y2={64 + Math.sin(a) * 46} stroke="#e0c070" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
      })}
      <circle cx="200" cy="64" r="22" fill={`url(#${id}ivory)`} stroke="#d4aa4d" strokeWidth="2" />
      <Cross x={200} y={52} h={24} color="#c4953a" w={3} />
      {/* cierges */}
      {[
        [88, 58, 15],
        [128, 40, 12],
        [272, 40, 12],
        [312, 58, 15],
      ].map(([x, h, w]) => (
        <g key={x}>
          <rect x={x - w / 2} y={168 - h} width={w} height={h} rx="2" fill={`url(#${id}ivory)`} />
          <Flame x={x} y={168 - h - 14} s={w > 13 ? 1 : 0.85} id={id} />
        </g>
      ))}
      {/* calice */}
      <path d="M172 96h56c0 36-14 44-28 46-14-2-28-10-28-46Z" fill={`url(#${id}gold)`} />
      <path d="M176 108h48" stroke="#fff3c7" strokeOpacity="0.55" strokeWidth="2" />
      <rect x="195" y="140" width="10" height="18" fill={`url(#${id}gold)`} />
      <ellipse cx="200" cy="148" rx="9" ry="4" fill="#e0c070" />
      <path d="M170 168q30-22 60 0Z" fill={`url(#${id}gold)`} />
      {/* autel */}
      <rect x="40" y="168" width="320" height="10" fill={`url(#${id}gold)`} />
      <rect x="52" y="178" width="296" height="62" fill={`url(#${id}ivory)`} />
      <Cross x={200} y={190} h={30} color="#c4953a" w={3.5} />
      <path d="M52 232h296" stroke="#d4aa4d" strokeWidth="2" strokeDasharray="2 5" />
    </Frame>
  )
}

/* ── 2. Objets liturgiques : ostensoir, calice, encensoir ── */
function Objets({ id }: { id: string }) {
  return (
    <Frame id={id} from="#4f1a2b" to="#0f1a38" glowAt={[200, 105]}>
      {Array.from({ length: 24 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2
        const r2 = i % 2 ? 62 : 76
        return <line key={i} x1={200 + Math.cos(a) * 34} y1={104 + Math.sin(a) * 34} x2={200 + Math.cos(a) * r2} y2={104 + Math.sin(a) * r2} stroke={`url(#${id}gold)`} strokeWidth={i % 2 ? 3 : 4} strokeLinecap="round" />
      })}
      <circle cx="200" cy="104" r="33" fill={`url(#${id}gold)`} />
      <circle cx="200" cy="104" r="24" fill={`url(#${id}ivory)`} />
      <Cross x={200} y={92} h={24} color="#c4953a" w={3} />
      <path d="M194 138h12l3 40h-18Z" fill={`url(#${id}gold)`} />
      <ellipse cx="200" cy="152" rx="11" ry="5" fill="#e0c070" />
      <path d="M168 206q32-34 64 0Z" fill={`url(#${id}gold)`} />
      {/* petit calice à gauche */}
      <g transform="translate(60 120)">
        <path d="M0 0h50c0 30-13 40-25 42C13 40 0 30 0 0Z" fill={`url(#${id}gold)`} />
        <rect x="21" y="40" width="8" height="26" fill={`url(#${id}gold)`} />
        <path d="M6 86q19-20 38 0Z" fill={`url(#${id}gold)`} transform="translate(0 -20)" />
      </g>
      {/* encensoir à droite */}
      <g transform="translate(300 40)">
        <circle cx="25" cy="0" r="5" fill="none" stroke="#e0c070" strokeWidth="2.5" />
        <path d="M25 5v40M25 20 8 56M25 20l17 36" stroke="#e0c070" strokeWidth="2" fill="none" />
        <path d="M2 62a23 23 0 0 1 46 0Z" fill={`url(#${id}gold)`} />
        <path d="M0 64h50c-1 18-11 30-25 30S1 82 0 64Z" fill="#a47a2c" />
        <path d="M40 4c-12-10 12-14 0-26M52 14c-12-8 10-14 2-24" stroke="#fbf8f1" strokeOpacity="0.5" strokeWidth="3" strokeLinecap="round" fill="none" />
      </g>
      <rect x="0" y="206" width="400" height="34" fill="#0a1229" opacity="0.5" />
    </Frame>
  )
}

/* ── 3. Vêtements liturgiques : aube, cordon, étole ── */
function Vetements({ id }: { id: string }) {
  return (
    <Frame id={id} from="#182448" to="#0a1229" glow="#c4953a" glowAt={[200, 120]}>
      <path d="M200 34v-9a6 6 0 1 1 6 6M200 34 138 66M200 34l62 32" stroke="#d4aa4d" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M150 62 176 50q24 18 48 0l26 12 50 56-30 15-14-26 8 130H136l8-130-14 26-30-15Z" fill={`url(#${id}ivory)`} />
      <path d="M176 50q24 20 48 0" stroke="#bdb39a" strokeWidth="2" fill="none" />
      <path d="M182 56l16 8-8 150h-24Zm36 0-16 8 8 150h24Z" fill="#8f2640" />
      <path d="M182 56l16 8-8 150h-24Zm36 0-16 8 8 150h24Z" fill="none" stroke="#d4aa4d" strokeWidth="1.6" />
      <Cross x={177} y={178} h={20} color="#e0c070" w={2.6} />
      <Cross x={223} y={178} h={20} color="#e0c070" w={2.6} />
      <path d="M144 146q56 20 112 0" stroke="#3c8f5a" strokeWidth="6" strokeLinecap="round" fill="none" />
      <path d="M252 148q12 26 4 50" stroke="#3c8f5a" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M137 218h126" stroke="#d4aa4d" strokeWidth="2.5" strokeDasharray="1 5" strokeLinecap="round" />
      {/* petites pastilles des couleurs liturgiques */}
      {['#7b4bb0', '#f5ebcb', '#3c8f5a', '#b03652', '#e29bb5'].map((c, i) => (
        <circle key={c} cx={290 + i * 18} cy={206} r="7" fill={c} stroke="#d4aa4d" strokeOpacity="0.6" />
      ))}
    </Frame>
  )
}

/* ── 4. Bible et Évangile : livre ouvert et rayons de lumière ── */
function Bible({ id }: { id: string }) {
  return (
    <Frame id={id} from="#0a1229" to="#22325f" glowAt={[200, 70]}>
      {Array.from({ length: 9 }, (_, i) => {
        const x = 40 + i * 40
        return <path key={i} d={`M200 -10 ${x - 10} 170 ${x + 10} 170Z`} fill="#e0c070" opacity={0.06 + (i % 2) * 0.05} />
      })}
      <Cross x={200} y={34} h={34} color="#e0c070" w={4} />
      <circle cx="200" cy="50" r="30" fill={`url(#${id}glow)`} />
      <path d="M200 100q-52-22-112-8v96q60-12 112 10Z" fill={`url(#${id}ivory)`} />
      <path d="M200 100q52-22 112-8v96q-60-12-112 10Z" fill="#f3ecdb" />
      <path d="M84 188q58-12 116 10 58-22 116-10v12q-58-10-116 12-58-22-116-12Z" fill="#741f35" />
      <g stroke="#b8ad93" strokeWidth="1.2" strokeLinecap="round" opacity="0.85">
        {Array.from({ length: 6 }, (_, i) => (
          <g key={i}>
            <path d={`M104 ${112 + i * 11}q40-8 82 6`} />
            <path d={`M214 ${118 + i * 11}q42-14 82-6`} />
          </g>
        ))}
      </g>
      <path d="M200 100v108" stroke="#c4b99f" strokeWidth="2" />
      <path d="M206 104v96l8-10 8 10V108Z" fill="#b03652" />
      <path d="M118 108h10v14h-10Z" fill="#d4aa4d" opacity="0.9" />
      <rect x="120" y="206" width="160" height="10" rx="3" fill="#0a1229" opacity="0.5" />
    </Frame>
  )
}

/* ── 5. Année liturgique : roue des couleurs liturgiques ── */
function Annee({ id }: { id: string }) {
  const colors = ['#7b4bb0', '#f5ebcb', '#3c8f5a', '#b03652', '#e29bb5']
  const r = 70
  const c = 2 * Math.PI * r
  const seg = c / colors.length
  return (
    <Frame id={id} from="#0a1229" to="#182448" glowAt={[200, 120]}>
      <circle cx="200" cy="120" r="96" fill="none" stroke="#d4aa4d" strokeOpacity="0.55" strokeWidth="1.5" strokeDasharray="2 7" />
      {colors.map((col, i) => (
        <circle key={col} cx="200" cy="120" r={r} fill="none" stroke={col} strokeWidth="26" strokeDasharray={`${seg - 3} ${c}`} strokeDashoffset={-i * seg} transform="rotate(-90 200 120)" />
      ))}
      <circle cx="200" cy="120" r="48" fill="#0f1a38" stroke="#d4aa4d" strokeWidth="2" />
      <Cross x={200} y={98} h={44} color="#e0c070" w={4.5} />
      {[
        [64, 52, 3],
        [336, 60, 2.4],
        [88, 190, 2.4],
        [322, 186, 3],
        [40, 120, 2],
        [362, 126, 2],
      ].map(([x, y, s]) => (
        <path key={`${x}${y}`} d={`M${x} ${y - s * 3}l${s * 0.9} ${s * 2.1} ${s * 2.1} ${s * 0.9}-${s * 2.1} ${s * 0.9}-${s * 0.9} ${s * 2.1}-${s * 0.9}-${s * 2.1}-${s * 2.1}-${s * 0.9} ${s * 2.1}-${s * 0.9}Z`} fill="#e0c070" opacity="0.8" />
      ))}
    </Frame>
  )
}

/* ── 6. Gestes et attitudes : mains jointes, chapelet, rayons ── */
function Gestes({ id }: { id: string }) {
  return (
    <Frame id={id} from="#5f1c2f" to="#0f1a38" glowAt={[200, 110]}>
      {Array.from({ length: 14 }, (_, i) => {
        const a = Math.PI + (i / 13) * Math.PI
        return <line key={i} x1={200 + Math.cos(a) * 86} y1={206 + Math.sin(a) * 86} x2={200 + Math.cos(a) * 160} y2={206 + Math.sin(a) * 160} stroke="#e0c070" strokeOpacity="0.28" strokeWidth="3" strokeLinecap="round" />
      })}
      {/* chapelet */}
      {Array.from({ length: 17 }, (_, i) => {
        const a = (i / 16) * Math.PI
        return <circle key={i} cx={200 + Math.cos(a) * 124} cy={92 + Math.sin(a) * 112} r={i % 4 === 2 ? 4.4 : 2.8} fill="#e0c070" />
      })}
      {/* mains jointes, vues de profil */}
      <path d="M200 46c12 8 30 36 34 72 3 26-2 52-12 72h-44c-10-20-15-46-12-72 4-36 22-64 34-72Z" fill={`url(#${id}ivory)`} stroke="#c9bfa6" strokeWidth="2" />
      <g stroke="#b8ad93" strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M200 46c6 24 8 56 6 94" />
        <path d="M214 62c8 20 10 42 8 66" />
        <path d="M226 90c4 14 5 28 2 42" />
      </g>
      <path d="M178 136c-14 6-18 24-10 40 8 6 20 0 24-12 4-14 0-26-14-28Z" fill="#f6f0e0" stroke="#c9bfa6" strokeWidth="2" />
      <path d="M170 190h60l10 20H160Z" fill={`url(#${id}gold)`} />
      <path d="M200 206l0 0" />
      <Cross x={200} y={214} h={20} color="#e0c070" w={2.6} />
    </Frame>
  )
}

/* ── 7. Rôle du servant : deux servants, cierge et croix de procession ── */
function Servant({ x, id, prop }: { x: number; id: string; prop: 'candle' | 'cross' }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <ellipse cx="0" cy="224" rx="46" ry="6" fill="#000" opacity="0.28" />
      <path d="M-22 86h44l22 134h-88Z" fill={`url(#${id}ivory)`} />
      <path d="M-22 86q22 14 44 0" stroke="#bdb39a" strokeWidth="2" fill="none" />
      <path d="M-30 150q30 10 60 0" stroke="#3c8f5a" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M-22 90-44 150l12 6 18-40Z M22 90l22 60-12 6-18-40Z" fill="#f3ecdb" />
      <circle cx="0" cy="66" r="15" fill="#6b4a35" />
      <path d="M-15 62q15-20 30 0" fill="#1c1410" />
      <circle cx="-38" cy="152" r="6" fill="#6b4a35" />
      <circle cx="38" cy="152" r="6" fill="#6b4a35" />
      {prop === 'candle' ? (
        <g>
          <rect x="30" y="100" width="9" height="52" rx="2" fill={`url(#${id}ivory)`} />
          <Flame x={34.5} y={88} s={0.8} id={id} />
        </g>
      ) : (
        <g>
          <rect x="34" y="40" width="5" height="112" fill="#a47a2c" />
          <Cross x={36.5} y={14} h={40} color="#e0c070" w={5} />
        </g>
      )}
    </g>
  )
}

function Role({ id }: { id: string }) {
  return (
    <Frame id={id} from="#0a1229" to="#22325f" glowAt={[200, 110]}>
      <path d="M0 222h400v18H0Z" fill="#0a1229" opacity="0.65" />
      <path d="M150 20v110M120 52h60" stroke="#d4aa4d" strokeOpacity="0.18" strokeWidth="12" strokeLinecap="round" />
      <Servant x={130} id={id} prop="candle" />
      <Servant x={270} id={id} prop="cross" />
      <path d="M170 224h60" stroke="#d4aa4d" strokeWidth="2" strokeDasharray="2 6" strokeLinecap="round" />
    </Frame>
  )
}

/* ── 8. Culture catholique : basilique, aube sur la Côte d'Ivoire ── */
function Culture({ id }: { id: string }) {
  const palm = (x: number, flip = 1) => (
    <g transform={`translate(${x} 214) scale(${flip} 1)`}>
      <path d="M0 0q6-40 -2-86" stroke="#0a1229" strokeWidth="5" fill="none" />
      {[-70, -40, -12, 14, 42, 70].map((a) => (
        <path key={a} d="M-2 -86q30-26 62-10q-34-2-62 10Z" fill="#0a1229" transform={`rotate(${a} -2 -86)`} />
      ))}
    </g>
  )
  return (
    <Frame id={id} from="#182448" to="#e0c070" glow="#fff3c7" glowAt={[200, 168]}>
      <path d="M0 0h400v240H0Z" fill="#8f2640" opacity="0.28" />
      <circle cx="200" cy="168" r="46" fill="#ffe9a8" opacity="0.95" />
      <circle cx="200" cy="168" r="72" fill="#ffe9a8" opacity="0.2" />
      {palm(46)}
      {palm(354, -1)}
      <g fill="#0a1229">
        <path d="M142 160a58 58 0 0 1 116 0Z" />
        <rect x="142" y="160" width="116" height="16" />
        <rect x="196" y="82" width="8" height="14" />
        <rect x="150" y="176" width="100" height="6" />
        {[96, 118, 140, 160, 180, 200, 220, 240, 260, 282, 304].map((x) => (
          <rect key={x} x={x - 4} y="182" width="8" height="30" />
        ))}
        <rect x="84" y="178" width="232" height="6" />
        <rect x="72" y="212" width="256" height="10" />
        <rect x="0" y="222" width="400" height="18" />
      </g>
      <Cross x={200} y={46} h={40} color="#0a1229" w={5} />
    </Frame>
  )
}

const SCENES: Record<string, (p: { id: string }) => React.JSX.Element> = {
  'liturgie-messe': Liturgie,
  'objets-liturgiques': Objets,
  'vetements-liturgiques': Vetements,
  'bible-evangile': Bible,
  'annee-liturgique': Annee,
  'gestes-attitudes': Gestes,
  'role-servant': Role,
  'culture-catholique': Culture,
}

/** Illustration d'une catégorie (par son « slug ») ; une scène générique (Bible) sert de repli. */
export function CategoryArt({ slug, className = '' }: { slug: string; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const Scene = SCENES[slug] ?? Bible
  return (
    <div className={`overflow-hidden ${className}`} aria-hidden>
      <Scene id={`a${id}`} />
    </div>
  )
}

/** Teinte d'accent de chaque catégorie (pastille et survol). */
export const CATEGORY_ACCENT: Record<string, string> = {
  'liturgie-messe': 'from-gold-400 to-gold-600',
  'objets-liturgiques': 'from-wine-500 to-wine-700',
  'vetements-liturgiques': 'from-night-400 to-night-600',
  'bible-evangile': 'from-gold-300 to-gold-500',
  'annee-liturgique': 'from-emerald-500 to-emerald-700',
  'gestes-attitudes': 'from-wine-400 to-wine-600',
  'role-servant': 'from-night-500 to-night-700',
  'culture-catholique': 'from-gold-500 to-wine-600',
}
