import { supabase } from "@/integrations/supabase/client";
import { visitSource } from "./funnel-rules";

const VISITOR_KEY = "funnel_visitor_id";
const TAB_KEY = "funnel_visit_recorded";

function visitorId(): string {
  let id = window.localStorage.getItem(VISITOR_KEY);
  if (!id) { id = crypto.randomUUID(); window.localStorage.setItem(VISITOR_KEY, id); }
  return id;
}

/** Records one visit per browser tab (landing page, source, invitation code). */
export async function recordVisit() {
  try {
    if (window.sessionStorage.getItem(TAB_KEY)) return;
    window.sessionStorage.setItem(TAB_KEY, "1");
    const params = new URLSearchParams(window.location.search);
    await supabase.rpc("record_visit", {
      _visitor: visitorId(),
      _path: window.location.pathname + window.location.search,
      _source: visitSource(window.location.search, document.referrer, window.location.hostname.replace(/^www\./, "")),
      _ref: params.get("ref") ?? "",
    });
  } catch { /* tracking must never break the app */ }
}

/** Attaches this browser's earlier anonymous visits to the signed-in account. */
export async function linkVisitor() {
  try { await supabase.rpc("link_visitor", { _visitor: visitorId() }); } catch { /* ignore */ }
}
