import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { classifyDubbing } from './dub-detect.server';

const item = z.object({
  id: z.string().min(1).max(300), title: z.string().max(300), synopsis: z.string().max(10000),
  tags: z.array(z.string().max(200)).max(20), languageCode: z.string().max(10).optional(),
});

/** Dubbing badges for the series an import tab is showing, before anything is imported. Admin only. */
export const detectDubbing = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ items: z.array(item).min(1).max(100) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: admin } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
    if (!admin) throw new Error('Accès réservé aux administrateurs');
    return classifyDubbing(data.items.map(({ languageCode, ...rest }) => ({ ...rest, ...(languageCode ? { languageCode } : {}) })));
  });
