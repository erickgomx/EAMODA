import React from 'react';
import Link, { type LinkProps } from 'next/link';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'accent';
export type ButtonSize = 'md' | 'lg';

const BUTTON_BASE =
  'inline-flex items-center justify-center gap-2 font-medium tracking-wide transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-ivory text-ink hover:bg-white',
  secondary: 'border border-line text-ivory hover:border-ivory/60 bg-transparent',
  ghost: 'text-muted hover:text-ivory bg-transparent',
  accent: 'bg-accent text-white hover:bg-[#c51f1f]',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  md: 'min-h-11 px-5 text-[13px]',
  lg: 'min-h-12 px-6 text-sm',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
      {...props}
    />
  );
}

export interface ButtonLinkProps extends LinkProps {
  children: React.ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}

export function ButtonLink({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonLinkProps) {
  return (
    <Link
      className={`${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
      {...props}
    >
      {children}
    </Link>
  );
}

export function Label({
  children,
  className = '',
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label className={`block mb-1.5 text-[12px] text-muted ${className}`} {...props}>
      {children}
    </label>
  );
}

const FIELD_CLASS =
  'w-full min-h-11 bg-transparent border border-line px-3 text-sm text-ivory placeholder:text-muted/70 focus:border-ivory/70 focus:outline-none';

export function Input({
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${FIELD_CLASS} ${className}`} {...props} />;
}

export function Select({
  className = '',
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`${FIELD_CLASS} bg-ink ${className}`} {...props}>
      {children}
    </select>
  );
}

export function Textarea({
  className = '',
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={`w-full bg-transparent border border-line p-3 text-sm text-ivory placeholder:text-muted/70 focus:border-ivory/70 focus:outline-none ${className}`}
      {...props}
    />
  );
}

export function Kicker({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p className={`text-[11px] uppercase tracking-[0.16em] text-muted ${className}`}>
      {children}
    </p>
  );
}

export function SectionTitle({
  title,
  meta,
  className = '',
}: {
  title: string;
  meta?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-4 border-b border-line pb-3 ${className}`}
    >
      <h2 className="font-serif text-2xl font-normal tracking-tight text-ivory">
        {title}
      </h2>
      {meta !== undefined && (
        <span className="text-[12px] text-muted tabular-nums">{meta}</span>
      )}
    </div>
  );
}

export type StatusTone = 'neutral' | 'red' | 'champagne' | 'emerald' | 'amber';

const STATUS_TEXT_TONES: Record<StatusTone, { text: string; dot: string }> = {
  neutral: { text: 'text-[#8C8A85]', dot: 'bg-[#8C8A85]' },
  red: { text: 'text-[#DC2626]', dot: 'bg-[#DC2626]' },
  champagne: { text: 'text-[#C9B48F]', dot: 'bg-[#C9B48F]' },
  emerald: { text: 'text-[#6FA67F]', dot: 'bg-[#6FA67F]' },
  amber: { text: 'text-[#C9A15A]', dot: 'bg-[#C9A15A]' },
};

export function StatusText({
  tone = 'neutral',
  children,
  className = '',
}: {
  tone?: StatusTone;
  children: React.ReactNode;
  className?: string;
}) {
  const styles = STATUS_TEXT_TONES[tone];
  return (
    <span
      className={`inline-flex items-center gap-2 text-[12px] font-medium ${styles.text} ${className}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${styles.dot}`} />
      <span>{children}</span>
    </span>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className = '',
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      className={`no-scrollbar flex items-center gap-6 overflow-x-auto border-b border-line ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`min-h-11 shrink-0 border-b pb-2.5 pt-2 text-[13px] font-medium transition-colors ${
              active
                ? 'border-ivory text-ivory'
                : 'border-transparent text-muted hover:text-ivory'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
