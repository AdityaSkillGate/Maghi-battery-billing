const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrCompactFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatCurrency(amount, { compact = false } = {}) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return compact ? '₹0' : '₹0.00';
  return compact ? inrCompactFormatter.format(num) : inrFormatter.format(num);
}
