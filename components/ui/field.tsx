import { useId, type ComponentProps, type ReactNode } from 'react'

export const inputClass =
  'w-full border border-senses-gray-100 bg-white px-3 py-2 text-sm text-senses-black placeholder:text-senses-gray-400 focus:border-senses-black focus:outline-none disabled:bg-senses-gray-50 disabled:text-senses-gray-500'

export const labelClass = 'mb-1.5 block text-xs font-bold tracking-widest text-senses-gray-500 uppercase'

/** A labelled control. The child gets the id through the render function, so label and input stay linked. */
export function Field({
  label,
  hint,
  className = '',
  children,
}: {
  label: string
  hint?: ReactNode
  className?: string
  children: (id: string, describedBy: string | undefined) => ReactNode
}) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  return (
    <div className={className}>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      {children(id, hintId)}
      {hint && (
        <p id={hintId} className="mt-1 text-xs text-senses-gray-500">
          {hint}
        </p>
      )}
    </div>
  )
}

export function TextInput({ className = '', ...props }: ComponentProps<'input'>) {
  return <input className={`${inputClass} ${className}`} {...props} />
}

export function Select({ className = '', children, ...props }: ComponentProps<'select'>) {
  return (
    <select className={`${inputClass} pr-8 ${className}`} {...props}>
      {children}
    </select>
  )
}

/** Two or three choices shown side by side, as radio buttons. */
export function Segmented<T extends string>({
  legend,
  value,
  options,
  onChange,
  disabled,
  name,
}: {
  legend: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
  disabled?: boolean
  name: string
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className={labelClass}>{legend}</legend>
      <div className="flex border border-senses-gray-100 bg-white">
        {options.map((o) => (
          <label
            key={o.value}
            className={`flex-1 cursor-pointer px-2 py-2 text-center text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-senses-black ${
              value === o.value ? 'bg-senses-black text-white' : 'text-senses-gray-700 hover:bg-senses-gray-50'
            } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
