function StrokeIcon({ className = 'h-4 w-4', strokeWidth = 2, children }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
    >
      {children}
    </svg>
  )
}

/**
 * Crisp diagonal arrow icon for resource and external links.
 */
export function ArrowUpRightIcon({ className }) {
  return (
    <StrokeIcon className={className}>
      <path d="M5 19 19 5" />
      <path d="M9 5h10v10" />
    </StrokeIcon>
  )
}

/**
 * Crisp left arrow icon for returning from secondary views.
 */
export function ArrowLeftIcon({ className }) {
  return (
    <StrokeIcon className={className}>
      <path d="M19 12H5" />
      <path d="m12 19-7-7 7-7" />
    </StrokeIcon>
  )
}

/**
 * Crisp downward chevron icon for expandable disclosures and triggers.
 */
export function ChevronDownIcon({ className = 'h-3.5 w-3.5', strokeWidth = 2 }) {
  return (
    <StrokeIcon className={className} strokeWidth={strokeWidth}>
      <path d="m6 9 6 6 6-6" />
    </StrokeIcon>
  )
}

/**
 * Crisp clipboard copy icon for message actions.
 */
export function CopyIcon({ className = 'h-3.5 w-3.5', strokeWidth = 1.85 }) {
  return (
    <StrokeIcon className={className} strokeWidth={strokeWidth}>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </StrokeIcon>
  )
}

/**
 * Crisp checkmark icon for completed copy feedback.
 */
export function CheckIcon({ className = 'h-3.5 w-3.5', strokeWidth = 2 }) {
  return (
    <StrokeIcon className={className} strokeWidth={strokeWidth}>
      <path d="M20 6 9 17l-5-5" />
    </StrokeIcon>
  )
}
