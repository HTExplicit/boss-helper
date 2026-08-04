export const MAX_SAFE_DAILY_DELIVERIES = 150

export function getEffectiveDeliveryLimit(configured: unknown): number {
  const parsed = Number(configured)
  if (!Number.isFinite(parsed)) return MAX_SAFE_DAILY_DELIVERIES
  return Math.min(MAX_SAFE_DAILY_DELIVERIES, Math.max(1, Math.floor(parsed)))
}

export function recordConfirmedDelivery(statistics: { success?: number }): void {
  statistics.success = Number(statistics.success || 0) + 1
}
