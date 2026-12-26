import { Button } from "@/components/ui/button";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { COMMENT_MAX_LENGTH, episodeSocialQuery, formatCount } from "@/lib/episode-social";
import { episodeShareUrl } from "@/lib/share";
import { ShareSheet } from "./ShareSheet";
import { ProgressScrubber } from "./ProgressScrubber";
import {
  Download,
  Eye,
  EyeOff,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  ListVideo,
  Lock,
  Maximize,
  MessageCircle,
  Pause,
  Play,
  Send,
  Share2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { getPlayableEpisode, prefetchNextEpisodes } from "@/lib/video-refresh.functions";
import { reachedPercent } from "@/lib/refresh-strategy";
import { getDramaEpisodes, getDownloadUrl } from "@/lib/dramabox.functions";
import type { DramaItem } from "@/lib/dramabox.types";
import { useAppStore } from "@/lib/app-store";
import { flattenSeasons, seriesStructureQuery } from "@/lib/series";
import { useAppName } from "@/lib/app-name";
import { DOUBLE_TAP_MS, EPISODE_INTRO_MS, autoCleanDelayMs, doubleTapSeekSeconds, seekTarget, swipeEpisodeStep } from "@/lib/player-gestures";
import { settingsQuery } from "@/lib/settings";

interface DramaPlayerCoreProps {
  drama: DramaItem;
  initialEpisodeIndex?: number;
  onBack?: () => void;
  isActive?: boolean;
}

type Quality = "540p" | "720p" | "1080p";
const SPEEDS = [1, 1.25, 1.5, 2] as const;

function isHls(url: string): boolean {
  return /\.m3u8(\?|$)/i.test(url);
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function DramaPlayerCore({
  drama,
  initialEpisodeIndex = 0,
  onBack,
  isActive = true,
}: DramaPlayerCoreProps) {
  const {
    state,
    toggleFavorite,
    recordProgress,
    openEpisodeDrawer,
    openPaywall,
    canWatch,
  } = useAppStore();

  const appName = useAppName();
  const { profile } = useAuth();
  const qc = useQueryClient();
  const [shareOpen, setShareOpen] = useState(false);
  const [intro, setIntro] = useState(false);
  // Clean screen: entered with the eye button or automatically after the admin-set idle delay.
  // A tap (or the eye) brings the interface back; a double tap seeks without leaving it.
  const [clean, setClean] = useState(false);
  const settings = useQuery(settingsQuery);
  const idleDelayMs = autoCleanDelayMs(settings.data?.auto_clean_seconds);
  const idleTimer = useRef<number | null>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const playWhenReady = useRef(false);
  const [downloading, setDownloading] = useState(false);
  const [seekFlash, setSeekFlash] = useState<{ delta: number; id: number } | null>(null);
  const tapTimer = useRef<number | null>(null);
  const flashTimer = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [epIndex, setEpIndex] = useState(initialEpisodeIndex);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [quality, setQuality] = useState<Quality>("720p");
  const [speedIdx, setSpeedIdx] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentInput, setCommentInput] = useState("");

  useEffect(() => {
    setEpIndex(initialEpisodeIndex);
    setCountdown(null);
  }, [drama.bookId, initialEpisodeIndex]);

  const seriesQuery = useQuery({
    ...seriesStructureQuery(drama.seriesId ?? ""),
    enabled: !!drama.seriesId,
  });
  const episodesQuery = useQuery({
    enabled: !drama.seriesId,
    queryKey: ["dramabox-episodes", drama.bookId, state.customApiKey],
    queryFn: () =>
      getDramaEpisodes({
        data: {
          bookId: drama.bookId,
          ...(state.customApiKey ? { apiKey: state.customApiKey } : {}),
        },
      }),
    staleTime: 5 * 60 * 1000,
  });

  const episodes = drama.seriesId
    ? flattenSeasons(seriesQuery.data ?? [])
    : (episodesQuery.data?.episodes ?? []);
  const freeAt = (idx: number) => (drama.seriesId ? (episodes[idx]?.isFree ?? false) : undefined);
  const currentEpisode = episodes[epIndex] ?? episodes[0];
  const totalCount = episodes.length || drama.chapterCount;
  const unlocked = canWatch(drama, epIndex, freeAt(epIndex));

  const resolveVideo = useServerFn(getPlayableEpisode);
  const prefetchNext = useServerFn(prefetchNextEpisodes);
  // Episode whose link the player could not read: asked again once, with a forced renewal.
  const [forcedEpisode, setForcedEpisode] = useState<string | null>(null);
  const playableId = currentEpisode?.chapterId;
  const playback = useQuery({
    queryKey: ["playable-episode", playableId, forcedEpisode === playableId],
    enabled: !!drama.seriesId && !!playableId && unlocked && isActive,
    queryFn: () => resolveVideo({ data: { episodeId: playableId!, force: forcedEpisode === playableId } }),
    staleTime: 0, retry: false, refetchOnWindowFocus: false,
  });
  // Episode-by-episode providers: once the viewer has watched the share of the episode set by the admin,
  // the following episodes that have no link yet are loaded. Sent once per episode.
  const advancedFor = useRef<string | null>(null);
  const loadAheadAt = (current: number, total: number) => {
    const percent = playback.data?.advanceAt;
    if (percent == null || !playableId || advancedFor.current === playableId || !reachedPercent(current, total, percent)) return;
    advancedFor.current = playableId;
    void prefetchNext({ data: { episodeId: playableId } }).catch(() => undefined);
  };
  const reportUnreadableRef = useRef<() => void>(() => undefined);
  const reportUnreadable = () => { if (drama.seriesId && playableId && forcedEpisode !== playableId) setForcedEpisode(playableId); };
  reportUnreadableRef.current = reportUnreadable;
  const storedVideoUrl = currentEpisode
    ? quality === "1080p" && currentEpisode.videoUrl1080
      ? currentEpisode.videoUrl1080
      : quality === "540p" && currentEpisode.videoUrl540
        ? currentEpisode.videoUrl540
        : currentEpisode.videoUrl720 || currentEpisode.videoUrl
    : "";

  const activeVideoUrl = drama.seriesId ? (playback.isFetching ? "" : playback.data?.url ?? storedVideoUrl) : storedVideoUrl;
  useEffect(() => { if (playback.data?.warning) toast.error(playback.data.warning); }, [playback.data]);

  const speed = SPEEDS[speedIdx] ?? 1;

  // Likes and messages of the episode: the admin's defaults plus what users added, all from the database.
  const episodeId = drama.seriesId ? (currentEpisode?.chapterId ?? "") : "";
  const social = useQuery({ ...episodeSocialQuery(episodeId), enabled: !!episodeId });
  const comments = social.data?.comments ?? [];
  const commentsOn = social.data?.commentsEnabled !== false;
  const isLiked = social.data?.liked ?? false;

  // The episode's cover announces it for a few seconds, then the video starts.
  const introKey = unlocked && isActive && activeVideoUrl ? `${drama.bookId}:${epIndex}` : null;
  useEffect(() => {
    if (!introKey) { setIntro(false); return; }
    setIntro(true);
    const timer = window.setTimeout(() => {
      setIntro(false);
      videoRef.current?.play().catch(() => setIsPlaying(false));
    }, EPISODE_INTRO_MS);
    return () => window.clearTimeout(timer);
  }, [introKey]);

  // HLS (.m3u8) streams: native on Safari, hls.js elsewhere (loaded only in the browser).
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !unlocked || !isHls(activeVideoUrl)) return;
    if (v.canPlayType("application/vnd.apple.mpegurl")) {
      v.src = activeVideoUrl;
      return;
    }
    let destroyed = false;
    let hls: { destroy: () => void } | null = null;
    void import("hls.js").then(({ default: Hls }) => {
      if (destroyed || !Hls.isSupported()) return;
      const inst = new Hls();
      inst.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal && data.type === Hls.ErrorTypes.NETWORK_ERROR) reportUnreadableRef.current(); });
      inst.loadSource(activeVideoUrl);
      inst.attachMedia(v);
      hls = inst;
    });
    return () => {
      destroyed = true;
      hls?.destroy();
    };
  }, [activeVideoUrl, unlocked]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.playbackRate = speed;
  }, [speed, activeVideoUrl]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (!isActive || !unlocked) {
      v.pause();
      setIsPlaying(false);
    }
  }, [isActive, unlocked]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      selectEpisode(epIndex + 1);
      return;
    }
    const timer = setTimeout(() => setCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => clearTimeout(timer);
  }, [countdown, epIndex]);

  // Opening the player on a locked episode asks for the unlock straight away (points, else ad).
  const askedFor = useRef<string | null>(null);
  const episodesReady = episodes.length > 0;
  useEffect(() => {
    if (!isActive || !episodesReady || unlocked) return;
    const key = `${drama.bookId}:${epIndex}`;
    if (askedFor.current === key) return;
    askedFor.current = key;
    openPaywall(drama, epIndex, () => setEpIndex(epIndex));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, episodesReady, unlocked, drama.bookId, epIndex]);

  function selectEpisode(targetIdx: number) {
    if (targetIdx < 0 || targetIdx >= totalCount) return;
    setCountdown(null);
    if (!canWatch(drama, targetIdx, freeAt(targetIdx))) {
      askedFor.current = `${drama.bookId}:${targetIdx}`;
      openPaywall(drama, targetIdx, () => { playWhenReady.current = true; setEpIndex(targetIdx); setCurrentTime(0); });
      return;
    }
    playWhenReady.current = true;
    setEpIndex(targetIdx);
    setCurrentTime(0);
  }

  function togglePlay() {
    if (!unlocked) {
      openPaywall(drama, epIndex, () => setEpIndex(epIndex));
      return;
    }
    const v = videoRef.current;
    if (!v || intro) return;
    if (v.paused) {
      v.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else {
      v.pause();
      setIsPlaying(false);
    }
  }

  // One tap: play/pause, or the interface back when the screen is clean. Two quick taps, clean screen or not: seek back (left half) or forward (right half).
  function handleSurfaceTap(e: React.MouseEvent<HTMLVideoElement>) {
    if (tapTimer.current === null) {
      tapTimer.current = window.setTimeout(() => {
        tapTimer.current = null;
        if (clean) setClean(false);
        else togglePlay();
      }, DOUBLE_TAP_MS);
      return;
    }
    window.clearTimeout(tapTimer.current);
    tapTimer.current = null;
    const rect = e.currentTarget.getBoundingClientRect();
    const delta = doubleTapSeekSeconds(e.clientX - rect.left, rect.width);
    const v = videoRef.current;
    if (!v) return;
    handleSeek(seekTarget(v.currentTime, delta, v.duration));
    setSeekFlash({ delta, id: Date.now() });
    if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setSeekFlash(null), 700);
  }

  function handleSeek(nextSec: number) {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = nextSec;
    setCurrentTime(nextSec);
  }

  function handleFullscreen() {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {
        toast("Mode plein écran non supporté sur ce navigateur.");
      });
    }
  }

  async function handleLike() {
    if (!episodeId) return;
    const { error } = await supabase.rpc("toggle_episode_like", { _episode_id: episodeId });
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["episode-social", episodeId] });
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = commentInput.trim().slice(0, COMMENT_MAX_LENGTH);
    if (!trimmed || !episodeId) return;
    const { error } = await supabase.rpc("add_episode_comment", { _episode_id: episodeId, _body: trimmed });
    if (error) { toast.error(error.message); return; }
    setCommentInput("");
    await qc.invalidateQueries({ queryKey: ["episode-social", episodeId] });
  }

  async function download() {
    if (!drama.seriesId) return;
    setDownloading(true);
    try {
      const {url, filename} = await getDownloadUrl({data:{seriesId:drama.seriesId,episodeIndex:epIndex}});
      const response = await fetch(url);
      if (!response.ok) throw new Error("Fichier indisponible");
      const blob = await response.blob();
      if (!blob.size) throw new Error("Fichier vide");
      const localUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = localUrl; anchor.download = filename; document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(localUrl), 60000);
      toast.success("Fichier transmis au navigateur");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Le fournisseur ne permet pas ce téléchargement"); }
    finally { setDownloading(false); }
  }
  // Automatic clean screen: no touch for the admin-set delay hides buttons and texts.
  const idleArmed = idleDelayMs !== null && !clean && unlocked && isActive && !commentsOpen && !shareOpen && !intro;
  function armIdle() {
    if (idleTimer.current !== null) window.clearTimeout(idleTimer.current);
    idleTimer.current = null;
    if (!idleArmed || idleDelayMs === null) return;
    idleTimer.current = window.setTimeout(() => setClean(true), idleDelayMs);
  }
  useEffect(() => {
    armIdle();
    return () => { if (idleTimer.current !== null) window.clearTimeout(idleTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idleArmed, idleDelayMs, epIndex]);
  useEffect(() => {
    if (!unlocked) setClean(false);
  }, [unlocked]);

  // Vertical swipe: up plays the next episode, down the previous one.
  function onSwipeStart(e: React.PointerEvent<HTMLDivElement>) {
    armIdle();
    suppressClick.current = false;
    const target = e.target as HTMLElement;
    swipeStart.current = target.closest("input, textarea, [data-no-swipe]") ? null : { x: e.clientX, y: e.clientY };
  }
  function onSwipeEnd(e: React.PointerEvent<HTMLDivElement>) {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start) return;
    const step = swipeEpisodeStep(e.clientX - start.x, e.clientY - start.y);
    if (step === 0) return;
    // A drag may end with a click: swallow it. The next press clears the flag.
    suppressClick.current = true;
    const target = epIndex + step;
    if (target < 0) { toast("C'est le premier épisode."); return; }
    if (target >= totalCount) { toast("C'est le dernier épisode."); return; }
    selectEpisode(target);
  }
  function onClickCapture(e: React.MouseEvent<HTMLDivElement>) {
    if (suppressClick.current) {
      suppressClick.current = false;
      e.stopPropagation();
      e.preventDefault();
    }
  }

  useEffect(() => () => {
    if (tapTimer.current !== null) window.clearTimeout(tapTimer.current);
    if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
  }, []);

  const isFav = state.favorites.some((f) => f.bookId === drama.bookId);

  return (
    <div
      ref={containerRef}
      onPointerDown={onSwipeStart}
      onPointerUp={onSwipeEnd}
      onPointerCancel={() => { swipeStart.current = null; }}
      onPointerMove={armIdle}
      onKeyDown={armIdle}
      onClickCapture={onClickCapture}
      className={`relative flex h-full w-full touch-pan-x flex-col justify-between overflow-hidden overscroll-contain bg-background select-none ${clean ? "player-clean" : ""}`}
    >
      {/* Video surface */}
      <div className="player-surface absolute inset-0 bg-background">
        {unlocked && activeVideoUrl ? (
          <video
            ref={videoRef}
            key={activeVideoUrl}
            src={isHls(activeVideoUrl) ? undefined : activeVideoUrl}
            poster={drama.coverUrl}
            playsInline
            muted={isMuted}
            onClick={handleSurfaceTap}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onError={reportUnreadable}
            onLoadedMetadata={(e) => {
              const dur = e.currentTarget.duration || 0;
              setDuration(dur);
              recordProgress(drama, epIndex, 0, dur);
            }}
            onTimeUpdate={(e) => {
              const ct = e.currentTarget.currentTime;
              const dur = e.currentTarget.duration || 0;
              setCurrentTime(ct);
              loadAheadAt(ct, dur);
              if (Math.floor(ct) % 5 === 0) {
                recordProgress(drama, epIndex, ct, dur);
              }
            }}
            onEnded={() => {
              setIsPlaying(false);
              if (epIndex + 1 < totalCount) setCountdown(3);
            }}
            className="h-full w-full object-cover cursor-pointer"
          />
        ) : (
          <img
            src={drama.coverUrl}
            alt={drama.bookName}
            className="h-full w-full object-cover opacity-50 blur-[2px]"
          />
        )}
        {unlocked && playback.isFetching && <div role="status" className="absolute inset-0 z-10 flex items-center justify-center bg-background/70 text-sm">Préparation de la vidéo…</div>}
        {intro && (
          <div role="status" aria-label={`Épisode ${epIndex + 1}`} className="absolute inset-0 z-10 flex items-end bg-background">
            <img src={drama.coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
            <div className="relative w-full bg-linear-to-t from-background via-background/75 to-transparent px-5 pb-44 pt-20">
              <p className="text-xs font-bold uppercase tracking-wide text-primary">À suivre</p>
              <p className="text-3xl font-extrabold text-foreground">Épisode {epIndex + 1}</p>
              <p className="line-clamp-1 text-sm text-muted-foreground">{drama.bookName}</p>
              <div className="mt-3 h-1 overflow-hidden rounded-full bg-foreground/20">
                <div className="h-full origin-left bg-primary" style={{ animation: `episode-intro ${EPISODE_INTRO_MS}ms linear forwards` }} />
              </div>
            </div>
          </div>
        )}
        <div className="player-shade pointer-events-none absolute inset-0 bg-gradient-to-b from-background/70 via-transparent to-background/95" />
      </div>

      {/* Clean screen: the eye stays visible and is the only way back to the full interface. */}
      {clean && (
        <Button variant="ghost" size="icon" type="button" aria-label="Quitter l'écran épuré" title="Quitter l'écran épuré" onClick={() => setClean(false)}
          className="player-keep absolute right-3 top-3 z-30 h-9 w-9 rounded-full bg-background/40 text-foreground opacity-70 backdrop-blur-sm hover:opacity-100">
          <Eye />
        </Button>
      )}
      {seekFlash && (
        <div key={seekFlash.id} role="status" className={`player-keep pointer-events-none absolute top-1/2 z-30 -translate-y-1/2 rounded-full bg-background/60 px-4 py-2 text-sm font-extrabold text-foreground backdrop-blur-sm ${seekFlash.delta < 0 ? "left-6" : "right-6"}`}>
          {seekFlash.delta < 0 ? `− ${-seekFlash.delta} s` : `+ ${seekFlash.delta} s`}
        </div>
      )}

      {/* Top bar */}
      <div className="relative z-20 flex items-center justify-between px-4 pt-3 pb-2">
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <Button variant="ghost"
              type="button"
              onClick={onBack}
              aria-label="Retour"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/40 ring-2 ring-background/60 hover:bg-primary/90 hover:text-primary-foreground"
            >
              <ChevronLeft className="h-7 w-7" />
            </Button>
          )}
          <span className="truncate text-sm font-bold text-foreground drop-shadow">
            Épisode {epIndex + 1}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="icon" title="Écran épuré · une tape : retrouver les boutons, deux tapes à gauche ou à droite : reculer ou avancer de 10 s" aria-label="Écran épuré" onClick={() => setClean(true)}><EyeOff /></Button>
          {currentEpisode?.downloadEnabled && <Button variant="ghost" size="icon" title={isHls(activeVideoUrl) ? "Ce flux vidéo ne propose pas de fichier téléchargeable" : "Télécharger cet épisode"} aria-label="Télécharger cet épisode" disabled={downloading || !unlocked || !activeVideoUrl || isHls(activeVideoUrl)} onClick={() => void download()}><Download /></Button>}
          <Button variant="ghost"
            type="button"
            onClick={() =>
              setQuality((q) => (q === "720p" ? "1080p" : q === "1080p" ? "540p" : "720p"))
            }
            className="rounded-md bg-background/60 border border-border px-2 py-1 text-[10px] font-bold text-foreground backdrop-blur-sm hover:bg-background/80"
          >
            {quality}
          </Button>
          <Button variant="ghost"
            type="button"
            onClick={() => setSpeedIdx((i) => (i + 1) % SPEEDS.length)}
            className="rounded-md bg-background/60 border border-border px-2 py-1 text-[10px] font-bold text-foreground backdrop-blur-sm hover:bg-background/80"
          >
            {speed}x
          </Button>
          <Button variant="ghost"
            type="button"
            onClick={handleFullscreen}
            aria-label="Plein écran"
            className="flex h-7 w-7 items-center justify-center rounded-md bg-background/60 border border-border text-foreground backdrop-blur-sm hover:bg-background/80"
          >
            <Maximize className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Center Play / Unlock overlay */}
      <div className="relative z-10 flex flex-1 items-center justify-center pointer-events-none">
        {!unlocked ? (
          <Button variant="ghost"
            type="button"
            onClick={() => openPaywall(drama, epIndex, () => setEpIndex(epIndex))}
            className="pointer-events-auto flex flex-col items-center gap-2 rounded-2xl bg-surface/90 border border-primary/40 px-6 py-4 text-center backdrop-blur-md shadow-2xl"
          >
            <Lock className="h-7 w-7 text-vip" />
            <span className="text-sm font-bold text-foreground">
              Épisode {epIndex + 1} verrouillé
            </span>
            <span className="rounded-full bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground">
              Débloquer maintenant
            </span>
          </Button>
        ) : !isPlaying && !intro ? (
          <Button variant="ghost"
            type="button"
            onClick={togglePlay}
            aria-label="Lire la vidéo"
            className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/90 text-primary-foreground shadow-xl shadow-primary/35 backdrop-blur-sm hover:scale-105 transition-transform"
          >
            <Play className="h-6 w-6 fill-current ml-0.5" />
          </Button>
        ) : null}
      </div>

      {/* Right vertical action stack */}
      <div className="absolute right-3 bottom-44 z-20 flex flex-col items-center gap-4">
        <Button variant="ghost"
          type="button"
          onClick={() => void handleLike()}
          aria-label={isLiked ? "Retirer mon j'aime" : "J'aime"}
          aria-pressed={isLiked}
          className="flex flex-col items-center gap-0.5 text-foreground"
        >
          <span
            className={`flex h-10 w-10 items-center justify-center rounded-full bg-background/55 backdrop-blur-sm ${
              isLiked ? "text-primary" : "text-foreground"
            }`}
          >
            <Heart className={`h-5 w-5 ${isLiked ? "fill-current" : ""}`} />
          </span>
          <span className="text-[10px] font-semibold">{formatCount(social.data?.likes ?? 0)}</span>
        </Button>

        {commentsOn && <Button variant="ghost"
          type="button"
          onClick={() => setCommentsOpen(true)}
          className="flex flex-col items-center gap-0.5 text-foreground"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-background/55 backdrop-blur-sm">
            <MessageCircle className="h-5 w-5" />
          </span>
          <span className="text-[10px] font-semibold">{comments.length}</span>
        </Button>}

        <Button variant="ghost"
          type="button"
          onClick={() => toggleFavorite(drama)}
          className="flex flex-col items-center gap-0.5 text-foreground"
        >
          <span
            className={`flex h-10 w-10 items-center justify-center rounded-full bg-background/55 backdrop-blur-sm ${
              isFav ? "text-vip" : "text-foreground"
            }`}
          >
            <Bookmark className={`h-5 w-5 ${isFav ? "fill-current" : ""}`} />
          </span>
          <span className="text-[10px] font-semibold">Favoris</span>
        </Button>

        <Button variant="ghost"
          type="button"
          onClick={() => setShareOpen(true)}
          className="flex flex-col items-center gap-0.5 text-foreground"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-background/55 backdrop-blur-sm">
            <Share2 className="h-5 w-5" />
          </span>
          <span className="text-[10px] font-semibold">Partager</span>
        </Button>

        <Button variant="ghost"
          type="button"
          onClick={() => openEpisodeDrawer(drama, epIndex, selectEpisode)}
          className="flex flex-col items-center gap-0.5 text-foreground"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/90 text-primary-foreground shadow">
            <ListVideo className="h-5 w-5" />
          </span>
          <span className="text-[10px] font-semibold">Épisodes</span>
        </Button>
      </div>

      {/* Bottom info & custom controls */}
      <div className="player-keep relative z-20 mt-auto space-y-2.5 px-4 pb-4">
        <div className="player-clean-hide pr-14">
          <h2 className="text-base font-extrabold text-foreground line-clamp-1 drop-shadow">
            {drama.bookName}
          </h2>
          <p className="text-xs text-muted-foreground line-clamp-1">
            {currentEpisode?.chapterName ?? `Épisode ${epIndex + 1}`} · {drama.tags.slice(0, 2).join(" · ")}
          </p>
        </div>

        {/* Auto-next countdown pill */}
        {countdown !== null && (
          <div className="player-clean-hide flex items-center justify-between rounded-full bg-surface/90 border border-border px-3.5 py-2 backdrop-blur-md">
            <div className="flex items-center gap-2.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-primary text-xs font-extrabold text-primary">
                {countdown}
              </span>
              <span className="text-xs font-semibold text-foreground">
                Épisode suivant dans {countdown}s
              </span>
            </div>
            <Button variant="ghost"
              type="button"
              onClick={() => setCountdown(null)}
              className="text-xs font-bold text-muted-foreground hover:text-foreground"
            >
              Annuler
            </Button>
          </div>
        )}

        {/* Progress bar & controls */}
        <div className="space-y-1.5">
          <div className="player-clean-hide flex items-center justify-between text-[11px] font-semibold text-foreground/90">
            <span>
              Épisode {epIndex + 1}/{totalCount}
            </span>
            <span className="tabular-nums text-muted-foreground">
              {formatTime(currentTime)} – {formatTime(duration || 167)}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <Button variant="ghost"
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? "Pause" : "Lecture"}
              className="player-clean-hide text-foreground hover:text-primary"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
            </Button>
            <ProgressScrubber current={currentTime} duration={duration} onSeek={handleSeek} />
            <Button variant="ghost"
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? "Activer le son" : "Couper le son"}
              className="player-clean-hide text-foreground hover:text-primary"
            >
              {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        {/* Quick episode strip */}
        <div className="player-clean-hide flex items-center gap-2 pt-0.5">
          {[epIndex + 1, epIndex + 2].map((nextIdx) => {
            if (nextIdx >= totalCount) return null;
            const nextUnlocked = canWatch(drama, nextIdx, freeAt(nextIdx));
            return (
              <Button variant="ghost"
                key={nextIdx}
                type="button"
                onClick={() => selectEpisode(nextIdx)}
                className="flex items-center gap-1.5 rounded-lg bg-surface-elevated/90 border border-border px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:border-primary/60"
              >
                <span>Ép {nextIdx + 1}</span>
                {!nextUnlocked && <Lock className="h-3 w-3 text-vip" />}
              </Button>
            );
          })}
          <Button variant="ghost"
            type="button"
            onClick={() => openEpisodeDrawer(drama, epIndex, selectEpisode)}
            className="ml-auto inline-flex items-center gap-1 rounded-lg bg-primary/20 border border-primary/40 px-3 py-1.5 text-[11px] font-bold text-primary hover:bg-primary/30"
          >
            Tout voir <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {shareOpen && (
        <ShareSheet
          url={drama.seriesId ? episodeShareUrl(window.location.origin, drama.seriesId, epIndex + 1, profile?.referral_code) : window.location.origin}
          text={`Regarde « ${drama.bookName} » (Épisode ${epIndex + 1}) sur ${appName}`}
          onClose={() => setShareOpen(false)}
        />
      )}

      {/* Comments overlay sheet */}
      {commentsOpen && commentsOn && (
        <div data-no-swipe className="absolute inset-x-0 bottom-0 z-30 flex max-h-[65%] flex-col rounded-t-2xl border-t border-border bg-surface p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-foreground">
              Commentaires ({comments.length})
            </h3>
            <Button variant="ghost"
              type="button"
              onClick={() => setCommentsOpen(false)}
              aria-label="Fermer les commentaires"
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
            {comments.map((c) => (
              <div key={c.id} className="rounded-xl bg-surface-elevated p-2.5">
                <p className="text-[11px] font-bold text-primary">{c.author}</p>
                <p className="mt-0.5 text-xs text-foreground">{c.body}</p>
              </div>
            ))}
          </div>
          <form onSubmit={handleAddComment} className="mt-3 flex items-center gap-2">
            <input
              type="text"
              value={commentInput}
              onChange={(e) => setCommentInput(e.target.value)}
              placeholder="Ajouter un commentaire..."
              className="h-9 flex-1 rounded-full bg-surface-elevated border border-border px-3.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
            <Button variant="ghost"
              type="submit"
              aria-label="Envoyer"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground"
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}