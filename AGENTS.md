<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- `/admin` and the `/succès-*` routes are never linked from public UI; reach them only by URL. Why: owner wants a hidden console and secret payment callbacks.
- Admin rights live in `public.user_roles` (checked with `has_role`); the first signed-in user may claim admin via `claim_first_admin()`. Why: avoid hardcoded credentials.
- All APIShort calls go through `src/lib/apishort.server.ts` (X-API-Key + api_key); key = admin's local key if sent, else `APISHORT_KEY` secret. Why: one client, no key in code.
- The 23-provider route registry is `src/lib/apishort-registry.json`; endpoint choice is derived from it in `src/lib/apishort.ts`. Why: keep routes data-driven.
- VIP is scoped: Afro Drama plan unlocks series whose category contains "Afro"; General plan unlocks the rest (`hasVipAccess`). Why: two catalogues, four plans.
- Uploaded media goes to the private `media` bucket, served via long-lived signed URLs (public buckets are blocked in this workspace).
- Plan crediting, referral rewards and episode debits run only in SECURITY DEFINER SQL functions (`grant_plan`, `apply_referral`, `unlock_episode`); profiles' coins/VIP columns are not client-writable.

- Catalogue, search, detail and episode server functions use authenticated Cloud clients and published/source-enabled reads, never APIShort. Why: the whole catalogue now requires sign-in without consuming provider quota.
- APIShort health is persisted from explicit admin requests only; missing provider quota/reset fields stay unknown. Why: status views must not consume calls or fabricate balances.
- APIShort imports save, via atomic `import_apishort_series`, only episodes with an http(s) video; announced counts are ignored; refuse when none is playable or fewer than the saved copy. Why: partial answers must import without emptying or shrinking a series.
- Admin APIShort browsing is one card per listing endpoint, fields and URL derived from the registry (`listingEndpointKeys`, `endpointFields`, `endpointUrlPath`). Why: each provider has its own routes and required parameters.

- All catalogue and admin pages live under the client-only authenticated layout; auth remains public. Why: browser sessions cannot be checked during SSR.
- Episode metadata comes from watch_episodes with locked video URLs redacted; unlock_episode atomically debits configured points and saves account entitlements. Why: browser storage never grants paid access.
- Global source switches do not overwrite individual publication flags. Why: re-enabling a source preserves series-specific decisions.
- PlanSuccess never credits VIP on navigation; grant_plan is restricted until verified payment integration exists. Why: a hidden URL is not payment proof.
- Media uploads share uploadMedia and remain in the private media bucket; downloads require the episode's own `episodes.download_enabled` flag plus episode access (`series.download_enabled` is no longer read). Why: the admin decides downloadability per episode.
- Shared visibility/payment URL rules stay in a browser-safe pure module. Why: server catalogue helpers must not import the browser Cloud client.
- A locked episode is opened through `requestUnlock` in `src/lib/app-store.tsx`, following `unlockPath` (`src/lib/ad-rules.ts`): access → play, free ad while the series ad limit allows and an ad is active, then automatic points debit, then paywall. Why: one path for clicks and auto-advance.
- Ads are chosen and credited only in SQL (`start_ad_unlock`, `complete_ad_unlock`): never the previous ad again when several are active, and a minimum viewing delay before the unlock. Why: the browser must not pick the ad or grant the episode.
- When the episode button appears on an ad is decided by `adWaitSeconds` (`src/lib/ad-rules.ts`): end of a video, `ads.display_seconds` for an image; `complete_ad_unlock` enforces the image delay. Why: the admin sets the image duration and the browser alone must not shorten it.
- Clean-screen gestures live in `src/lib/player-gestures.ts`; elements that stay visible in clean mode carry the `player-keep` class; clean mode starts from the eye button or after the idle delay `app_settings.auto_clean_seconds` (`autoCleanDelayMs`), a single tap or the eye leaves it, a double tap seeks, a vertical swipe changes episode (`swipeEpisodeStep`). Why: the owner wants the interface back on any tap and an admin-set idle delay.
- The payment dialog never links out to `payment_url`; it only expands the embedded page to full screen. Why: the owner wants payment to stay inside the app.
- The app name comes from `app_settings.app_name` via `useAppName()`; never hard-code a brand or provider name in UI text (`AppTitleSync` rewrites tab titles). Why: the admin renames the app and several providers feed the catalogue.
- This project was imported from github.com/badoo94/dramaville; schema lives in `drizzle/migrations/0000_dramaville_core_and_ads.sql`, and the import status in `.lovable/migrate-external-project/ledger.json`. Why: records and users of the original app are not imported yet.
- Meta Pixel/CAPI settings live in service-role-only `meta_settings` (admin tab "Pixels Set", `src/lib/meta.functions.ts`); `PlanSuccess` fires the configured event on landing via Pixel + CAPI sharing one eventID, value parsed from `plans.price_label` in XOF. Why: the access token never reaches the browser and Meta dedupes.
- Visit funnel: `recordVisit`/`linkVisitor` (`src/lib/visit-tracking.ts`, once per tab) feed `funnel_visits`; premium is marked by a trigger on paid `vip_subscriptions`; stats/archives are read only through admin-checked `funnel_*` SQL functions, scope `site` or `ref` (own invitation link). Why: anonymous visitors can write but never read analytics.
- VIP buttons inside the player/paywall open the pricing dialog over the paused player (`DramaOverlays`), never close the player or navigate to `/tarifs`. Why: closing the player rewinds history and lands on home.
- Home card badge shows `series.language` (full name, never an abbreviation) and falls back to the category; language is detected at import by `detectLanguage` (`src/lib/language-detect.ts`), editable by the admin, and the episode-1 preview (`apishortPreview`) saves nothing. Why: the admin checks the dub before importing.
