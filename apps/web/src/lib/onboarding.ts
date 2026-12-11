export const ONBOARDING_SKIP_KEY = "gira-hs-onboarding-skipped";

export function onboardingSkipped(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_SKIP_KEY) === "1";
  } catch {
    return false;
  }
}

export function skipOnboarding(): void {
  try {
    localStorage.setItem(ONBOARDING_SKIP_KEY, "1");
  } catch {}
}
