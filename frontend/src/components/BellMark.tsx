export function BellMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#d4a054" />
      <path
        fill="#1a211c"
        d="M24 10c-5.2 0-9 3.6-9 9.2v4.2c0 1.2-.4 2.3-1.2 3.2L12 28.6c-.7.8-.2 2 1 2h22c1.2 0 1.7-1.2 1-2l-1.8-2.2c-.8-.9-1.2-2-1.2-3.2v-4.2C33 13.6 29.2 10 24 10z"
      />
      <circle cx="24" cy="34.5" r="2.4" fill="#1a211c" />
    </svg>
  );
}
