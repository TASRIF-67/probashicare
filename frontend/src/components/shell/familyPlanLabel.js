/** Describe effective account access without treating unknown access as free. */
export function familyPlanLabel({ status, data }, now = Date.now()) {
  if (status !== "ready" || !data?.access) {
    return { label: status === "error" ? "Check plan" : "Checking plan…", tone: "neutral" };
  }
  const { access, subscription } = data;
  const expiry = access.expiresAt || subscription?.currentPeriodEndsAt;
  const remaining = expiry ? new Date(expiry).getTime() - now : null;
  if (!access.isPremium || (remaining !== null && !(remaining > 0))) {
    return { label: "Free account", tone: "neutral" };
  }
  if ((access.status || subscription?.status) === "trialing") {
    const days = remaining > 0 ? Math.ceil(remaining / 86400000) : null;
    return { label: days ? `Free trial · ${days} ${days === 1 ? "day" : "days"} left` : "Free trial", tone: "accent" };
  }
  return { label: "Family plan", tone: "accent" };
}
