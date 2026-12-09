const TONE_CLASSES = {
  neutral: 'badge-neutral',
  navy: 'badge-navy',
  green: 'badge-green',
  amber: 'badge-amber',
  red: 'badge-red',
};

export function StatusBadge({ children, tone = 'neutral', dot = false, className = '' }) {
  return (
    <span
      className={`status-badge ${TONE_CLASSES[tone] || 'badge-neutral'} ${className}`.trim()}
    >
      {dot ? <span className="status-badge-dot" aria-hidden="true" /> : null}
      <span>{children}</span>
    </span>
  );
}
