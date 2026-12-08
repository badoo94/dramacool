import { Copy, Share2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { shareTargets } from "@/lib/share";

/** Share window of the player: the episode link (with the invitation code) to copy, and the networks to post it on. */
export function ShareSheet({ url, text, onClose }: { url: string; text: string; onClose: () => void }) {
  const targets = shareTargets(url, text);
  const canNative = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Lien copié");
    } catch {
      toast.error("Copie impossible : sélectionnez le lien à la main.");
    }
  }

  return (
    <div data-no-swipe role="dialog" aria-label="Partager l'épisode" className="absolute inset-x-0 bottom-0 z-30 rounded-t-2xl border-t border-border bg-surface p-4 shadow-2xl">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold text-foreground">Partager cet épisode</h3>
        <Button variant="ghost" size="icon" type="button" onClick={onClose} aria-label="Fermer le partage" className="h-8 w-8 text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" />
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">Ce lien ouvre l'épisode et contient votre code d'invitation.</p>
      <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <input readOnly value={url} aria-label="Lien de l'épisode" onFocus={(e) => e.currentTarget.select()} className="h-10 min-w-0 rounded-full border border-border bg-surface-elevated px-3.5 text-xs text-foreground select-text" />
        <Button type="button" onClick={() => void copy()} className="h-10 shrink-0 rounded-full px-4 text-xs font-extrabold">
          <Copy className="h-4 w-4" /> Copier
        </Button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {targets.map((t) => (
          <a key={t.id} href={t.href} target="_blank" rel="noopener noreferrer" className="flex h-10 items-center justify-center rounded-full border border-border bg-surface-elevated text-xs font-bold text-foreground hover:border-primary/60">
            {t.label}
          </a>
        ))}
      </div>
      {canNative && (
        <Button variant="ghost" type="button" onClick={() => void navigator.share({ title: text, text, url }).catch(() => {})} className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-full border border-border bg-surface-elevated text-xs font-bold text-foreground">
          <Share2 className="h-4 w-4" /> Autres applications
        </Button>
      )}
    </div>
  );
}
