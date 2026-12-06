export function round05(value: number): number {
  return Math.round(value * 20) / 20;
}

export function formatInr(value: number): string {
  const sign = value < 0 ? '−' : '+';
  return `${sign}₹${Math.abs(Math.round(value)).toLocaleString('en-IN')}`;
}

export function formatPrice(value: number): string {
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatShortDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00`);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export function daysLeft(isoDate: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${isoDate}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export function daysLeftText(isoDate: string): string {
  const n = daysLeft(isoDate);
  if (n <= 0) return 'Expiry today';
  if (n === 1) return '1 day left';
  return `${n} days left`;
}

export function formatClockIst(date: Date): string {
  return date.toLocaleTimeString('en-IN', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}
