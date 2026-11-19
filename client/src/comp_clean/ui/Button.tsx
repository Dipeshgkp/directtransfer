import React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'cyan';
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
  isLoading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  icon,
  isLoading,
  children,
  className = '',
  disabled,
  ...props
}) => {
  const sizeClasses = {
    sm: 'px-3 py-1.5 text-xs rounded-sm gap-1.5 min-h-[36px]',
    md: 'px-4 py-2.5 text-xs font-semibold rounded-md gap-2 min-h-[44px]',
    lg: 'px-6 py-3 text-sm font-bold rounded-lg gap-2.5 min-h-[48px]',
  }[size];

  const variantClasses = {
    primary:
      'bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-slate-950 shadow-elevation-sm hover:shadow-[0_0_20px_rgba(16,185,129,0.35)] border border-emerald-400/30',
    cyan:
      'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 shadow-elevation-sm hover:shadow-[0_0_20px_rgba(6,182,212,0.35)] border border-cyan-400/30',
    secondary:
      'bg-surface-raised hover:bg-emerald-50 hover:border-emerald-400 hover:text-emerald-800 dark:hover:bg-slate-800 dark:hover:border-border-strong dark:hover:text-white text-text-1 border border-border-subtle shadow-elevation-sm',
    ghost:
      'bg-transparent hover:bg-emerald-50/60 hover:text-emerald-800 dark:hover:bg-surface-raised dark:hover:text-text-1 text-text-2 border border-transparent hover:border-border-subtle',
    danger:
      'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 hover:border-rose-500/50',
  }[variant];

  return (
    <button
      className={`relative inline-flex items-center justify-center select-none font-medium transition-all duration-hover ease-out-custom active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none cursor-pointer ${sizeClasses} ${variantClasses} ${className}`}
      disabled={disabled || isLoading}
      {...props}
    >
      {/* 1px inset top highlight */}
      <span className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-white/10 rounded-t-[inherit]" />
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </button>
  );
};
