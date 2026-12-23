export interface ProfilePlanInput {
  vip_afro_until: string | null;
  vip_general_until: string | null;
}

/** The profile says premium when at least one real VIP access is still valid. */
export function profilePlanStatus(profile: ProfilePlanInput | null | undefined, now = Date.now()) {
  const afroActive = !!profile?.vip_afro_until && new Date(profile.vip_afro_until).getTime() > now;
  const generalActive = !!profile?.vip_general_until && new Date(profile.vip_general_until).getTime() > now;
  const isPremium = afroActive || generalActive;
  return {
    afroActive,
    generalActive,
    isPremium,
    label: isPremium ? "Plan premium" : "Plan gratuit",
  } as const;
}
