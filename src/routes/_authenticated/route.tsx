import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
import { REF_STORAGE_KEY } from '@/hooks/use-auth';
export const Route=createFileRoute('/_authenticated')({ssr:false,beforeLoad:async({location})=>{
 const ref=new URLSearchParams(location.searchStr).get('ref');
 if(ref && /^[A-Za-z0-9]{4,16}$/.test(ref)) window.localStorage.setItem(REF_STORAGE_KEY,ref);
 const {data,error}=await supabase.auth.getUser();
 if(error || !data.user){window.sessionStorage.setItem('auth-destination',location.href);throw redirect({to:'/auth',replace:true});}
},component:Outlet});
