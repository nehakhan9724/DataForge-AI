// One stroke icon set, 1.6px at 20px, drawn for Visual Data.
const S = ({ children, size = 20, className = '', ...p }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className} {...p}>
    {children}
  </svg>
);

export const Upload = (p) => <S {...p}><path d="M10 13V3.5M6.2 7.2 10 3.4l3.8 3.8" /><path d="M3.5 12.5v2a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-2" /></S>;
export const FileIcon = (p) => <S {...p}><path d="M11.5 2.5H6a1.5 1.5 0 0 0-1.5 1.5v12A1.5 1.5 0 0 0 6 17.5h8a1.5 1.5 0 0 0 1.5-1.5V6.5z" /><path d="M11.5 2.5v4h4" /></S>;
export const TextIcon = (p) => <S {...p}><path d="M4 5h12M4 9h12M4 13h8M4 17h5" /></S>;
export const Close = (p) => <S {...p}><path d="m5.5 5.5 9 9m0-9-9 9" /></S>;
export const Check = (p) => <S {...p}><path d="m4.5 10.5 3.5 3.5 7.5-8" /></S>;
export const Alert = (p) => <S {...p}><path d="M10 3.2 2.6 16h14.8z" /><path d="M10 8.3v3.6M10 14.1v.1" /></S>;
export const Info = (p) => <S {...p}><circle cx="10" cy="10" r="7.3" /><path d="M10 9.2v4.3M10 6.6v.1" /></S>;
export const Copy = (p) => <S {...p}><rect x="7" y="7" width="9.5" height="9.5" rx="2" /><path d="M13 7V5.5A2 2 0 0 0 11 3.5H5.5a2 2 0 0 0-2 2V11a2 2 0 0 0 2 2H7" /></S>;
export const Download = (p) => <S {...p}><path d="M10 3.5V13M6.2 9.3 10 13.1l3.8-3.8" /><path d="M3.5 13.5v1a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-1" /></S>;
export const Search = (p) => <S {...p}><circle cx="9" cy="9" r="5.3" /><path d="m13 13 3.5 3.5" /></S>;
export const Logout = (p) => <S {...p}><path d="M8 4.5H5.5a1.5 1.5 0 0 0-1.5 1.5v8a1.5 1.5 0 0 0 1.5 1.5H8" /><path d="M12 6.5 15.5 10 12 13.5M15.5 10H8" /></S>;
export const Chevron = (p) => <S {...p}><path d="m6 8 4 4 4-4" /></S>;
export const Table = (p) => <S {...p}><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M3 8h14M3 12h14M8.5 8v8" /></S>;
export const Fields = (p) => <S {...p}><path d="M4 5.5h4M4 10h4M4 14.5h4M11 5.5h5M11 10h5M11 14.5h5" /></S>;
export const Braces = (p) => <S {...p}><path d="M7 3.5c-1.6 0-2 .8-2 2v2.3c0 1-.7 1.7-1.6 1.7v1c.9 0 1.6.7 1.6 1.7v2.3c0 1.2.4 2 2 2M13 3.5c1.6 0 2 .8 2 2v2.3c0 1 .7 1.7 1.6 1.7v1c-.9 0-1.6.7-1.6 1.7v2.3c0 1.2-.4 2-2 2" /></S>;
export const Clock = (p) => <S {...p}><circle cx="10" cy="10" r="7.3" /><path d="M10 6v4l2.6 1.6" /></S>;
export const Refresh = (p) => <S {...p}><path d="M15.8 8.5A6 6 0 0 0 4.6 7M4.2 11.5a6 6 0 0 0 11.2 1.5" /><path d="M15.9 4.2v4.3h-4.3M4.1 15.8v-4.3h4.3" /></S>;

export function Mark({ size = 36, className = '' }) {
  // Four cells, the top-left read and filled: a file becoming a table.
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="vd-m" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2a7de1" />
          <stop offset="1" stopColor="#062f6e" />
        </linearGradient>
        <linearGradient id="vd-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".35" />
          <stop offset=".5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#vd-m)" />
      <rect width="40" height="40" rx="11" fill="url(#vd-g)" />
      <rect x="10" y="10" width="8.5" height="8.5" rx="2.4" fill="#fff" />
      <rect x="21.5" y="10" width="8.5" height="8.5" rx="2.4" fill="#fff" fillOpacity=".45" />
      <rect x="10" y="21.5" width="8.5" height="8.5" rx="2.4" fill="#fff" fillOpacity=".45" />
      <rect x="21.5" y="21.5" width="8.5" height="8.5" rx="2.4" fill="#fff" fillOpacity=".8" />
    </svg>
  );
}

export const GoogleG = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);
