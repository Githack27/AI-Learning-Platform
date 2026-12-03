/**
 * Compact 3D soft-UI tile card used for workspace navigation items.
 */
export default function TileCard({
  title,
  icon,
  iconBg = 'bg-[#232f7d]',
  onClick,
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative flex h-[116px] w-full max-w-[118px] flex-col items-center justify-center gap-2.5 rounded-[22px] border border-slate-200/80 border-r-slate-300/80 border-b-slate-300/90 bg-gradient-to-br from-[#f6f8fd] via-[#ecf0f8] to-[#dfe6f2] px-2.5 py-3 text-center shadow-[7px_9px_18px_rgba(148,163,184,0.34),-4px_-4px_12px_rgba(203,213,225,0.32),inset_3px_3px_6px_rgba(255,255,255,0.95),inset_-3px_-4px_8px_rgba(176,189,212,0.45)] transition-all duration-200 hover:-translate-y-1 hover:shadow-[10px_12px_22px_rgba(130,145,172,0.4),-5px_-5px_14px_rgba(203,213,225,0.38),inset_3px_3px_7px_rgba(255,255,255,1),inset_-3px_-4px_9px_rgba(170,184,209,0.52)] active:translate-y-0 active:shadow-[inset_5px_5px_12px_rgba(176,189,212,0.6),inset_-4px_-4px_10px_rgba(255,255,255,0.95)]"
    >
      <span
        aria-hidden="true"
        className="absolute top-2.5 right-3 text-slate-400/85 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M8 16 16 8" />
          <path d="M9 8h7v7" />
        </svg>
      </span>
      <span
        className={`grid size-11 place-items-center rounded-[15px] text-white shadow-[3px_5px_12px_rgba(15,23,42,0.22)] transition-transform duration-200 group-hover:scale-105 ${iconBg}`}
      >
        {icon}
      </span>
      <span className="font-display block max-w-full truncate text-[14px] font-semibold tracking-tight text-slate-800">
        {title}
      </span>
    </button>
  )
}
