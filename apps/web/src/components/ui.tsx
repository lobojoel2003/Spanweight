import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Verdict } from '@spanweight/clearance';
import { VERDICT_LABEL } from '../lib/format';
import { Icon } from './Icons';

export function VerdictBadge({
  verdict,
  label,
  size = 'md',
}: {
  verdict: Verdict;
  label?: string;
  size?: 'sm' | 'md';
}) {
  const icon = verdict === 'pass' ? 'check' : verdict === 'caution' ? 'alert' : 'block';
  return (
    <span class={`badge badge--${verdict} badge--${size}`} data-verdict={verdict}>
      <Icon name={icon} size={size === 'sm' ? 12 : 14} />
      {label ?? VERDICT_LABEL[verdict]}
    </span>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  testId,
}: {
  value: T;
  options: { value: T; label: string; disabled?: boolean }[];
  onChange(value: T): void;
  label: string;
  testId?: string;
}) {
  return (
    <div class="seg" role="radiogroup" aria-label={label} data-testid={testId}>
      {options.map((o) => (
        <button
          type="button"
          role="radio"
          aria-checked={o.value === value}
          class={o.value === value ? 'seg__item is-active' : 'seg__item'}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Dialog({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose(): void;
  children: ComponentChildren;
  footer?: ComponentChildren;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('input, select, button:not(.dialog__close)')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div class="backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        class={wide ? 'dialog dialog--wide' : 'dialog'}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header class="dialog__head">
          <h2>{title}</h2>
          <button type="button" class="icon-btn dialog__close" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <div class="dialog__body">{children}</div>
        {footer && <footer class="dialog__foot">{footer}</footer>}
      </div>
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ComponentChildren;
}) {
  return (
    <label class="field">
      <span class="field__label">{label}</span>
      {children}
      {hint && <span class="field__hint">{hint}</span>}
    </label>
  );
}

export function NumberInput({
  value,
  onInput,
  step = 'any',
  min,
  max,
  suffix,
  disabled,
  ...rest
}: {
  value: number | undefined;
  onInput(value: number | undefined): void;
  step?: string | number;
  min?: number;
  max?: number;
  suffix?: string;
  disabled?: boolean;
} & Omit<JSX.HTMLAttributes<HTMLInputElement>, 'value' | 'onInput' | 'min' | 'max' | 'step'>) {
  return (
    <span class="num">
      <input
        {...rest}
        type="number"
        disabled={disabled}
        inputMode="decimal"
        step={step}
        min={min}
        max={max}
        value={value === undefined || Number.isNaN(value) ? '' : value}
        onInput={(e) => {
          const raw = (e.currentTarget as HTMLInputElement).value;
          onInput(raw === '' ? undefined : Number(raw));
        }}
      />
      {suffix && <span class="num__suffix">{suffix}</span>}
    </span>
  );
}

export function Card({
  title,
  children,
  actions,
  class: cls,
}: {
  title?: ComponentChildren;
  children: ComponentChildren;
  actions?: ComponentChildren;
  class?: string;
}) {
  return (
    <section class={`card ${cls ?? ''}`}>
      {(title || actions) && (
        <header class="card__head">
          {title && <h3>{title}</h3>}
          {actions && <div class="card__actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

/** Capacity bar: how much of a limit a machine uses. */
export function UsageBar({ ratio, verdict }: { ratio: number; verdict: Verdict }) {
  const used = ratio > 0 ? Math.min(1.25, 1 / ratio) : 1.25;
  return (
    <div class="usage" aria-hidden="true">
      <div
        class={`usage__fill usage__fill--${verdict}`}
        style={{ width: `${(used / 1.25) * 100}%` }}
      />
      <div class="usage__limit" />
    </div>
  );
}

export function download(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readJsonFile(file: File): Promise<unknown> {
  return file.text().then((t) => JSON.parse(t) as unknown);
}
