import React from 'react';

export interface StatItem {
  label: string;
  value: string;
  subvalue?: string;
  color?: 'emerald' | 'cyan' | 'amber';
}

export interface StatStripProps {
  stats: StatItem[];
  className?: string;
}

export const StatStrip: React.FC<StatStripProps> = ({ stats, className = '' }) => {
  return (
    <div
      className={`grid grid-cols-3 divide-x divide-border-subtle bg-surface-raised rounded-md border border-border-subtle overflow-hidden shadow-elevation-sm ${className}`}
    >
      {stats.map((stat, idx) => (
        <div key={idx} className="px-4 py-3 text-center">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-text-3 mb-1">
            {stat.label}
          </div>
          <div className="font-mono text-sm sm:text-base font-bold text-text-1 tabular-nums truncate">
            {stat.value}
          </div>
          {stat.subvalue && (
            <div className="text-[10px] text-text-3 font-mono mt-0.5 truncate">
              {stat.subvalue}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
