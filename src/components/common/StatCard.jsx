import { StatusBadge } from './StatusBadge';

const ICON_TONE_CLASSES = {
  navy: 'tone-navy',
  green: 'tone-green',
  amber: 'tone-amber',
  sky: 'tone-sky',
};

export function StatCard({
  label,
  value,
  subtext,
  icon: Icon,
  tone = 'navy',
  badgeText,
  badgeTone = 'neutral',
}) {
  return (
    <div className="stat-card">
      <div className="stat-card-top">
        <div>
          <p className="stat-card-label">{label}</p>
          <p className="stat-card-value">{value}</p>
        </div>
        {Icon ? (
          <div className={`stat-card-icon ${ICON_TONE_CLASSES[tone] || 'tone-navy'}`}>
            <Icon size={20} aria-hidden="true" />
          </div>
        ) : null}
      </div>

      {(subtext || badgeText) && (
        <div className="stat-card-footer">
          <span>{subtext}</span>
          {badgeText ? <StatusBadge tone={badgeTone}>{badgeText}</StatusBadge> : null}
        </div>
      )}
    </div>
  );
}
