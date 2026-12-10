import { describe, expect, it } from "vitest";
import { adCtaHref, adWaitSeconds, normalizeWhatsapp, shouldAutoCleanAd, unlockPath, unlockLimitsLeft } from "@/lib/ad-rules";
import { autoCleanDelayMs, doubleTapSeekSeconds, seekTarget, swipeEpisodeStep } from "@/lib/player-gestures";

describe("locked episode: free ads first, points afterwards", () => {
  it("uses a free ad while the series still allows one, even with enough points", () => {
    expect(unlockPath({ hasAccess: false, coins: 0, cost: 50 })).toBe("ad");
    expect(unlockPath({ hasAccess: false, coins: 500, cost: 50, adLeft: true })).toBe("ad");
  });
  it("spends points automatically once free ads are used up", () => {
    expect(unlockPath({ hasAccess: false, coins: 50, cost: 50, adLeft: false })).toBe("points");
  });
  it("shows the paywall when ads are used up and points are too low", () => {
    expect(unlockPath({ hasAccess: false, coins: 49, cost: 50, adLeft: false })).toBe("paywall");
  });
  it("never shows an ad to a VIP or for an episode already unlocked", () => {
    expect(unlockPath({ hasAccess: true, coins: 0, cost: 50 })).toBe("open");
  });
});

describe("ad button destination", () => {
  it("opens WhatsApp for a WhatsApp ad", () => {
    expect(adCtaHref({ ctaType: "whatsapp", ctaTarget: "+225 07 00 00 00 00" })).toBe("https://wa.me/2250700000000");
    expect(normalizeWhatsapp("+33 6 12-34")).toBe("3361234");
  });
  it("opens the external page for a link ad and rejects unsafe links", () => {
    expect(adCtaHref({ ctaType: "url", ctaTarget: "https://example.com/promo" })).toBe("https://example.com/promo");
    expect(adCtaHref({ ctaType: "url", ctaTarget: "javascript:alert(1)" })).toBeNull();
    expect(adCtaHref({ ctaType: "whatsapp", ctaTarget: "abc" })).toBeNull();
  });
});

describe("when the \"watch the episode\" button appears on an ad", () => {
  it("waits for the duration the admin set on an image ad", () => {
    const image = { mediaType: "image" as const, displaySeconds: 8, ended: false, failed: false };
    expect(adWaitSeconds({ ...image, elapsed: 0 })).toBe(8);
    expect(adWaitSeconds({ ...image, elapsed: 7 })).toBe(1);
    expect(adWaitSeconds({ ...image, elapsed: 8 })).toBe(0);
  });
  it("waits for the end of a video ad, however long it has played", () => {
    const video = { mediaType: "video" as const, displaySeconds: 5 };
    expect(adWaitSeconds({ ...video, elapsed: 60, ended: false, failed: false })).toBeNull();
    expect(adWaitSeconds({ ...video, elapsed: 60, ended: true, failed: false })).toBe(0);
  });
  it("does not trap the viewer behind a video that cannot play", () => {
    expect(adWaitSeconds({ mediaType: "video", displaySeconds: 5, elapsed: 5, ended: false, failed: true })).toBe(0);
  });
});

describe("automatic clean screen on a video ad", () => {
  it("activates at the exact second configured by the admin", () => {
    const video = { mediaType: "video" as const, cleanSeconds: 5, ended: false, failed: false };
    expect(shouldAutoCleanAd({ ...video, currentTime: 4.9 })).toBe(false);
    expect(shouldAutoCleanAd({ ...video, currentTime: 5 })).toBe(true);
  });
  it("keeps activation manual when the admin sets 0", () => {
    expect(shouldAutoCleanAd({ mediaType: "video", cleanSeconds: 0, currentTime: 30, ended: false, failed: false })).toBe(false);
  });
  it("never stays clean after the video ends or fails", () => {
    expect(shouldAutoCleanAd({ mediaType: "video", cleanSeconds: 5, currentTime: 30, ended: true, failed: false })).toBe(false);
    expect(shouldAutoCleanAd({ mediaType: "video", cleanSeconds: 5, currentTime: 30, ended: false, failed: true })).toBe(false);
  });
});

describe("clean-screen double tap", () => {
  it("rewinds 10 s on the left half and forwards 10 s on the right half", () => {
    expect(doubleTapSeekSeconds(50, 360)).toBe(-10);
    expect(doubleTapSeekSeconds(300, 360)).toBe(10);
  });
  it("never seeks before the start or past the end", () => {
    expect(seekTarget(4, -10, 120)).toBe(0);
    expect(seekTarget(115, 10, 120)).toBe(120);
    expect(seekTarget(30, 10, 120)).toBe(40);
  });
});

describe("player swipe between episodes", () => {
  it("plays the next episode on a swipe from bottom to top", () => {
    expect(swipeEpisodeStep(4, -140)).toBe(1);
  });
  it("plays the previous episode on a swipe from top to bottom", () => {
    expect(swipeEpisodeStep(-6, 140)).toBe(-1);
  });
  it("ignores short or sideways movements", () => {
    expect(swipeEpisodeStep(0, -20)).toBe(0);
    expect(swipeEpisodeStep(200, -90)).toBe(0);
  });
});

describe("automatic clean screen delay", () => {
  it("uses the number of seconds set by the admin", () => {
    expect(autoCleanDelayMs(5)).toBe(5000);
    expect(autoCleanDelayMs(30)).toBe(30000);
  });
  it("never hides the interface when the admin sets 0", () => {
    expect(autoCleanDelayMs(0)).toBeNull();
    expect(autoCleanDelayMs(undefined)).toBeNull();
  });
});

describe("per-series unlock limits", () => {
  it("defaults to 5 by ads plus 5 by points when nothing is configured", async () => {
    const { unlockLimitsLeft, DEFAULT_SERIES_UNLOCK_LIMIT } = await import("@/lib/ad-rules");
    expect(DEFAULT_SERIES_UNLOCK_LIMIT).toBe(5);
    expect(unlockLimitsLeft({ pointsLimit: 5, adLimit: 5, pointsUsed: 4, adUsed: 4 })).toEqual({ points: true, ad: true });
    expect(unlockLimitsLeft({ pointsLimit: 5, adLimit: 5, pointsUsed: 5, adUsed: 4 })).toEqual({ points: false, ad: true });
  });
  it("uses an ad once the points limit of the series is reached, even with enough points", () => {
    expect(unlockPath({ hasAccess: false, coins: 500, cost: 50, pointsLeft: false, adLeft: true })).toBe("ad");
  });
  it("offers only VIP once both limits are reached", () => {
    expect(unlockPath({ hasAccess: false, coins: 500, cost: 50, pointsLeft: false, adLeft: false })).toBe("vip");
  });
  it("lowered limit below what was used still blocks new unlocks but already unlocked episodes open", () => {
    
    expect(unlockLimitsLeft({ pointsLimit: 2, adLimit: 2, pointsUsed: 4, adUsed: 3 })).toEqual({ points: false, ad: false });
    expect(unlockPath({ hasAccess: true, coins: 0, cost: 50, pointsLeft: false, adLeft: false })).toBe("open");
  });
});
