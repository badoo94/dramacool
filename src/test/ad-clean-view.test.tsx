import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AdUnlockView } from "@/components/dramabox/AdUnlockView";
import type { AdCreative } from "@/lib/ad-rules";

vi.mock("@/lib/settings", () => ({
  settingsQuery: { queryKey: ["ad-test-settings"], queryFn: async () => ({ vip_price_label: "" }), enabled: false },
}));

const ad: AdCreative = {
  viewId: "view-1",
  adId: "ad-1",
  title: "Publicité d'essai",
  mediaType: "video",
  mediaUrl: "https://example.com/ad.mp4",
  ctaLabel: "Découvrir",
  ctaType: "url",
  ctaTarget: "https://example.com",
  displaySeconds: 5,
  cleanSeconds: 4,
};

function renderAd(onCleanChange = vi.fn()) {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <AdUnlockView ad={ad} episodeNumber={6} busy={false} onContinue={vi.fn()} onVip={vi.fn()} onCleanChange={onCleanChange} />
    </QueryClientProvider>,
  );
  return onCleanChange;
}

beforeAll(() => {
  Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: vi.fn().mockResolvedValue(undefined) });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("clean-screen ad player", () => {
  it("leaves only the VIP button after Agrandir la pub and restores the interface at the end", () => {
    vi.useFakeTimers();
    const onCleanChange = renderAd();
    fireEvent.click(screen.getByRole("button", { name: "Agrandir la pub" }));
    expect(onCleanChange).toHaveBeenLastCalledWith(true);
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["S'abonner au VIP"]);
    expect(screen.queryByText("Publicité d'essai")).toBeNull();

    act(() => { vi.advanceTimersByTime(5000); });
    fireEvent.ended(screen.getByLabelText("Publicité d'essai"));
    expect(onCleanChange).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("button", { name: "Regarder l'épisode 6" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Agrandir la pub" })).toBeTruthy();
  });

  it("activates clean mode at the admin-set video second", () => {
    const onCleanChange = renderAd();
    const video = screen.getByLabelText("Publicité d'essai");
    Object.defineProperty(video, "currentTime", { configurable: true, value: 4 });
    fireEvent.timeUpdate(video);
    expect(onCleanChange).toHaveBeenLastCalledWith(true);
    expect(screen.queryByRole("button", { name: "Agrandir la pub" })).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
