import { Crown, Lock, Medal, Trophy } from 'lucide-react'
import { BibleIcon, CandleIcon, ChaliceIcon } from '@/components/icons/Liturgical'

const ICONS: Record<string, (p: { className?: string; size?: number }) => React.JSX.Element> = {
  debutant: (p) => <CandleIcon {...p} />,
  servant_applique: (p) => <Medal className={p.className} size={p.size} aria-hidden />,
  expert_liturgique: (p) => <BibleIcon {...p} />,
  maitre_liturgie: (p) => <ChaliceIcon {...p} />,
  champion: (p) => <Trophy className={p.className} size={p.size} aria-hidden />,
}

/** Médaillon d'une récompense : doré et lumineux si obtenue, éteint avec un cadenas sinon. */
export function BadgeEmblem({ code, earned, size = 84, onDark = false }: { code: string; earned: boolean; size?: number; onDark?: boolean }) {
  const Icon = ICONS[code] ?? ((p) => <Crown className={p.className} size={p.size} aria-hidden />)
  const hex = 'polygon(50% 0, 93% 25%, 93% 75%, 50% 100%, 7% 75%, 7% 25%)'
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} aria-hidden>
      <div
        className={`absolute inset-0 ${earned ? 'bg-gradient-to-br from-gold-200 via-gold-400 to-gold-700' : onDark ? 'bg-white/20' : 'bg-night-200/70'}`}
        style={{ clipPath: hex }}
      />
      <div
        className={`absolute inset-[5px] flex items-center justify-center ${earned ? 'bg-gradient-to-br from-night-800 to-night-950 text-gold-300' : onDark ? 'bg-night-900 text-night-300' : 'bg-night-100 text-night-300'}`}
        style={{ clipPath: hex }}
      >
        <Icon size={size * 0.4} className={earned ? '' : 'opacity-70'} />
      </div>
      {earned && <span className="pointer-events-none absolute inset-0 animate-glow rounded-full" />}
      {!earned && (
        <span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-night-700 text-white ring-2 ${onDark ? 'ring-night-900' : 'ring-white'}">
          <Lock className="h-3 w-3" />
        </span>
      )}
    </div>
  )
}
