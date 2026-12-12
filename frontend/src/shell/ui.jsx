import { useEffect, useState } from 'react';

export const BTN =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/85 px-3 py-1.5 text-xs font-medium text-slate-200 backdrop-blur-sm transition-all duration-150 hover:border-emerald-500/50 hover:bg-slate-800/90 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 disabled:cursor-not-allowed disabled:opacity-50';

export const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 ring-1 ring-inset ring-white/20 transition-all duration-150 hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/70 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:brightness-100';

export const BTN_DANGER =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/85 px-3 py-1.5 text-xs font-medium text-rose-200 backdrop-blur-sm transition-all duration-150 hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 disabled:cursor-not-allowed disabled:opacity-50';

export const BTN_DANGER_ARMED =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-rose-500/60 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50';

export const INPUT =
  'w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 transition focus:border-emerald-500/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/20';

export const CARD = 'rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-sm';

const TONES = {
  slate: 'border-slate-700/80 bg-slate-800/60 text-slate-300',
  emerald: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  amber: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  rose: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  cyan: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300',
};

export function Badge({ tone = 'slate', children, className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] ${
        TONES[tone] ?? TONES.slate
      } ${className}`}
    >
      {children}
    </span>
  );
}

export function PageHeader({ icon: Icon, title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-start gap-4">
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-300">
            <Icon className="h-5 w-5" />
          </div>
        )}
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-400">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ icon: Icon, label, value, hint }) {
  return (
    <div className={CARD}>
      <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
        {Icon && <Icon className="h-4 w-4 text-emerald-400" />}
        {label}
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight text-white">{value}</div>
      {hint && <div className="mt-1 font-mono text-[11px] text-slate-500">{hint}</div>}
    </div>
  );
}

export function EmptyPanel({ icon: Icon, title, children, action }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40 px-6 py-12 text-center">
      {Icon && (
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-slate-700/80 bg-slate-900/80">
          <Icon className="h-5 w-5 text-slate-500" />
        </div>
      )}
      <div className="mt-4 text-sm font-medium text-slate-200">{title}</div>
      {children && <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{children}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function SectionTitle({ children, aside }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">{children}</h2>
      {aside && <div className="ml-auto">{aside}</div>}
    </div>
  );
}

/** Two-step destructive button: first click arms it, second click within 3.5 s confirms. */
export function ConfirmButton({ onConfirm, icon: Icon, children, disabled = false }) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return undefined;
    const id = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(id);
  }, [armed]);

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
        }
      }}
      className={armed ? BTN_DANGER_ARMED : BTN_DANGER}
    >
      {Icon && <Icon className="h-3.5 w-3.5" />}
      {armed ? 'Click again to confirm' : children}
    </button>
  );
}

export function Toggle({ checked, onChange, label, description }) {
  return (
    <div className="flex items-center gap-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-slate-200">{label}</div>
        {description && <div className="mt-0.5 text-xs text-slate-500">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
          checked ? 'border-emerald-500/50 bg-emerald-500/30' : 'border-slate-700 bg-slate-800'
        }`}
      >
        <span
          className={`absolute top-0.5 h-4.5 w-4.5 rounded-full transition-all duration-150 ${
            checked ? 'left-[22px] bg-emerald-300' : 'left-0.5 bg-slate-400'
          }`}
          style={{ height: 18, width: 18 }}
        />
      </button>
    </div>
  );
}

/** Pill-group segmented control (same look as the chart type switcher). */
export function Segmented({ value, options, onChange, ariaLabel }) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-slate-950/80 p-1"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            aria-pressed={active}
            className={`rounded-lg border px-3 py-1 text-xs font-medium transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
              active
                ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300 shadow-sm'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
