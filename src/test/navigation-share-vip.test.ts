import { describe, expect, it } from "vitest";
import { backDepth, backStep, historyPlan, pushTab } from "@/lib/nav-rules";
import { episodeShareUrl, parseShareTarget, shareTargets } from "@/lib/share";
import { vipReminders } from "@/lib/vip-reminder";
import { EPISODE_INTRO_MS, scrubSeconds, scrubTimecode } from "@/lib/player-gestures";
import { DEFAULT_COMMENTS_MAX, DEFAULT_COMMENTS_MIN, DEFAULT_LIKES_MAX, DEFAULT_LIKES_MIN, applyEpisodeDefaults, formatCount, parseSocial, parseSocialConfig } from "@/lib/episode-social";

const closed = { paywall: false, episodes: false, player: false, detail: false };
const SERIES = "11111111-2222-3333-4444-555555555555";

describe("device back button", () => {
  it("returns to the previous tab instead of leaving the app", () => {
    expect(backStep({ ...closed, tabHistory: 2 })).toBe("tab");
    expect(pushTab(["home"], "ranking", "profile")).toEqual(["home", "ranking"]);
    expect(pushTab(["home"], "ranking", "ranking")).toEqual(["home"]);
  });
  it("closes the open window before changing tab", () => {
    expect(backStep({ ...closed, player: true, tabHistory: 2 })).toBe("player");
    expect(backStep({ ...closed, player: true, paywall: true, tabHistory: 0 })).toBe("paywall");
  });
  it("asks for confirmation only on the last back press", () => {
    expect(backStep({ ...closed, tabHistory: 0 })).toBe("exit");
  });
});

describe("episode share link", () => {
  it("lands on the episode and carries the sharer's invitation code", () => {
    const url = episodeShareUrl("https://app.example", SERIES, 7, "AB12CD34");
    expect(url).toBe(`https://app.example/?serie=${SERIES}&ep=7&ref=AB12CD34`);
    const parsed = new URL(url).searchParams;
    expect(parseShareTarget({ serie: parsed.get("serie"), ep: parsed.get("ep") })).toEqual({ seriesId: SERIES, episodeIndex: 6 });
  });
  it("ignores a link that names no valid series", () => {
    expect(parseShareTarget({ serie: "x", ep: "2" })).toBeNull();
  });
  it("offers social networks that receive the link", () => {
    const targets = shareTargets("https://app.example/?ep=1", "Regarde");
    expect(targets.map((t) => t.id)).toEqual(["whatsapp", "facebook", "telegram", "x"]);
    expect(targets.every((t) => t.href.includes(encodeURIComponent("https://app.example/?ep=1")))).toBe(true);
  });
});

describe("VIP expiry reminder", () => {
  const now = Date.parse("2026-12-04T10:00:00Z");
  const inHours = (h: number) => new Date(now + h * 3_600_000).toISOString();
  it("starts two days before the subscription ends", () => {
    expect(vipReminders({ afroUntil: inHours(48), generalUntil: null }, now)).toHaveLength(1);
    expect(vipReminders({ afroUntil: inHours(49), generalUntil: null }, now)).toHaveLength(0);
  });
  it("stops once the subscription has ended", () => {
    expect(vipReminders({ afroUntil: inHours(-1), generalUntil: inHours(5) }, now).map((r) => r.scope)).toEqual(["general"]);
  });
});

describe("player progress bar and episode intro", () => {
  it("shows the episode cover for 5 seconds", () => {
    expect(EPISODE_INTRO_MS).toBe(5000);
  });
  it("computes, to the frame, where the video will jump when the finger is lifted", () => {
    expect(scrubSeconds(100, 100, 200, 120)).toBe(0);
    expect(scrubSeconds(200, 100, 200, 120)).toBe(60);
    expect(scrubSeconds(201, 100, 200, 120)).toBeCloseTo(60.6, 5);
    expect(scrubSeconds(999, 100, 200, 120)).toBe(120);
  });
  it("shows minutes, seconds and frame under the finger", () => {
    expect(scrubTimecode(134.6)).toBe("02:14:18");
    expect(scrubTimecode(scrubSeconds(201, 100, 200, 120))).toBe("01:00:18");
    expect(scrubTimecode(0)).toBe("00:00:00");
  });
});

describe("episode likes and messages", () => {
  it("adds users' likes to the admin's starting count and keeps messages", () => {
    const social = parseSocial({ likes: 1203, liked: true, comments: [{ id: "a", author: "Awa", body: "Top", mine: false }, { nope: 1 }] });
    expect(social).toEqual({ likes: 1203, liked: true, comments: [{ id: "a", author: "Awa", body: "Top", mine: false }] });
    expect(formatCount(1203)).toBe("1,2 k");
    expect(formatCount(950)).toBe("950");
  });
});

describe("default likes and messages of an episode the admin has not set up", () => {
  const empty = { likes: 0, liked: false, comments: [] };
  const unset = parseSocialConfig({ base_likes: 0, default_comments: 0 });
  it("gives each episode its own stable amounts", () => {
    const a = applyEpisodeDefaults("episode-a", empty, unset);
    const b = applyEpisodeDefaults("episode-b", empty, unset);
    expect(applyEpisodeDefaults("episode-a", empty, unset)).toEqual(a);
    expect(a.likes).not.toBe(b.likes);
    for (const s of [a, b]) {
      expect(s.likes).toBeGreaterThanOrEqual(DEFAULT_LIKES_MIN);
      expect(s.likes).toBeLessThanOrEqual(DEFAULT_LIKES_MAX);
      expect(s.comments.length).toBeGreaterThanOrEqual(DEFAULT_COMMENTS_MIN);
      expect(s.comments.length).toBeLessThanOrEqual(DEFAULT_COMMENTS_MAX);
      expect(new Set(s.comments.map((c) => c.body)).size).toBe(s.comments.length);
    }
  });
  it("adds users' likes and messages on top of the defaults", () => {
    const base = applyEpisodeDefaults("episode-a", empty, unset);
    const mine = { id: "u1", author: "Moi", body: "Super", mine: true };
    const withUser = applyEpisodeDefaults("episode-a", { likes: 2, liked: true, comments: [mine] }, unset);
    expect(withUser.likes).toBe(base.likes + 2);
    expect(withUser.comments[0]).toEqual(mine);
    expect(withUser.comments).toHaveLength(base.comments.length + 1);
  });
  it("keeps the admin's own likes and messages untouched", () => {
    const set = { likes: 500, liked: false, comments: [{ id: "d", author: "Camille", body: "Top", mine: false }] };
    expect(applyEpisodeDefaults("episode-a", set, parseSocialConfig({ base_likes: 500, default_comments: 1 }))).toEqual(set);
    const likesOnly = applyEpisodeDefaults("episode-a", { ...set, comments: [] }, parseSocialConfig({ base_likes: 500, default_comments: 0 }));
    expect(likesOnly.likes).toBe(500);
    expect(likesOnly.comments.length).toBeGreaterThanOrEqual(DEFAULT_COMMENTS_MIN);
  });
});

describe("device back button history", () => {
  const closed = { paywall: false, episodes: false, player: false, detail: false, tabHistory: 0 };
  it("counts one back press per open window and per earlier tab", () => {
    expect(backDepth(closed)).toBe(0);
    expect(backDepth({ ...closed, player: true, paywall: true, tabHistory: 2 })).toBe(4);
  });
  it("always keeps one guard entry so the last back press asks before leaving", () => {
    expect(historyPlan(0, 0)).toEqual({ push: 1, back: 0 });
    expect(historyPlan(1, 0)).toEqual({ push: 0, back: 0 });
    expect(historyPlan(1, 2)).toEqual({ push: 2, back: 0 });
    expect(historyPlan(3, 0)).toEqual({ push: 0, back: 2 });
  });
});

import { commentsDisabled as _cd } from "@/lib/episode-social";
import { describe as _d, expect as _e, it as _i } from "vitest";
_d("comments toggle", () => {
  _i("hides comments only when the admin turned them off", () => {
    _e(_cd({ comments_enabled: false })).toBe(true);
    _e(_cd({ comments_enabled: true })).toBe(false);
    _e(_cd(null)).toBe(false);
  });
});
