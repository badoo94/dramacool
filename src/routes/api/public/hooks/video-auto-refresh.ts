import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

// Called every 15 minutes by the project's scheduled job, which proves itself with the server-only cron secret.
// Each API runs only when its own switch is on, and only on its own series.
export const Route = createFileRoute('/api/public/hooks/video-auto-refresh')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        const { runAutoRefresh } = await import('@/lib/video-refresh.server');
        const [apishort, dramaapi] = await Promise.all([
          runAutoRefresh(supabaseAdmin, 'apishort').catch(() => null),
          runAutoRefresh(supabaseAdmin, 'dramaapi').catch(() => null),
        ]);
        const summary = (result: Awaited<ReturnType<typeof runAutoRefresh>> | null) => (result ? { ran: result.ran, series: result.series, requests: result.requests } : { ran: false, error: true });
        return json({ apishort: summary(apishort), dramaapi: summary(dramaapi) });
      },
    },
  },
});
