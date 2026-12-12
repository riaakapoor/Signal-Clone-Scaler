interface AppBrandMarkProps {
  className?: string;
}

export function AppBrandMark({ className = "" }: AppBrandMarkProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      focusable="false"
      viewBox="0 0 48 48"
    >
      <rect x="1" y="1" width="46" height="46" rx="14" fill="#3A76F0" />
      <path
        d="M13 16.5a4.5 4.5 0 0 1 4.5-4.5h13a4.5 4.5 0 0 1 4.5 4.5v8a4.5 4.5 0 0 1-4.5 4.5h-5l-5.5 4.5V29h-2.5a4.5 4.5 0 0 1-4.5-4.5v-8Z"
        fill="white"
      />
      <path
        d="M18 19.5h12m-12 5h8"
        stroke="#3A76F0"
        strokeLinecap="round"
        strokeWidth="2"
      />
    </svg>
  );
}
