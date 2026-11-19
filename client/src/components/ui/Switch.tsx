import React from 'react';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  color?: 'emerald' | 'amber' | 'rose' | 'cyan';
}

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  label,
  description,
  icon,
  disabled,
  color = 'emerald',
}) => {
  const activeColor = {
    emerald: 'bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.4)]',
    amber: 'bg-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.4)]',
    rose: 'bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.4)]',
    cyan: 'bg-cyan-500 shadow-[0_0_12px_rgba(6,182,212,0.4)]',
  }[color];

  return (
    <label className="flex items-center justify-between gap-3 cursor-pointer select-none group">
      {(label || icon) && (
        <div className="flex items-center gap-2">
          {icon && <span className="text-text-2 group-hover:text-text-1 transition-colors">{icon}</span>}
          <div>
            {label && <span className="text-xs font-medium text-text-1 block">{label}</span>}
            {description && <span className="text-[11px] text-text-3 block">{description}</span>}
          </div>
        </div>
      )}

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border border-border-strong transition-colors duration-state ease-out-custom focus-visible:outline-2 focus-visible:outline-emerald-500 disabled:opacity-40 cursor-pointer ${
          checked ? activeColor : 'bg-surface-raised'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-elevation-sm transition-transform duration-state ease-out-custom ${
            checked ? 'translate-x-5' : 'translate-x-0.5'
          } mt-0.5`}
        />
      </button>
    </label>
  );
};
