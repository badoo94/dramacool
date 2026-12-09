import { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { CheckCircle2, Clock, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { VIP_ACTIVATED_MESSAGE } from '@/lib/vip-reminder';
import { useServerFn } from '@tanstack/react-start';
import { getPublicPixel, trackSuccessConversion } from '@/lib/meta.functions';
import { initPixel, priceValue, readCookie, track } from '@/lib/meta-pixel';

/** Landing on a success page counts as the configured Meta event (Purchase by default), sent by Pixel and CAPI with one eventID. */
function useMetaConversion(planId:string){
 const loadPixel=useServerFn(getPublicPixel);const sendCapi=useServerFn(trackSuccessConversion);const sent=useRef(false);
 useEffect(()=>{if(sent.current)return;sent.current=true;void (async()=>{try{
  const [{pixelId,eventName},{data:plan}]=await Promise.all([loadPixel(),supabase.from('plans').select('price_label').eq('id',planId).maybeSingle()]);
  if(!pixelId)return;
  const value=priceValue(plan?.price_label??'');const eventId=crypto.randomUUID();
  initPixel(pixelId);track(eventName,{value,currency:'XOF',content_ids:[planId],content_type:'product'},eventId);
  const fbclid=new URLSearchParams(window.location.search).get('fbclid');
  const fbc=readCookie('_fbc')||(fbclid?`fb.1.${Date.now()}.${fbclid}`:undefined);
  await sendCapi({data:{eventId,sourceUrl:window.location.href,value,currency:'XOF',planId,fbp:readCookie('_fbp'),fbc}});
 }catch(e){console.error(e);}})();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[planId]);
}

/** Landing page the payment site returns to: it activates the matching plan for the signed-in user. */
export function PlanSuccess({planId,label}:{planId:string;label:string}) {
 const {refreshProfile}=useAuth();
 useMetaConversion(planId);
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
