import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router-dom'
import { Loader2 } from 'lucide-react'

type Variant = 'gold' | 'primary' | 'outline' | 'ghost' | 'danger' | 'light'
type Size = 'md' | 'lg' | 'sm'

const base =
  'inline-flex select-none items-center justify-center gap-2 rounded-xl font-semibold transition duration-200 ' +
  'disabled:cursor-not-allowed disabled:opacity-55 active:scale-[0.98] motion-reduce:active:scale-100'

const variants: Record<Variant, string> = {
  gold: 'bg-gradient-to-b from-gold-400 to-gold-600 text-night-950 shadow-card hover:from-gold-300 hover:to-gold-500',
  primary: 'bg-night-800 text-white shadow-card hover:bg-night-700',
  outline: 'border-2 border-night-200 bg-white text-night-800 hover:border-gold-500 hover:bg-gold-50',
  ghost: 'text-night-700 hover:bg-night-50',
  danger: 'bg-wine-700 text-white shadow-card hover:bg-wine-600',
  light: 'border border-white/30 bg-white/10 text-white backdrop-blur hover:bg-white/20',
}

const sizes: Record<Size, string> = {
  sm: 'min-h-10 px-4 text-sm',
  md: 'min-h-12 px-5 text-[0.95rem]',
  lg: 'min-h-14 px-7 text-base',
}

export const buttonClass = (variant: Variant = 'primary', size: Size = 'md', extra = '') =>
  `${base} ${variants[variant]} ${sizes[size]} ${extra}`

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = 'primary', size = 'md', loading = false, icon, className = '', children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={buttonClass(variant, size, className)} {...rest}>
      {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
})

interface LinkButtonProps extends LinkProps {
  variant?: Variant
  size?: Size
  icon?: ReactNode
}

export function LinkButton({ variant = 'primary', size = 'md', icon, className = '', children, ...rest }: LinkButtonProps) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
    </Link>
  )
}
