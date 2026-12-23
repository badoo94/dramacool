export function sourceVisible(source:string,settings:{api_visible:boolean;manual_visible:boolean}) {
 return source==='manual'?settings.manual_visible:settings.api_visible;
}
export function safePaymentUrl(value:string):string|null {
 try {const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}
}
