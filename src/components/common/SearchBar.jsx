import { Search, X } from 'lucide-react';

export function SearchBar({
  value,
  onChange,
  placeholder = 'Search...',
  shortcutHint,
  inputRef,
  ...props
}) {
  return (
    <div className="search-bar">
      <Search size={16} className="search-bar-icon" aria-hidden="true" />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="search-bar-input"
        {...props}
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange('')}
          className="search-bar-clear"
          aria-label="Clear search"
        >
          <X size={16} />
        </button>
      ) : shortcutHint ? (
        <kbd className="search-bar-kbd">{shortcutHint}</kbd>
      ) : null}
    </div>
  );
}
