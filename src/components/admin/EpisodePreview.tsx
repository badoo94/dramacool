import { useEffect, useRef } from 'react';

/** Small player for the first episode, read straight from the provider (HLS or MP4). */
export function EpisodePreview({ url, title }: { url: string; title: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let destroy: (() => void) | undefined;
    let cancelled = false;
    if (/\.m3u8(\?|$)/i.test(url) && !video.canPlayType('application/vnd.apple.mpegurl')) {
      void import('hls.js').then(({ default: Hls }) => {
        if (cancelled || !Hls.isSupported()) return;
        const hls = new Hls();
        hls.loadSource(url);
        hls.attachMedia(video);
        destroy = () => hls.destroy();
      });
    } else video.src = url;
    return () => { cancelled = true; destroy?.(); };
  }, [url]);
  return <div className="space-y-1">
    <video ref={ref} controls autoPlay playsInline className="mx-auto aspect-[9/16] max-h-80 rounded-md bg-black" aria-label={`Aperçu — ${title}`} />
    <p className="text-center text-[11px] text-muted-foreground">{title} · écoutez la voix pour vérifier la langue</p>
  </div>;
}
