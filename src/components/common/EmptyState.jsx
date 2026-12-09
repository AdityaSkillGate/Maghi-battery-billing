import { Inbox } from 'lucide-react';

export function EmptyState({
  title = 'No records available',
  subtitle = 'Data will appear here once added.',
  icon: Icon = Inbox,
}) {
  return (
    <div className="empty-state">
      <Icon size={28} className="muted-text" aria-hidden="true" />
      <p className="empty-state-title">{title}</p>
      <p className="empty-state-subtitle">{subtitle}</p>
    </div>
  );
}
