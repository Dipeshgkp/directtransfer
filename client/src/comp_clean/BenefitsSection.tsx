import React, { useState } from 'react';
import {
  ShieldCheck,
  Zap,
  HardDriveDownload,
  Check,
  X,
  ChevronDown,
  Terminal,
  Cpu,
  Lock,
  Globe2,
  HelpCircle,
  Sparkles,
  HardDrive,
} from 'lucide-react';
import { Card } from './ui/Card.js';

interface ComparisonRow {
  feature: string;
  directtransfer: string | boolean;
  airdrop: string | boolean;
  wetransfer: string | boolean;
  nearbyshare: string | boolean;
}

const COMPARISON_DATA: ComparisonRow[] = [
  {
    feature: 'Free Transfer Size Limit',
    directtransfer: '10 GB (Zero Paywall)',
    airdrop: 'Unlimited (Local only)',
    wetransfer: '2 GB max (Strict Paywall)',
    nearbyshare: 'Unlimited (Local only)',
  },
  {
    feature: 'Cross-Platform (Windows, Mac, Linux, iOS, Android)',
    directtransfer: true,
    airdrop: false,
    wetransfer: true,
    nearbyshare: false,
  },
  {
    feature: 'Server Disk Persistence',
    directtransfer: '0 Bytes (RAM only)',
    airdrop: 'None',
    wetransfer: 'Stored on Cloud Storage',
    nearbyshare: 'None',
  },
  {
    feature: 'Account, Login, or Phone Number Required',
    directtransfer: false,
    airdrop: 'Apple ID required',
    wetransfer: false,
    nearbyshare: 'Google Account required',
  },
  {
    feature: 'Client-Side E2E Encryption (AES-256-GCM)',
    directtransfer: true,
    airdrop: true,
    wetransfer: false,
    nearbyshare: true,
  },
  {
    feature: 'Direct Streaming (No upload-wait before friend downloads)',
    directtransfer: true,
    airdrop: true,
    wetransfer: false,
    nearbyshare: true,
  },
  {
    feature: 'No Software or App Installation Required',
    directtransfer: true,
    airdrop: false,
    wetransfer: true,
    nearbyshare: false,
  },
];

export const BenefitsSection: React.FC = () => {
  const [openAccordion, setOpenAccordion] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const toggleAccordion = (id: string) => {
    setOpenAccordion((prev) => (prev === id ? null : id));
  };

  const toggleFaq = (index: number) => {
    setOpenFaq((prev) => (prev === index ? null : index));
  };

  return (
    <div id="use-cases" className="w-full space-y-16 sm:space-y-24 py-[clamp(48px,8vw,120px)] border-t border-border-subtle">
      {/* 1. Core Real Benefits (4 across on desktop, 2 on tablet, 1 on mobile) (Item 3) */}
      <section className="space-y-8 sm:space-y-12">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Why DirectTransfer is Different</span>
          </div>
          <h2 className="fluid-h2 font-extrabold text-text-1 tracking-tight">
            Built for Speed, Privacy, and Freedom
          </h2>
          <p className="fluid-body text-text-2 leading-relaxed max-w-2xl mx-auto">
            Traditional file sharing forces you through cloud uploads, invasive logins, or locked ecosystems. DirectTransfer streams directly between devices.
          </p>
        </div>

        {/* 4 Benefits Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <Card variant="normal" enableSpotlight={true} className="p-5 sm:p-6 space-y-3.5 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-elevation-sm">
                <Zap className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-text-1">Direct Live Streaming</h3>
              <p className="text-xs sm:text-sm text-text-2 leading-relaxed">
                No waiting for uploads to finish before your peer downloads. Bytes stream live straight to recipient storage at full network speed.
              </p>
            </div>
            <div className="pt-2 border-t border-border-subtle text-xs text-emerald-400 font-medium flex items-center gap-1.5">
              <Check className="w-4 h-4 shrink-0" />
              <span>Zero upload-wait delay</span>
            </div>
          </Card>

          <Card variant="normal" enableSpotlight={true} className="p-5 sm:p-6 space-y-3.5 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shadow-elevation-sm">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-text-1">Zero-Knowledge Privacy</h3>
              <p className="text-xs sm:text-sm text-text-2 leading-relaxed">
                Payloads are encrypted in-browser with AES-256-GCM. Keys never reach our servers, and zero files are ever written to server disks.
              </p>
            </div>
            <div className="pt-2 border-t border-border-subtle text-xs text-cyan-400 font-medium flex items-center gap-1.5">
              <Check className="w-4 h-4 shrink-0" />
              <span>Ephemeral RAM only</span>
            </div>
          </Card>

          <Card variant="normal" enableSpotlight={true} className="p-5 sm:p-6 space-y-3.5 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400 shadow-elevation-sm">
                <Globe2 className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-text-1">Universal & Zero-Login</h3>
              <p className="text-xs sm:text-sm text-text-2 leading-relaxed">
                Works instantly between iOS, Android, Mac, Windows, and Linux. No apps to install, no Bluetooth pairing, and no accounts required.
              </p>
            </div>
            <div className="pt-2 border-t border-border-subtle text-xs text-blue-400 font-medium flex items-center gap-1.5">
              <Check className="w-4 h-4 shrink-0" />
              <span>Cross-OS compatible</span>
            </div>
          </Card>

          <Card variant="normal" enableSpotlight={true} className="p-5 sm:p-6 space-y-3.5 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shadow-elevation-sm">
                <HardDrive className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-text-1">Direct-to-Disk Stream</h3>
              <p className="text-xs sm:text-sm text-text-2 leading-relaxed">
                Powered by the Origin Private File System (OPFS). Chunks flush directly to disk in real time, preventing browser RAM exhaustion.
              </p>
            </div>
            <div className="pt-2 border-t border-border-subtle text-xs text-amber-400 font-medium flex items-center gap-1.5">
              <Check className="w-4 h-4 shrink-0" />
              <span>10 GB memory-safe stream</span>
            </div>
          </Card>
        </div>
      </section>

      {/* 2. Comparison Table (Item 3: 100% width, horizontally scrollable on mobile in own wrapper) */}
      <section className="space-y-6">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <h2 className="fluid-h2 font-extrabold text-text-1 tracking-tight">
            How DirectTransfer Compares
          </h2>
          <p className="fluid-body text-text-3">
            See how DirectTransfer stacks up against existing mainstream transfer utilities.
          </p>
        </div>

        <div className="w-full overflow-x-auto rounded-xl border border-border-strong bg-surface backdrop-blur-md shadow-elevation-md -webkit-overflow-scrolling-touch">
          <table className="w-full text-left text-xs sm:text-sm border-collapse min-w-[640px]">
            <thead>
              <tr className="border-b border-border-strong bg-surface-raised/80">
                <th className="p-4 sm:p-5 font-semibold text-text-1 w-2/5">Feature / Capability</th>
                <th className="p-4 sm:p-5 font-bold text-emerald-400 bg-emerald-500/10 border-x border-emerald-500/20 text-center w-1/5">
                  DirectTransfer
                </th>
                <th className="p-4 sm:p-5 font-medium text-text-3 text-center">AirDrop</th>
                <th className="p-4 sm:p-5 font-medium text-text-3 text-center">WeTransfer</th>
                <th className="p-4 sm:p-5 font-medium text-text-3 text-center">Nearby Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {COMPARISON_DATA.map((row, idx) => (
                <tr key={idx} className="hover:bg-surface-raised/40 transition-colors">
                  <td className="p-4 sm:p-5 text-text-1 font-medium">
                    {row.feature}
                  </td>
                  <td className="p-4 sm:p-5 text-center font-bold bg-emerald-500/05 border-x border-emerald-500/20 text-text-1">
                    {typeof row.directtransfer === 'boolean' ? (
                      row.directtransfer ? (
                        <Check className="w-5 h-5 text-emerald-400 mx-auto" />
                      ) : (
                        <X className="w-5 h-5 text-rose-400 mx-auto" />
                      )
                    ) : (
                      <span className="text-emerald-400 font-mono text-xs font-semibold">{row.directtransfer}</span>
                    )}
                  </td>
                  <td className="p-4 sm:p-5 text-center text-text-3 text-xs">
                    {typeof row.airdrop === 'boolean' ? (
                      row.airdrop ? (
                        <Check className="w-4 h-4 text-emerald-400 mx-auto" />
                      ) : (
                        <X className="w-4 h-4 text-text-muted mx-auto" />
                      )
                    ) : (
                      row.airdrop
                    )}
                  </td>
                  <td className="p-4 sm:p-5 text-center text-text-3 text-xs">
                    {typeof row.wetransfer === 'boolean' ? (
                      row.wetransfer ? (
                        <Check className="w-4 h-4 text-emerald-400 mx-auto" />
                      ) : (
                        <X className="w-4 h-4 text-rose-400 mx-auto" />
                      )
                    ) : (
                      row.wetransfer
                    )}
                  </td>
                  <td className="p-4 sm:p-5 text-center text-text-3 text-xs">
                    {typeof row.nearbyshare === 'boolean' ? (
                      row.nearbyshare ? (
                        <Check className="w-4 h-4 text-emerald-400 mx-auto" />
                      ) : (
                        <X className="w-4 h-4 text-text-muted mx-auto" />
                      )
                    ) : (
                      row.nearbyshare
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. For Developers & Security Architects Accordion (Item 3) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
          <div className="flex items-center gap-2 text-text-1 font-bold text-base sm:text-lg">
            <Terminal className="w-4 h-4 text-cyan-400" />
            <span>For Developers & Security Architects</span>
          </div>
          <span className="text-xs text-text-3 font-mono">Open Technical Spec</span>
        </div>

        <div className="space-y-3">
          <div className="border border-border-strong rounded-xl bg-surface overflow-hidden">
            <button
              type="button"
              onClick={() => toggleAccordion('crypto')}
              className="w-full flex items-center justify-between p-4 sm:p-5 text-left text-xs sm:text-sm font-semibold text-text-1 hover:bg-surface-raised transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <Lock className="w-4 h-4 text-emerald-400" />
                <span>WebCrypto End-to-End Cryptographic Architecture</span>
              </div>
              <ChevronDown className={`w-4 h-4 text-text-3 transition-transform ${openAccordion === 'crypto' ? 'rotate-180' : ''}`} />
            </button>
            {openAccordion === 'crypto' && (
              <div className="p-4 sm:p-5 pt-0 text-xs sm:text-sm text-text-2 space-y-2.5 border-t border-border-subtle bg-bg-1/40 animate-enter leading-relaxed">
                <p>
                  DirectTransfer implements genuine zero-knowledge end-to-end encryption using the W3C Web Cryptography API. Keys are generated exclusively within the client's browser using <code>crypto.subtle.generateKey('AES-GCM', true, ['encrypt', 'decrypt'])</code> with 256-bit entropy.
                </p>
                <p>
                  When sharing via URL, the AES key is stored exclusively in the URL fragment identifier (<code>#key=...</code>). Because browsers do not transmit URL fragments to HTTP signaling servers, the signaling server has zero cryptographic access to inspect or decrypt payloads. When connecting via manual 6-digit PIN, an ECDH (Elliptic-Curve Diffie-Hellman) key exchange is negotiated directly over the signaling channel to derive an ephemeral shared secret.
                </p>
              </div>
            )}
          </div>

          <div className="border border-border-strong rounded-xl bg-surface overflow-hidden">
            <button
              type="button"
              onClick={() => toggleAccordion('streaming')}
              className="w-full flex items-center justify-between p-4 sm:p-5 text-left text-xs sm:text-sm font-semibold text-text-1 hover:bg-surface-raised transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <Cpu className="w-4 h-4 text-cyan-400" />
                <span>WebRTC DataChannels with Multi-Stage NAT Fallback</span>
              </div>
              <ChevronDown className={`w-4 h-4 text-text-3 transition-transform ${openAccordion === 'streaming' ? 'rotate-180' : ''}`} />
            </button>
            {openAccordion === 'streaming' && (
              <div className="p-4 sm:p-5 pt-0 text-xs sm:text-sm text-text-2 space-y-2.5 border-t border-border-subtle bg-bg-1/40 animate-enter leading-relaxed">
                <p>
                  Peers establish a direct WebRTC DataChannel (SCTP over DTLS) using Google and Cloudflare STUN servers. To bypass strict corporate firewalls and symmetric NATs, connections dynamically fall back to TURN relay servers (OpenRelay and custom Coturn servers).
                </p>
                <p>
                  If UDP packets are completely blocked by restrictive networks, DirectTransfer automatically falls back to an ephemeral Socket.io RAM pipe. Binary chunks (64 KB–128 KB) pass through server memory with ack backpressure buffers and are destroyed immediately upon delivery. Server disk I/O is 0.
                </p>
              </div>
            )}
          </div>

          <div className="border border-border-strong rounded-xl bg-surface overflow-hidden">
            <button
              type="button"
              onClick={() => toggleAccordion('opfs')}
              className="w-full flex items-center justify-between p-4 sm:p-5 text-left text-xs sm:text-sm font-semibold text-text-1 hover:bg-surface-raised transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <HardDriveDownload className="w-4 h-4 text-amber-400" />
                <span>Origin Private File System (OPFS) Direct-to-Disk Streaming</span>
              </div>
              <ChevronDown className={`w-4 h-4 text-text-3 transition-transform ${openAccordion === 'opfs' ? 'rotate-180' : ''}`} />
            </button>
            {openAccordion === 'opfs' && (
              <div className="p-4 sm:p-5 pt-0 text-xs sm:text-sm text-text-2 space-y-2.5 border-t border-border-subtle bg-bg-1/40 animate-enter leading-relaxed">
                <p>
                  Browsers traditionally buffer received binary blobs entirely in JavaScript heap memory, causing memory crashes on files larger than 1.5–2 GB. DirectTransfer utilizes the modern Origin Private File System (<code>FileSystemWritableFileStream</code>).
                </p>
                <p>
                  Decrypted chunks are flushed directly to persistent disk storage in real time. This keeps browser RAM consumption completely flat (under 60 MB) even during 10 GB file streams. On browsers lacking OPFS support (e.g. older WebKit engines), DirectTransfer gracefully falls back to memory chunks.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4. Frequently Asked Questions (FAQ) - 2 Columns on Desktop, 1 on Mobile (Item 3) */}
      <section className="space-y-6">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-xs font-semibold">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Common Questions</span>
          </div>
          <h2 className="fluid-h2 font-extrabold text-text-1 tracking-tight">
            Frequently Asked Questions
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            {
              q: 'Does DirectTransfer store any of my files on a server?',
              a: 'No. DirectTransfer is architected as an ephemeral, zero-persistence transfer engine. Files stream live directly between devices. Even during TURN relay fallback, chunks pass through ephemeral memory buffers and are never written to server disks.',
            },
            {
              q: 'Why does the sender have to keep the tab open?',
              a: 'Because files are streamed directly between peers without cloud servers, the sender device is the live source. Once the recipient finishes downloading, both devices can safely close their tabs.',
            },
            {
              q: 'What is the maximum file size I can send?',
              a: 'DirectTransfer supports transfers up to 10 GB completely free. There are no daily quotas, no speed throttles, and no sign-up requirements.',
            },
            {
              q: 'Can I send entire folders while preserving directory structures?',
              a: 'Yes! DirectTransfer supports subfolder hierarchies. When you drop or select a folder, relative file paths are preserved and downloaded intact.',
            },
            {
              q: 'What happens if the internet connection drops mid-transfer?',
              a: 'If connection drops temporarily, the WebRTC engine attempts ICE candidate renegotiation. If a connection fails completely, both peers receive an instant notification and can restart the session.',
            },
            {
              q: 'Is DirectTransfer compliant with GDPR and enterprise NDAs?',
              a: 'Yes. Because files are encrypted with client-side AES-256-GCM before transmission and are never stored on persistent storage, DirectTransfer does not process or retain personal or corporate file data.',
            },
          ].map((item, idx) => (
            <div key={idx} className="border border-border-strong rounded-xl bg-surface overflow-hidden h-fit">
              <button
                type="button"
                onClick={() => toggleFaq(idx)}
                className="w-full flex items-center justify-between p-4 sm:p-5 text-left text-xs sm:text-sm font-semibold text-text-1 hover:bg-surface-raised transition-colors cursor-pointer"
              >
                <span>{item.q}</span>
                <ChevronDown className={`w-4 h-4 text-text-3 shrink-0 ml-2 transition-transform ${openFaq === idx ? 'rotate-180' : ''}`} />
              </button>
              {openFaq === idx && (
                <div className="p-4 sm:p-5 pt-0 text-xs sm:text-sm text-text-2 border-t border-border-subtle bg-bg-1/40 leading-relaxed animate-enter">
                  {item.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

export const UseCasesSection = BenefitsSection;
