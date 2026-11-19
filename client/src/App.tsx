import React, { useState, useEffect, useRef, Suspense } from 'react';
import {
  Smartphone,
  Monitor,
  ShieldCheck,
  Zap,
  HardDriveDownload,
  ChevronDown,
  Lock,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { DirectTransferLogo } from './comp_clean/ui/DirectTransferLogo.js';
import { SenderView } from './comp_clean/SenderView.js';
import { ReceiverView } from './comp_clean/ReceiverView.js';
import { BenefitsSection } from './comp_clean/BenefitsSection.js';
import { PricingModal } from './comp_clean/PricingModal.js';
import { LegalModal, LegalModalTab } from './comp_clean/LegalModal.js';
import { ImageToPdfModal } from './comp_clean/ImageToPdfModal.js';
import { ToastProvider } from './comp_clean/ui/Toast.js';
import { ThemeToggle } from './comp_clean/ui/ThemeToggle.js';
import { CookieBanner } from './comp_clean/ui/CookieBanner.js';
import {
  SHOW_TOOLS_IN_HEADER,
  getHeaderTools,
  getFooterTools,
} from './tools/registry.js';

// Lazy-load all client-side tools and hub pages to ensure main bundle does not grow
const CompressPdfTool = React.lazy(() => import('./tools/compress-pdf/index.js'));
const ImageToPdfTool = React.lazy(() => import('./tools/image-to-pdf/index.js'));
const PdfToJpgTool = React.lazy(() => import('./tools/pdf-to-jpg/index.js'));
const ToolsHub = React.lazy(() => import('./tools/ToolsHub.js'));
const NotFoundTool = React.lazy(() => import('./tools/NotFoundTool.js'));

const ToolLoadingFallback = () => (
  <div className="min-h-[50vh] flex flex-col items-center justify-center gap-3 text-text-3">
    <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
    <span className="text-xs font-mono">Loading privacy tool in sandbox...</span>
  </div>
);

export const AppContent: React.FC = () => {
  const [currentPath, setCurrentPath] = useState<string>(window.location.pathname);
  const [mode, setMode] = useState<'send' | 'receive'>('send');
  const [initialCode, setInitialCode] = useState<string>('');
  const [initialKey, setInitialKey] = useState<string>('');
  const [isPricingOpen, setIsPricingOpen] = useState<boolean>(false);
  const [legalModalTab, setLegalModalTab] = useState<LegalModalTab | null>(null);
  const [openPdfStudio, setOpenPdfStudio] = useState<boolean>(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState<boolean>(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  // Router navigation helper for client SPA
  const navigate = (slug: string) => {
    if (slug === window.location.pathname && slug === currentPath) return;
    window.history.pushState(null, '', slug);
    setCurrentPath(slug);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setIsMoreMenuOpen(false);
  };

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    // 1. Check URL search parameters (?code=...)
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('code');

    // 2. Check URL hash fragment (#key=...)
    const hash = window.location.hash;
    let keyParam = '';
    if (hash && hash.includes('key=')) {
      const match = hash.match(/key=([^&]+)/);
      if (match && match[1]) {
        keyParam = match[1];
      }
    }

    if (codeParam) {
      setInitialCode(codeParam);
      setMode('receive');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (keyParam) {
      setInitialKey(keyParam);
      try {
        const cleanUrl = window.location.pathname + (codeParam ? `?code=${codeParam}` : '');
        window.history.replaceState(null, '', cleanUrl);
      } catch {
        // Ignored
      }
    }
  }, []);

  // Close dropdown menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const scrollToUseCases = () => {
    if (currentPath !== '/') {
      navigate('/');
      setTimeout(() => {
        document.getElementById('use-cases')?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    } else {
      document.getElementById('use-cases')?.scrollIntoView({ behavior: 'smooth' });
    }
    setIsMoreMenuOpen(false);
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const headerTools = getHeaderTools();
  const footerTools = getFooterTools();

  // Render appropriate view based on route
  const renderRouteContent = () => {
    if (currentPath === '/') {
      return (
        <>
          {/* Main Hero Container */}
          <div className="container-wide py-8 lg:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              {/* Desktop Left / Mobile Below: Hero Explainer */}
              <div className="order-2 lg:order-1 lg:col-span-5 space-y-6 lg:space-y-8">
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-raised border border-border-subtle text-xs text-text-3 font-mono">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    DirectTransfer Ephemeral Protocol
                  </div>
                  <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-text-1 leading-[1.1]">
                    Send files to anyone.{' '}
                    <span className="text-emerald-400 block sm:inline">No signup.</span>
                  </h1>
                  <p className="text-sm sm:text-base text-text-3 max-w-lg leading-relaxed">
                    Peer-to-peer live streaming directly between browsers. No cloud storage, no account registration, and zero footprint left behind.
                  </p>
                </div>

                {/* 3-Step "How It Works" */}
                <div className="p-5 sm:p-6 rounded-2xl glass-panel border border-border-subtle space-y-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-text-3">
                    How It Works — In 3 Simple Steps
                  </div>

                  <div className="space-y-3.5 text-xs sm:text-sm">
                    <div className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                        1
                      </div>
                      <div>
                        <strong className="text-text-1 block font-semibold">Drop your files (or folder)</strong>
                        <span className="text-text-3 text-xs leading-normal">
                          Raw photos, 4K videos, archives, or codebases up to 10 GB.
                        </span>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                        2
                      </div>
                      <div>
                        <strong className="text-text-1 block font-semibold">Share the 6-digit code or QR</strong>
                        <span className="text-text-3 text-xs leading-normal">
                          Recipient joins instantly on any phone, tablet, or PC without signing up.
                        </span>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-blue-500/15 border border-blue-500/40 text-blue-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                        3
                      </div>
                      <div>
                        <strong className="text-text-1 block font-semibold">Friend downloads directly – nothing is stored</strong>
                        <span className="text-text-3 text-xs leading-normal">
                          Bytes stream live straight to their disk. Leaves zero cloud footprint.
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Trust Chips */}
                <div className="flex flex-wrap items-center gap-2.5 text-xs text-text-3 font-mono">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-raised border border-border-subtle shadow-elevation-sm">
                    <Lock className="w-3.5 h-3.5 text-emerald-400" /> AES-256-GCM E2EE
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-raised border border-border-subtle shadow-elevation-sm">
                    <Zap className="w-3.5 h-3.5 text-cyan-400" /> Direct WebRTC / Relay
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-raised border border-border-subtle shadow-elevation-sm">
                    <HardDriveDownload className="w-3.5 h-3.5 text-amber-400" /> Direct-to-Disk Stream
                  </span>
                </div>
              </div>

              {/* Desktop Right / Mobile First: Card Column */}
              <div className="order-1 lg:order-2 lg:col-span-7 w-full space-y-4">
                {/* Segmented Switcher */}
                <div className="flex justify-center sm:justify-start">
                  <div className="relative inline-flex p-1 bg-surface-raised backdrop-blur-md rounded-xl border border-border-strong shadow-elevation-sm select-none">
                    <div
                      className={`absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-lg transition-all duration-state ease-out-custom pointer-events-none ${
                        mode === 'send'
                          ? 'left-1 bg-gradient-to-r from-emerald-500 to-green-600 shadow-[0_0_15px_rgba(16,185,129,0.35)]'
                          : 'left-[calc(50%+2px)] bg-gradient-to-r from-emerald-500 to-green-600 shadow-[0_0_15px_rgba(16,185,129,0.35)]'
                      }`}
                    />

                    <button
                      onClick={() => setMode('send')}
                      className={`relative z-10 flex items-center justify-center gap-2 px-6 sm:px-8 py-2.5 rounded-lg font-semibold text-xs sm:text-sm transition-colors duration-hover cursor-pointer ${
                        mode === 'send' ? 'text-slate-950 font-bold' : 'text-text-3 hover:text-text-1'
                      }`}
                    >
                      <Smartphone className="w-4 h-4" />
                      <span>Send files</span>
                    </button>

                    <button
                      onClick={() => setMode('receive')}
                      className={`relative z-10 flex items-center justify-center gap-2 px-6 sm:px-8 py-2.5 rounded-lg font-semibold text-xs sm:text-sm transition-colors duration-hover cursor-pointer ${
                        mode === 'receive' ? 'text-slate-950 font-bold' : 'text-text-3 hover:text-text-1'
                      }`}
                    >
                      <Monitor className="w-4 h-4" />
                      <span>Receive files</span>
                    </button>
                  </div>
                </div>

                {/* Active Transfer Card */}
                <div className="w-full">
                  {mode === 'send' ? (
                    <SenderView
                      openPdfStudio={openPdfStudio}
                      onPdfStudioHandled={() => setOpenPdfStudio(false)}
                    />
                  ) : (
                    <ReceiverView initialCode={initialCode} initialKey={initialKey} />
                  )}
                </div>

                <p className="text-center text-xs text-text-3 pt-1">
                  🔒 Files are sent directly between devices and are never stored on our servers.
                </p>
              </div>
            </div>
          </div>

          {/* Benefits Section */}
          <div className="w-full bg-bg-1/40 border-t border-border-subtle">
            <div className="container-wide">
              <BenefitsSection />
            </div>
          </div>
        </>
      );
    }

    if (currentPath === '/tools') {
      return (
        <Suspense fallback={<ToolLoadingFallback />}>
          <ToolsHub onNavigate={navigate} />
        </Suspense>
      );
    }

    if (currentPath === '/compress-pdf') {
      return (
        <Suspense fallback={<ToolLoadingFallback />}>
          <CompressPdfTool onNavigate={navigate} />
        </Suspense>
      );
    }

    if (currentPath === '/image-to-pdf') {
      return (
        <Suspense fallback={<ToolLoadingFallback />}>
          <ImageToPdfTool onNavigate={navigate} />
        </Suspense>
      );
    }

    if (currentPath === '/pdf-to-jpg') {
      return (
        <Suspense fallback={<ToolLoadingFallback />}>
          <PdfToJpgTool onNavigate={navigate} />
        </Suspense>
      );
    }

    // Unrecognized route -> 404
    return (
      <Suspense fallback={<ToolLoadingFallback />}>
        <NotFoundTool onNavigate={navigate} />
      </Suspense>
    );
  };

  return (
    <div className="min-h-[100dvh] bg-bg-0 text-text-2 flex flex-col selection:bg-emerald-500 selection:text-black relative overflow-x-hidden">
      {/* Dynamic Viewport Ambient Glow & Grid */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div
          className={`absolute -top-40 left-1/2 -translate-x-1/2 w-[90vw] max-w-[2400px] h-[550px] rounded-full blur-[160px] transition-all duration-700 ease-out will-change-transform ${
            mode === 'send' ? 'bg-emerald-500/10' : 'bg-cyan-500/10'
          }`}
        />
        <div className="absolute inset-0 bg-dot-grid pointer-events-none opacity-60" />
      </div>

      {/* Header */}
      <header className="sticky top-0 z-40 w-full border-b border-border-subtle bg-bg-0/80 backdrop-blur-xl">
        <div className="container-wide flex items-center justify-between h-[var(--header-height)]">
          {/* Logo Left */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
              scrollToTop();
            }}
            className="flex items-center select-none group"
          >
            <DirectTransferLogo />
          </a>

          {/* Navigation */}
          <nav className="flex items-center gap-2 sm:gap-4 text-xs font-semibold text-text-2">
            <button
              onClick={() => {
                navigate('/');
                scrollToTop();
                setMode('send');
              }}
              className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                currentPath === '/' && mode === 'send'
                  ? 'text-emerald-400 font-bold bg-emerald-500/10'
                  : 'hover:text-text-1'
              }`}
            >
              Send
            </button>

            <button
              onClick={() => {
                navigate('/');
                scrollToTop();
                setMode('receive');
              }}
              className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                currentPath === '/' && mode === 'receive'
                  ? 'text-emerald-400 font-bold bg-emerald-500/10'
                  : 'hover:text-text-1'
              }`}
            >
              Receive
            </button>

            {/* Tools Dropdown (Generated dynamically from registry when SHOW_TOOLS_IN_HEADER is true) */}
            {SHOW_TOOLS_IN_HEADER && (
              <div className="relative" ref={moreMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsMoreMenuOpen(!isMoreMenuOpen)}
                  className="flex items-center gap-1 hover:text-text-1 transition-colors duration-hover cursor-pointer px-2.5 py-1.5 rounded-md hover:bg-surface-raised"
                  aria-expanded={isMoreMenuOpen}
                  aria-haspopup="true"
                >
                  <span>Tools</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-state ${
                      isMoreMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isMoreMenuOpen && (
                  <div className="!absolute right-0 top-full mt-2 w-52 py-1.5 glass-panel-raised border border-border-strong rounded-xl shadow-elevation-lg z-50 animate-enter">
                    <div className="flex items-center justify-between px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-text-3">
                      <span>PDF Tools</span>
                      <span className="text-[9px] text-emerald-500 font-semibold lowercase bg-emerald-500/10 px-1 py-0.2 rounded">100% offline</span>
                    </div>

                    {headerTools.map((tool) => {
                      const Icon = tool.icon;
                      return (
                        <a
                          key={tool.id}
                          href={tool.slug}
                          onClick={(e) => {
                            e.preventDefault();
                            navigate(tool.slug);
                            setIsMoreMenuOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs hover:bg-surface-raised hover:text-text-1 text-text-2 transition-colors cursor-pointer"
                        >
                          <Icon className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{tool.shortTitle}</span>
                        </a>
                      );
                    })}

                    <a
                      href="/tools"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate('/tools');
                        setIsMoreMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-3.5 py-2 text-left text-xs border-t border-border-subtle/60 mt-1 text-emerald-600 dark:text-emerald-400 font-semibold hover:bg-surface-raised transition-colors cursor-pointer"
                    >
                      <span>All PDF Tools</span>
                      <ArrowRight className="w-3.5 h-3.5 text-emerald-500" />
                    </a>
                  </div>
                )}
              </div>
            )}

            {/* Theme Toggle Button */}
            <ThemeToggle />
          </nav>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 w-full relative z-10">
        {renderRouteContent()}
      </main>

      {/* Global Footer (Product / PDF Tools / Legal & Trust / Support & Company) */}
      <footer className="relative z-10 w-full border-t border-border-subtle bg-bg-1/90 backdrop-blur-md py-12 text-xs text-text-3">
        <div className="container-wide flex flex-col space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-border-subtle">
            <DirectTransferLogo />
            <span className="text-text-muted text-xs">
              Fast, zero-login peer-to-peer file transfer & 100% in-browser offline PDF tools.
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 items-start">
            {/* Product Column */}
            <div className="space-y-3">
              <div className="font-semibold text-text-1 uppercase tracking-wider text-[11px]">
                Product
              </div>
              <ul className="space-y-2 text-xs">
                <li>
                  <a
                    href="/"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/');
                      scrollToTop();
                      setMode('send');
                    }}
                    className="hover:text-emerald-400 transition-colors"
                  >
                    Send Files
                  </a>
                </li>
                <li>
                  <a
                    href="/"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/');
                      scrollToTop();
                      setMode('receive');
                    }}
                    className="hover:text-cyan-400 transition-colors"
                  >
                    Receive Files
                  </a>
                </li>
                <li>
                  <a
                    href="/image-to-pdf"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/image-to-pdf');
                    }}
                    className="hover:text-text-1 transition-colors"
                  >
                    Image to PDF Studio
                  </a>
                </li>
                <li>
                  <a
                    href="/pdf-to-jpg"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/pdf-to-jpg');
                    }}
                    className="hover:text-text-1 transition-colors"
                  >
                    PDF to JPG Converter
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={scrollToUseCases}
                    className="hover:text-text-1 transition-colors cursor-pointer text-left"
                  >
                    Comparison vs AirDrop
                  </button>
                </li>
              </ul>
            </div>

            {/* PDF Tools Column (Dynamically generated from registry with real <a> tags) */}
            <div className="space-y-3">
              <div className="font-semibold text-text-1 uppercase tracking-wider text-[11px] text-emerald-400">
                PDF Tools
              </div>
              <ul className="space-y-2 text-xs">
                {footerTools.map((tool) => (
                  <li key={tool.id}>
                    <a
                      href={tool.slug}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(tool.slug);
                      }}
                      className="hover:text-emerald-400 transition-colors"
                    >
                      {tool.shortTitle}
                    </a>
                  </li>
                ))}
                <li>
                  <a
                    href="/tools"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/tools');
                    }}
                    className="text-emerald-400 hover:text-emerald-300 font-semibold inline-flex items-center gap-1 transition-colors pt-1"
                  >
                    <span>All PDF Tools</span>
                    <ArrowRight className="w-3 h-3" />
                  </a>
                </li>
              </ul>
            </div>

            {/* Legal & Security Column */}
            <div className="space-y-3">
              <div className="font-semibold text-text-1 uppercase tracking-wider text-[11px]">
                Legal & Trust
              </div>
              <ul className="space-y-2 text-xs">
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalModalTab('privacy')}
                    className="hover:text-text-1 transition-colors cursor-pointer text-left"
                  >
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalModalTab('terms')}
                    className="hover:text-text-1 transition-colors cursor-pointer text-left"
                  >
                    Terms of Service
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalModalTab('security')}
                    className="hover:text-text-1 transition-colors cursor-pointer text-left"
                  >
                    Security & E2EE Spec
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalModalTab('dmca')}
                    className="hover:text-rose-400 transition-colors cursor-pointer text-left"
                  >
                    Abuse & DMCA Notice
                  </button>
                </li>
              </ul>
            </div>

            {/* Support & Company Column */}
            <div className="space-y-3">
              <div className="font-semibold text-text-1 uppercase tracking-wider text-[11px]">
                Support & Company
              </div>
              <ul className="space-y-2 text-xs">
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalModalTab('about')}
                    className="hover:text-text-1 transition-colors cursor-pointer text-left"
                  >
                    About DirectTransfer
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={scrollToUseCases}
                    className="hover:text-text-1 transition-colors cursor-pointer text-left"
                  >
                    FAQ
                  </button>
                </li>
                <li>
                  <a
                    href="https://github.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-text-1 transition-colors"
                  >
                    GitHub Protocol Docs
                  </a>
                </li>
                <li>
                  <a
                    href="/health"
                    target="_blank"
                    className="hover:text-emerald-400 transition-colors flex items-center gap-1.5"
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>System Status: Healthy</span>
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 border-t border-border-subtle flex flex-col sm:flex-row items-center justify-between gap-4 text-text-muted text-[11px]">
            <p>© {new Date().getFullYear()} DirectTransfer. Direct peer-to-peer ephemeral transfer protocol.</p>
            <div className="flex items-center gap-3 font-mono">
              <span className="flex items-center gap-1 text-text-3">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> AES-256-GCM
              </span>
              <span>·</span>
              <span className="flex items-center gap-1 text-text-3">
                <HardDriveDownload className="w-3.5 h-3.5 text-cyan-400" /> 0 Disk Storage
              </span>
              <span>·</span>
              <span className="text-text-3">Direct P2P Stream</span>
            </div>
          </div>
        </div>
      </footer>

      {/* Cookie Banner */}
      <CookieBanner />

      {/* Pricing Modal */}
      <PricingModal isOpen={isPricingOpen} onClose={() => setIsPricingOpen(false)} />

      {/* Legal & Security Modal */}
      <LegalModal
        isOpen={legalModalTab !== null}
        initialTab={legalModalTab || 'privacy'}
        onClose={() => setLegalModalTab(null)}
      />

      {/* Legacy Studio Modal Support */}
      <ImageToPdfModal
        isOpen={openPdfStudio}
        initialImages={[]}
        onClose={() => setOpenPdfStudio(false)}
      />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
};
