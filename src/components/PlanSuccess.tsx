import { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { CheckCircle2, Clock, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { VIP_ACTIVATED_MESSAGE } from '@/lib/vip-reminder';

/** Landing page the payment site returns to: it activates the matching plan for the signed-in user. */
export function PlanSuccess({planId,label}:{planId:string;label:string}) {
 const {refreshProfile}=useAuth();
 const [status,setStatus]=useState<'pending'|'done'|'error'>('pending');
 const [until,setUntil]=useState<string|null>(null);
 const started=useRef(false);
 useEffect(()=>{
  if(started.current)return;started.current=true;
  void supabase.rpc('grant_plan',{_plan_id:planId}).then(({data,error})=>{
   if(error){setStatus('error');return;}
   setUntil(data);setStatus('done');refreshProfile();
   // Opened inside the payment window: tell the app so it closes the window and refreshes the VIP badge.
   if(window.parent!==window) window.parent.postMessage({type:VIP_ACTIVATED_MESSAGE,planId},window.location.origin);
  });
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[planId]);
 const Icon=status==='done'?CheckCircle2:status==='error'?TriangleAlert:Clock;
 return <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-5 text-center">
  <Icon className={`h-10 w-10 ${status==='error'?'text-destructive':'text-vip'}`}/>
  <h1 className="text-xl font-extrabold">{status==='done'?'Abonnement VIP activé':status==='error'?'Activation impossible':'Activation de votre abonnement…'}</h1>
  <p className="text-sm text-muted-foreground">{label}{status==='done'&&until?` · actif jusqu'au ${new Date(until).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})}`:status==='error'?' · Réessayez dans un instant ou contactez-nous.':''}</p>
  <Button asChild><Link to="/">Retour aux séries</Link></Button>
 </main>;
}
