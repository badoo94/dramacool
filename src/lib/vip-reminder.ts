/** VIP expiry reminder. Browser-safe, no I/O. */
export const VIP_REMINDER_HOURS = 48;
/** Message a payment-success page sends to the page that embeds it. */
export const VIP_ACTIVATED_MESSAGE = "vip-activated";

export interface VipReminder {
  scope: "afro" | "general";
  until: string;
  hoursLeft: number;
}

/** Subscriptions still active that end within the next two days. */
export function vipReminders(access: { afroUntil: string | null | undefined; generalUntil: string | null | undefined }, now = Date.now()): VipReminder[] {
  const list: VipReminder[] = [];
  for (const [scope, until] of [["afro", access.afroUntil], ["general", access.generalUntil]] as const) {
    if (!until) continue;
    const left = new Date(until).getTime() - now;
    if (!Number.isFinite(left) || left <= 0 || left > VIP_REMINDER_HOURS * 3_600_000) continue;
    list.push({ scope, until, hoursLeft: Math.max(1, Math.ceil(left / 3_600_000)) });
  }
  return list;
}

export function remainingLabel(hoursLeft: number): string {
  if (hoursLeft >= 24) return hoursLeft >= 47 ? "2 jours" : "1 jour";
  return `${hoursLeft} h`;
}
