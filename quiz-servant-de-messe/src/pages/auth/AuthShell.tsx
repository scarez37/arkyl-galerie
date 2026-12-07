import type { ReactNode } from 'react'
import { LogoMark } from '@/components/icons/Logo'

export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col px-4 py-12">
      <div className="mb-6 flex flex-col items-center text-center">
        <LogoMark size={56} />
        <h1 className="mt-4 font-display text-4xl font-semibold">{title}</h1>
        {subtitle && <p className="mt-1 text-night-600">{subtitle}</p>}
      </div>
      <div className="card-surface space-y-5 p-6">{children}</div>
    </div>
  )
}
