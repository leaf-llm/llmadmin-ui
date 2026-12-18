import React from 'react';

type InfoIconProps = {
  tip: string;
  className?: string;
};

/**
 * Small circled-question-mark help icon with a hover/focus tooltip.
 * Uses an SVG instead of a text glyph so it stays vertically centered and
 * renders consistently across OS fonts.
 */
export default function InfoIcon({ tip, className }: InfoIconProps) {
  return (
    <span
      className={`smart-routing-info${className ? ` ${className}` : ''}`}
      role="img"
      aria-label={tip}
      data-tooltip={tip}
      title={tip}
      tabIndex={0}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <svg
        viewBox="0 0 24 24"
        width="13"
        height="13"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
        <path d="M12 17h.01" />
      </svg>
    </span>
  );
}
