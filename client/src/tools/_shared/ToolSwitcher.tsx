import React from 'react';
import { getLiveTools } from '../registry.js';
import { LayoutGrid } from 'lucide-react';

export interface ToolSwitcherProps {
  currentSlug: string;
  onNavigate?: (slug: string) => void;
}

export const ToolSwitcher: React.FC<ToolSwitcherProps> = ({ currentSlug, onNavigate }) => {
  const liveTools = getLiveTools();

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>, slug: string) => {
    if (onNavigate) {
      e.preventDefault();
      onNavigate(slug);
    }
  };

  return (
    <nav
      aria-label="PDF Tools Navigation"
      className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full scrollbar-none"
    >
      <a
        href="/tools"
        onClick={(e) => handleClick(e, '/tools')}
        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium shrink-0 border transition-all ${
          currentSlug === '/tools'
            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
            : 'bg-surface/70 hover:bg-surface-raised text-text-3 hover:text-text-1 border-border-strong'
        }`}
      >
        <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
        <span>All Tools</span>
      </a>

      {liveTools.map((tool) => {
        const Icon = tool.icon;
        const isActive = tool.slug === currentSlug;
        return (
          <a
            key={tool.id}
            href={tool.slug}
            onClick={(e) => handleClick(e, tool.slug)}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium shrink-0 border transition-all ${
              isActive
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30 shadow-sm'
                : 'bg-surface/70 hover:bg-surface-raised text-text-3 hover:text-text-1 border-border-strong'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{tool.shortTitle}</span>
          </a>
        );
      })}
    </nav>
  );
};
