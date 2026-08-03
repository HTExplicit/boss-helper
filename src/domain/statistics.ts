export function calculatePercentage(part: number, total: number): string {
  if (total <= 0) return '0.0'
  return ((part / total) * 100).toFixed(1)
}
