import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
export type AppSettings = Database['public']['Tables']['app_settings']['Row'];
export const settingsQuery = queryOptions({ queryKey: ['app-settings'], queryFn: async () => {
  const {data,error} = await supabase.from('app_settings').select('*').eq('id',1).single();
  if(error) throw error; return data;
} });
export const plansQuery = queryOptions({queryKey:['plans'], queryFn:async()=>{
 const {data,error}=await supabase.from('plans').select('*').order('sort_order');
 if(error) throw error; return data;
}});
export { sourceVisible, safePaymentUrl } from './catalogue-rules';
