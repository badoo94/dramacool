import { useEffect, useRef, useState } from "react";
import { Crown, ExternalLink, Maximize2, MessageCircle, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useQuery } from "@tanstack/react-query";
import { adCtaHref, adWaitSeconds, shouldAutoCleanAd, type AdCreative } from "@/lib/ad-rules";
import { settingsQuery } from "@/lib/settings";

interface Props {
  ad: AdCreative;
  episodeNumber: number;
  busy: boolean;
  onContinue: () => void;
  onVip: () => void;
  onCleanChange: (clean: boolean) => void;
}

/** Ad shown before a locked episode: the media fills the popup, texts and buttons sit on top of it. */
export function AdUnlockView({ ad, episodeNumber, busy, onContinue, onVip, onCleanChange }: Props) {
  const isVideo = ad.mediaType === "video";
  const [elapsed, setElapsed] = useState(0);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [clean, setClean] = useState(false);
  const [replayEnded, setReplayEnded] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Browsers may refuse sound without a tap: fall back to a muted start.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.play().catch(() => {
      v.muted = true;
      v.play().catch(() => setFailed(true));
    });
  }, []);

  function setCleanMode(value: boolean) {
    setClean(value);
    onCleanChange(value);
  }

  function finishVideo() {
    setEnded(true);
    setReplayEnded(true);
    setCleanMode(false);
  }

  function failVideo() {
    setFailed(true);
    setCleanMode(false);
  }

  function replay() {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = 0;
    setEnded(false);
    setReplayEnded(false);
    setCleanMode(false);
    void v.play().catch(() => {
      v.muted = true;
      void v.play().catch(() => failVideo());
    });
  }

  const wait = adWaitSeconds({ mediaType: ad.mediaType, displaySeconds: ad.displaySeconds, elapsed, ended, failed });
  const href = adCtaHref(ad);
  const price = useQuery(settingsQuery).data?.vip_price_label.trim() ?? "";
  const vipButton = (
    <Button
      variant="ghost"
      type="button"
      onClick={onVip}
      className="flex h-auto w-full items-center justify-center gap-2 rounded-full bg-vip py-3 text-sm font-extrabold text-vip-foreground shadow-lg shadow-vip/25"
    >
      <Crown className="h-4 w-4" />
      S'abonner au VIP
    </Button>
  );

  return (
    <div className="relative h-full w-full bg-background">
      {isVideo ? (
        <video
          ref={videoRef}
          src={ad.mediaUrl}
          playsInline
          controls={false}
          onEnded={finishVideo}
          onError={failVideo}
          onTimeUpdate={(event) => {
            if (shouldAutoCleanAd({ mediaType: ad.mediaType, cleanSeconds: ad.cleanSeconds, currentTime: event.currentTarget.currentTime, ended, failed })) {
              setCleanMode(true);
            }
          }}
          aria-label={ad.title || "Vidéo publicitaire"}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <img src={ad.mediaUrl} alt={ad.title || "Publicité"} className="absolute inset-0 h-full w-full object-cover" />
      )}

      {isVideo && replayEnded && !clean && (
        <Button
          variant="ghost"
          type="button"
          onClick={replay}
          className="absolute left-1/2 top-1/2 z-10 flex h-auto -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-background/70 px-5 py-3 text-sm font-extrabold text-foreground backdrop-blur-sm"
        >
          <RotateCcw className="h-4 w-4" />
          Revoir
        </Button>
      )}

      {!clean && (
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-linear-to-b from-background/85 to-transparent px-4 pb-10 pr-14 pt-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Publicité</p>
          {ad.title && <h3 className="mt-0.5 text-sm font-extrabold text-foreground">{ad.title}</h3>}
          {isVideo && (
            <Button
              variant="ghost"
              type="button"
              aria-pressed={clean}
              onClick={() => setCleanMode(true)}
              className="pointer-events-auto mt-2 flex h-auto items-center gap-1.5 rounded-full bg-background/60 px-3 py-1.5 text-[11px] font-extrabold text-foreground backdrop-blur-sm"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Agrandir la pub
            </Button>
          )}
        </div>
      )}

      {clean ? (
        <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-background/80 to-transparent px-4 pb-5 pt-16">
          {vipButton}
        </div>
      ) : (
        <div className="absolute inset-x-0 bottom-0 space-y-2 bg-linear-to-t from-background/95 via-background/75 to-transparent px-4 pb-4 pt-14">
          {wait === 0 ? (
            <>
              {href && (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-primary py-3 text-xs font-extrabold text-primary-foreground shadow-lg shadow-primary/30"
                >
                  {ad.ctaType === "whatsapp" ? <MessageCircle className="h-4 w-4" /> : <ExternalLink className="h-4 w-4" />}
                  {ad.ctaLabel || (ad.ctaType === "whatsapp" ? "Contacter sur WhatsApp" : "En savoir plus")}
                </a>
              )}
              <Button
                variant="ghost"
                type="button"
                disabled={busy}
                onClick={onContinue}
                className="flex w-full items-center justify-center gap-2 rounded-full border border-border bg-surface-elevated py-3 text-xs font-extrabold text-foreground disabled:opacity-60"
              >
                <Play className="h-4 w-4 fill-current" />
                {busy ? "Ouverture…" : `Regarder l'épisode ${episodeNumber}`}
              </Button>
              <div className="flex items-center gap-2 rounded-2xl border border-vip/40 bg-background/70 p-2 backdrop-blur-sm">
                <p className="min-w-0 flex-1 text-[11px] leading-snug text-foreground">
                  Supprimez la publicité en passant au plan VIP.
                  {price && <span className="block font-extrabold text-vip">{price}</span>}
                </p>
                <Button variant="ghost" type="button" onClick={onVip} className="flex shrink-0 items-center gap-1.5 rounded-full bg-vip px-3 py-2 text-[11px] font-extrabold text-vip-foreground">
                  <Crown className="h-3.5 w-3.5" />
                  S'abonner au VIP
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-2xl border border-vip/50 bg-background/75 p-4 text-center backdrop-blur-sm">
                <Crown className="h-7 w-7 text-vip" />
                <p className="text-sm font-bold leading-snug text-foreground">Supprimez la publicité en passant au plan VIP.</p>
                {price && <p className="text-base font-extrabold text-vip">{price}</p>}
                {vipButton}
              </div>
              <p role="status" className="text-center text-[11px] font-semibold text-muted-foreground">
                {wait === null ? `L'épisode ${episodeNumber} s'ouvre à la fin de la vidéo` : `Épisode ${episodeNumber} disponible dans ${wait} s`}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
