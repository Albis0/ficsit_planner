import type { ProviderKind } from '../lib/cloudStores';

const MARKS: Record<ProviderKind, React.ReactNode> = {
  drive: (
    <svg viewBox="0 0 87.3 78" width="34" height="30" aria-hidden>
      <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da" />
      <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0-1.2 4.5h27.5z" fill="#00ac47" />
      <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.5l5.85 11.5z" fill="#ea4335" />
      <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d" />
      <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc" />
      <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00" />
    </svg>
  ),
  onedrive: (
    <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden>
      <path d="M7.4 18.5h10.7a4 4 0 0 0 .7-7.9 5.7 5.7 0 0 0-10.9-1.4A4.7 4.7 0 0 0 7.4 18.5z" fill="#1490df" />
      <path d="M3 15.2a3.8 3.8 0 0 1 3.9-3.8 5.6 5.6 0 0 1 1-2.1A4.7 4.7 0 0 0 3 15.2z" fill="#0364b8" />
    </svg>
  ),
  supabase: (
    <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden>
      <path
        d="M13.6 2.5 4.2 14.1c-.5.6-.1 1.5.7 1.5h6.5l-.9 5.9c-.1.8.9 1.2 1.4.6l9.4-11.6c.5-.6.1-1.5-.7-1.5h-6.5l.9-5.9c.1-.8-.9-1.2-1.4-.6z"
        fill="#3ecf8e"
      />
    </svg>
  ),
  firebase: (
    <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden>
      <path d="M5 17.6 6.9 3.6a.5.5 0 0 1 .9-.2l2.1 3.9z" fill="#ffc24a" />
      <path d="m5 17.6 6.6-12.9 2.3 4.3z" fill="#ffa712" />
      <path d="m5 17.6 4.4-3.8 3.1-5.9z" fill="#f6820c" />
      <path d="m16.9 7.9 1.2-2.4a.5.5 0 0 1 .9.1l2 12-8.2 4.6a1 1 0 0 1-1 0L5 17.6z" fill="#f4bd62" opacity=".95" />
    </svg>
  ),
  webdav: (
    <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="#9fb4c7" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="4" width="18" height="6.5" rx="1.5" />
      <rect x="3" y="13.5" width="18" height="6.5" rx="1.5" />
      <circle cx="7" cy="7.25" r=".9" fill="#9fb4c7" stroke="none" />
      <circle cx="7" cy="16.75" r=".9" fill="#9fb4c7" stroke="none" />
    </svg>
  ),
  s3: (
    <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden>
      <path d="M4 6.4 6 19.4c.2 1.2 2.9 2.1 6 2.1s5.8-.9 6-2.1l2-13z" fill="#e25444" />
      <ellipse cx="12" cy="6" rx="8" ry="2.6" fill="#f08a7c" />
    </svg>
  ),
};

/** The service's mark in a square tile, for the list of places a copy can go. */
export const ProviderIcon = ({ kind }: { kind: ProviderKind }) => <span className="prov-ico">{MARKS[kind]}</span>;
