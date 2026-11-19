import React, { useEffect } from 'react';
import { HelpCircle, Home } from 'lucide-react';
import { getLiveTools } from './registry.js';

export interface NotFoundToolProps {
  onNavigate?: (slug: string) => void;
}

export const NotFoundTool: React.FC<NotFoundToolProps> = ({ onNavigate }) => {
  const liveTools = getLiveTools();

  useEffect(() => {
    document.title = 'Tool Not Found (404) | DirectTransfer';
  }, []);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, slug: string) => {
    if (onNavigate) {
      e.preventDefault();
      onNavigate(slug);
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-4 py-16 text-center">
      <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto mb-6">
        <HelpCircle className="w-8 h-8" />
      </div>

      <h1 className="text-3xl font-extrabold text-text-1 mb-3">Tool Not Found</h1>
      <p className="text-sm text-text-3 max-w-md mx-auto mb-8">
        The tool or page you requested does not exist or has been relocated.
        Discover our available privacy-first PDF utilities below:
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-left max-w-2xl mx-auto mb-10">
        {liveTools.map((tool) => {
          const Icon = tool.icon;
          return (
            <a
              key={tool.id}
              href={tool.slug}
              onClick={(e) => handleLink(e, tool.slug)}
              className="tool-card p-4 rounded-xl bg-surface hover:bg-surface-raised transition-all group flex flex-col justify-between"
            >
              <div>
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mb-2.5 shrink-0">
                  <Icon className="w-4 h-4 shrink-0" />
                </div>
                <h2 className="text-xs font-bold text-text-1 mb-1 group-hover:text-emerald-300 transition-colors">
                  {tool.shortTitle}
                </h2>
                <p className="text-[11px] text-text-3 line-clamp-2 leading-relaxed">
                  {tool.description}
                </p>
              </div>
            </a>
          );
        })}
      </div>

      <a
        href="/"
        onClick={(e) => handleLink(e, '/')}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-surface hover:bg-surface-raised border border-border-subtle text-xs font-semibold text-text-2 hover:text-text-1 transition-colors"
      >
        <Home className="w-4 h-4" />
        Return to DirectTransfer
      </a>
    </div>
  );
};

export default NotFoundTool;
