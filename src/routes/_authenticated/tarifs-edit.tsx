import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/use-auth';
import { supabase } from '@/integrations/supabase/client';
import { PricingGrid } from '@/components/PricingGrid';
import { Button } from '@/components/ui/button';
export const Route=createFileRoute('/_authenticated/tarifs-edit')({head:()=>({meta:[{title:'Édition des tarifs — Afro Drama Hub'},{name:'description',content:'Gestion privée des formules VIP.'},{property:'og:title',content:'Édition des tarifs — Afro Drama Hub'},{property:'og:description',content:'Gestion privée des formules VIP.'},{name:'robots',content:'noindex, nofollow'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){const {user}=useAuth();const role=useQuery({queryKey:['tarifs-admin-role',user?.id],enabled:!!user,queryFn:async()=>{if(!user)return false;const {data,error}=await supabase.rpc('has_role',{_user_id:user.id,_role:'admin'});if(error)throw error;return data;}});return <main className="mx-auto min-h-dvh max-w-4xl px-4 py-6"><Button asChild variant="ghost"><Link to="/admin">Retour à la console</Link></Button><h1 className="py-8 text-2xl font-extrabold">Édition des tarifs</h1>{role.isLoading?<p>Vérification…</p>:role.data?<PricingGrid edit/>:<p className="text-destructive">Accès réservé aux administrateurs.</p>}</main>;}
