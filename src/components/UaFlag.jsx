import React from 'react';

export function UaFlag({ className = 'w-5 h-3.5' }) {
  return (
    <svg
      viewBox="0 0 24 16"
      className={`rounded-[3px] overflow-hidden shrink-0 ring-1 ring-black/10 dark:ring-white/10 ${className}`}
      xmlns="http://www.w3.org/2000/svg"
      aria-label="UA"
    >
      <rect width="24" height="8" fill="#0057B7" />
      <rect y="8" width="24" height="8" fill="#FFD700" />
    </svg>
  );
}

export default UaFlag;
