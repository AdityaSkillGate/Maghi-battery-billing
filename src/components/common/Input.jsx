export function Input({ label, id, className = '', ...props }) {
  return (
    <div className="form-field">
      {label ? (
        <label htmlFor={id} className="form-label">
          {label}
        </label>
      ) : null}
      <input id={id} className={`form-control ${className}`.trim()} {...props} />
    </div>
  );
}
