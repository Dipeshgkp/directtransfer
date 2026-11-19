import React, { useEffect, useRef } from 'react';
import { ShieldCheck, ChevronRight, HelpCircle, CheckCircle, ArrowRight } from 'lucide-react';
import { ToolDefinition, getLiveTools } from '../registry.js';
import { ToolSwitcher } from './ToolSwitcher.js';

export interface ToolLayoutProps {
  tool: ToolDefinition;
  children: React.ReactNode;
  onNavigate?: (slug: string) => void;
}

export const ToolLayout: React.FC<ToolLayoutProps> = ({ tool, children, onNavigate }) => {
  const h1Ref = useRef<HTMLHeadingElement>(null);
  const otherTools = getLiveTools().filter((t) => t.id !== tool.id);

  // Update Document Head, Canonical, OpenGraph, and JSON-LD schema
  useEffect(() => {
    // 1. Title & Meta description
    document.title = `${tool.title} | DirectTransfer`;

    let metaDesc = document.querySelector('meta[name="description"]');
    if (!metaDesc) {
      metaDesc = document.createElement('meta');
      metaDesc.setAttribute('name', 'description');
      document.head.appendChild(metaDesc);
    }
    metaDesc.setAttribute('content', tool.description);

    // 2. Canonical URL
    let linkCanonical = document.querySelector('link[rel="canonical"]');
    if (!linkCanonical) {
      linkCanonical = document.createElement('link');
      linkCanonical.setAttribute('rel', 'canonical');
      document.head.appendChild(linkCanonical);
    }
    const currentOrigin = window.location.origin;
    linkCanonical.setAttribute('href', `${currentOrigin}${tool.slug}`);

    // 3. OpenGraph Tags
    const setOgTag = (property: string, content: string) => {
      let tag = document.querySelector(`meta[property="${property}"]`);
      if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute('property', property);
        document.head.appendChild(tag);
      }
      tag.setAttribute('content', content);
    };
    setOgTag('og:title', tool.title);
    setOgTag('og:description', tool.description);
    setOgTag('og:url', `${currentOrigin}${tool.slug}`);
    setOgTag('og:type', 'website');

    // 4. Structured Data (JSON-LD): HowTo + FAQPage
    const jsonLdId = `tool-jsonld-${tool.id}`;
    let scriptTag = document.getElementById(jsonLdId) as HTMLScriptElement | null;
    if (!scriptTag) {
      scriptTag = document.createElement('script');
      scriptTag.id = jsonLdId;
      scriptTag.type = 'application/ld+json';
      document.head.appendChild(scriptTag);
    }

    const structuredData = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'SoftwareApplication',
          'name': tool.shortTitle,
          'headline': tool.title,
          'description': tool.description,
          'applicationCategory': 'UtilitiesApplication',
          'operatingSystem': 'Any',
          'offers': {
            '@type': 'Offer',
            'price': '0',
            'priceCurrency': 'USD',
          },
        },
        {
          '@type': 'HowTo',
          'name': `How to use ${tool.shortTitle}`,
          'step': tool.howTo.map((stepText, index) => ({
            '@type': 'HowToStep',
            'position': index + 1,
            'text': stepText,
          })),
        },
        {
          '@type': 'FAQPage',
          'mainEntity': tool.faq.map((item) => ({
            '@type': 'Question',
            'name': item.q,
            'acceptedAnswer': {
              '@type': 'Answer',
              'text': item.a,
            },
          })),
        },
      ],
    };

    scriptTag.textContent = JSON.stringify(structuredData);

    // 5. Scroll to top and move focus to H1
    window.scrollTo({ top: 0, behavior: 'smooth' });
    h1Ref.current?.focus();

    return () => {
      scriptTag?.remove();
    };
  }, [tool]);

  const handleToolClick = (e: React.MouseEvent<HTMLAnchorElement>, slug: string) => {
    if (onNavigate) {
      e.preventDefault();
      onNavigate(slug);
    }
  };

  const ToolIcon = tool.icon;

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12">
      {/* Breadcrumb / Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-text-3">
          <a
            href="/"
            onClick={(e) => handleToolClick(e, '/')}
            className="hover:text-emerald-400 transition-colors"
          >
            DirectTransfer
          </a>
          <ChevronRight className="w-3 h-3" />
          <a
            href="/tools"
            onClick={(e) => handleToolClick(e, '/tools')}
            className="hover:text-emerald-400 transition-colors"
          >
            PDF Tools
          </a>
          <ChevronRight className="w-3 h-3" />
          <span className="text-text-1 font-medium">{tool.shortTitle}</span>
        </nav>

        {/* Compact Switcher */}
        <ToolSwitcher currentSlug={tool.slug} onNavigate={onNavigate} />
      </div>

      {/* Main Tool Hero */}
      <header className="text-center mb-8 md:mb-10">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 mb-4 shadow-glow-emerald/30">
          <ToolIcon className="w-7 h-7" aria-hidden="true" />
        </div>
        <h1
          ref={h1Ref}
          tabIndex={-1}
          className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-text-1 tracking-tight mb-2.5 outline-none focus:ring-0"
        >
          {tool.title}
        </h1>
        <p className="text-sm md:text-base text-text-2 max-w-2xl mx-auto leading-relaxed">
          {tool.description}
        </p>

        {/* Client Privacy Guarantee Tag */}
        <div className="inline-flex items-center gap-1.5 mt-4 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium">
          <ShieldCheck className="w-4 h-4" />
          <span>Processed on your device. Files are never uploaded.</span>
        </div>
      </header>

      {/* Tool Workspace Container */}
      <main className="mb-14">
        {children}
      </main>

      {/* How It Works & FAQ Section */}
      <section className="mb-14 border-t border-border-subtle pt-12">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-12">
          {/* How To */}
          <div>
            <h2 className="text-lg md:text-xl font-bold text-text-1 mb-4 flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-emerald-400" />
              How to {tool.shortTitle}
            </h2>
            <ol className="space-y-3">
              {tool.howTo.map((step, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-3 p-3 rounded-xl bg-surface/50 border border-border-subtle"
                >
                  <span className="flex items-center justify-center w-6 h-6 rounded-lg bg-emerald-500/15 text-emerald-400 text-xs font-bold font-mono shrink-0">
                    {idx + 1}
                  </span>
                  <p className="text-xs md:text-sm text-text-2 leading-relaxed pt-0.5">{step}</p>
                </li>
              ))}
            </ol>
          </div>

          {/* FAQ */}
          <div>
            <h2 className="text-lg md:text-xl font-bold text-text-1 mb-4 flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-cyan-400" />
              Frequently Asked Questions
            </h2>
            <div className="space-y-3">
              {tool.faq.map((item, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-surface/50 border border-border-subtle"
                >
                  <h3 className="text-xs md:text-sm font-semibold text-text-1 mb-1.5">
                    {item.q}
                  </h3>
                  <p className="text-xs text-text-3 leading-relaxed">
                    {item.a}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Other Tools Section */}
      {otherTools.length > 0 && (
        <section className="border-t border-border-subtle pt-12">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg md:text-xl font-bold text-text-1">
              Explore More Privacy-First PDF Tools
            </h2>
            <a
              href="/tools"
              onClick={(e) => handleToolClick(e, '/tools')}
              className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1.5 transition-colors"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5 items-stretch">
            {otherTools.map((other) => {
              const OtherIcon = other.icon;
              return (
                <a
                  key={other.id}
                  href={other.slug}
                  onClick={(e) => handleToolClick(e, other.slug)}
                  className="tool-card p-5 rounded-2xl bg-surface hover:bg-surface-raised transition-all duration-200 group flex flex-col justify-between h-full cursor-pointer hover:-translate-y-0.5"
                >
                  <div className="flex-1 flex flex-col">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform shrink-0">
                      <OtherIcon className="w-5 h-5 shrink-0" />
                    </div>
                    <h3 className="text-sm font-bold text-text-1 mb-1.5 group-hover:text-emerald-300 transition-colors">
                      {other.shortTitle}
                    </h3>
                    <p className="text-xs text-text-3 line-clamp-2 leading-relaxed mb-4 flex-1">
                      {other.description}
                    </p>
                  </div>
                  <span className="mt-auto inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 group-hover:translate-x-1 transition-transform">
                    <span>Open tool</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </span>
                </a>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
