import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import { getLiveTools, ToolCategory } from './registry.js';

const CATEGORIES: Array<{ id: ToolCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All Tools' },
  { id: 'optimize', label: 'Optimize' },
  { id: 'convert', label: 'Convert' },
];

export interface ToolsHubProps {
  onNavigate?: (slug: string) => void;
}

export const ToolsHub: React.FC<ToolsHubProps> = ({ onNavigate }) => {
  const [selectedCategory, setSelectedCategory] = useState<ToolCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const liveTools = getLiveTools();

  useEffect(() => {
    document.title = 'Free Online PDF Tools (100% In-Browser & Private) | DirectTransfer';
    let metaDesc = document.querySelector('meta[name="description"]');
    if (!metaDesc) {
      metaDesc = document.createElement('meta');
      metaDesc.setAttribute('name', 'description');
      document.head.appendChild(metaDesc);
    }
    metaDesc.setAttribute(
      'content',
      'Free, privacy-first PDF tools that run entirely in your browser. Compress PDF, Convert Images to PDF, PDF to JPG. No file uploads, no size tracking, 100% client-side.'
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const filteredTools = useMemo(() => {
    return liveTools.filter((tool) => {
      const matchesCat =
        selectedCategory === 'all' || tool.category === selectedCategory;

      const query = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !query ||
        tool.title.toLowerCase().includes(query) ||
        tool.shortTitle.toLowerCase().includes(query) ||
        tool.description.toLowerCase().includes(query) ||
        tool.keywords.some((k) => k.toLowerCase().includes(query));

      return matchesCat && matchesQuery;
    });
  }, [liveTools, selectedCategory, searchQuery]);

  const handleToolClick = (e: React.MouseEvent<HTMLAnchorElement>, slug: string) => {
    if (onNavigate) {
      e.preventDefault();
      onNavigate(slug);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-16">
      {/* Hero Header */}
      <div className="text-center max-w-3xl mx-auto mb-12">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold mb-4 shadow-glow-emerald/20">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>Zero Server Uploads • 100% Client-Side Privacy</span>
        </div>

        <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-text-1 tracking-tight mb-4">
          Privacy-First <span className="text-emerald-400">PDF Tools</span>
        </h1>

        <p className="text-sm sm:text-base text-text-2 leading-relaxed">
          High-performance PDF utilities that run completely inside your web browser.
          Your sensitive documents and photos are never sent to a server.
        </p>

        {/* Search Bar */}
        <div className="mt-8 flex flex-col sm:flex-row items-center gap-3 max-w-2xl mx-auto">
          <div className="relative w-full flex items-center">
            <Search className="w-4 h-4 text-text-3 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search PDF tools (e.g., compress, jpg, images)..."
              className="w-full pl-11 pr-4 py-3 text-sm bg-surface-raised border border-border-strong focus:border-emerald-500/60 rounded-xl text-text-1 placeholder:text-text-3 outline-none transition-all shadow-elevation-1 focus:ring-1 focus:ring-emerald-500/30"
            />
          </div>
        </div>

        {/* Category Filter Chips */}
        <div className="flex items-center justify-center gap-2 mt-5 flex-wrap">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`inline-flex items-center px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                selectedCategory === cat.id
                  ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                  : 'bg-surface hover:bg-surface-raised text-text-3 hover:text-text-1 border border-border-strong'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tools Grid - Responsive 3-col on desktop, 2-col on tablet, 1-col on mobile */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
        {filteredTools.map((tool) => {
          const Icon = tool.icon;

          return (
            <div
              key={tool.id}
              className="tool-card group relative p-6 rounded-2xl flex flex-col justify-between h-full transition-all duration-200 bg-surface hover:bg-surface-raised hover:-translate-y-0.5"
            >
              <div className="flex-1 flex flex-col">
                <div className="flex items-center justify-between mb-4">
                  <div className="w-12 h-12 rounded-xl border flex items-center justify-center bg-emerald-500/10 border-emerald-500/20 text-emerald-400 group-hover:scale-105 transition-transform shrink-0">
                    <Icon className="w-6 h-6 shrink-0" />
                  </div>
                  {tool.status === 'coming-soon' && (
                    <span className="inline-flex items-center gap-1 text-[10px] uppercase font-bold text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-full border border-amber-500/20 shrink-0">
                      Coming Soon
                    </span>
                  )}
                </div>

                <h2 className="text-base font-bold text-text-1 mb-2 group-hover:text-emerald-300 transition-colors">
                  {tool.shortTitle}
                </h2>

                <p className="text-xs text-text-3 leading-relaxed mb-6 flex-1">
                  {tool.description}
                </p>
              </div>

              <a
                href={tool.slug}
                onClick={(e) => handleToolClick(e, tool.slug)}
                className="mt-auto inline-flex items-center justify-between w-full px-4 py-2.5 rounded-xl bg-surface-raised hover:bg-emerald-500/15 border border-border-strong group-hover:border-emerald-500/40 text-xs font-semibold text-text-2 group-hover:text-emerald-400 transition-all cursor-pointer"
              >
                <span>Open Tool</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform" />
              </a>
            </div>
          );
        })}
      </div>

      {filteredTools.length === 0 && (
        <div className="text-center py-16">
          <p className="text-base text-text-2 mb-2">No PDF tools found matching &ldquo;{searchQuery}&rdquo;</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedCategory('all');
            }}
            className="text-xs text-emerald-400 hover:text-emerald-300 font-semibold underline"
          >
            Clear search filters
          </button>
        </div>
      )}
    </div>
  );
};

export default ToolsHub;
