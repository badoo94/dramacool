import { supabase } from '@/integrations/supabase/client';
export async function uploadMedia(file:File,folder:string):Promise<string>{
 const path=`${folder}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g,'_')}`;
 const {error}=await supabase.storage.from('media').upload(path,file,{contentType:file.type});
 if(error) throw new Error(`Téléversement échoué : ${error.message}`);
 const {data,error:linkError}=await supabase.storage.from('media').createSignedUrl(path,60*60*24*365*10);
 if(linkError || !data) throw new Error('Lien du fichier indisponible');return data.signedUrl;
}
