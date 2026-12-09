import { Info } from 'lucide-react';

export function PageContainer({
  title,
  description,
  badge,
  actions,
  notice,
  children,
}) {
  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <div className="page-header-title-row">
            <h1 className="page-header-title">{title}</h1>
            {badge}
          </div>
          {description ? <p className="page-header-desc">{description}</p> : null}
        </div>
        {actions ? <div className="page-header-actions">{actions}</div> : null}
      </div>

      {notice ? (
        <div className="phase-notice">
          <Info size={16} aria-hidden="true" />
          <div>{notice}</div>
        </div>
      ) : null}

      {children}
    </div>
  );
}
