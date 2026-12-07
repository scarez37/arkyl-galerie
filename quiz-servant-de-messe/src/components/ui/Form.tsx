import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

const control =
  'w-full min-h-12 rounded-xl border-2 border-night-200 bg-white px-4 text-[0.95rem] text-night-900 placeholder:text-night-400 ' +
  'transition focus:border-gold-500 focus:outline-none focus:ring-4 focus:ring-gold-200/60 disabled:bg-night-50 disabled:text-night-500'

interface FieldProps {
  label: string
  hint?: ReactNode
  error?: string | null
  required?: boolean
}

function FieldShell({ id, label, hint, error, required, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-night-800">
        {label}
        {required && <span className="ml-0.5 text-wine-600" aria-hidden> *</span>}
      </label>
      {children}
      {hint && !error && <p id={`${id}-hint`} className="text-xs text-night-500">{hint}</p>}
      {error && (
        <p id={`${id}-err`} role="alert" className="text-sm font-medium text-wine-700">
          {error}
        </p>
      )}
    </div>
  )
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & FieldProps

export const TextField = forwardRef<HTMLInputElement, InputProps>(function TextField({ label, hint, error, required, className = '', ...rest }, ref) {
  const id = useId()
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} required={required}>
      <input
        ref={ref}
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
        className={`${control} ${error ? 'border-wine-400' : ''} ${className}`}
        {...rest}
      />
    </FieldShell>
  )
})

type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & FieldProps

export function TextArea({ label, hint, error, required, className = '', ...rest }: TextAreaProps) {
  const id = useId()
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} required={required}>
      <textarea
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        className={`${control} min-h-28 py-3 ${error ? 'border-wine-400' : ''} ${className}`}
        {...rest}
      />
    </FieldShell>
  )
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & FieldProps

export function SelectField({ label, hint, error, required, className = '', children, ...rest }: SelectProps) {
  const id = useId()
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} required={required}>
      <select id={id} required={required} className={`${control} ${className}`} {...rest}>
        {children}
      </select>
    </FieldShell>
  )
}

export function Checkbox({
  label,
  hint,
  className = '',
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: ReactNode; hint?: ReactNode }) {
  const id = useId()
  return (
    <div className={`flex items-start gap-3 ${className}`}>
      <input id={id} type="checkbox" className="mt-1 h-5 w-5 shrink-0 rounded border-2 border-night-300 accent-gold-600" {...rest} />
      <label htmlFor={id} className="text-sm text-night-800">
        <span className="font-medium">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-night-500">{hint}</span>}
      </label>
    </div>
  )
}
