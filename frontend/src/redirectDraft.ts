import type {NetworkEditItem} from './networkEditQueue';
export type DraftRedirect={url:string;value:string};
export type RedirectDraftRow=DraftRedirect & {id:string;original:string;removed?:boolean;expected: {rows:DraftRedirect[]}};
export type RedirectDraftDocument={version:1;rows:RedirectDraftRow[];saved_at:string};
/** Webdev removes the final slash in settings; paths, query and case stay significant. */
export function redirectAddressKey(value:unknown):string|null {
  try {const raw=String(value||'').trim().replace(/^https?:\/\//i,'').replace(/^\/+/,''),u=new URL('https://'+raw);
    if(u.username||u.password||u.port)return null;
    return u.hostname.toLowerCase().replace(/\.$/,'')+(u.pathname==='/'?'':u.pathname.replace(/\/$/,''))+u.search+u.hash;
  }catch{return null;}
}
export function sameRedirectAddress(a:unknown,b:unknown){const key=redirectAddressKey(a);return key!==null&&key===redirectAddressKey(b);}

/** Rebase untouched rows, and acknowledge desired rows already confirmed by Webdev. */
export function reconcileConfirmedRedirectDraft(rows:RedirectDraftRow[],live:DraftRedirect[]):RedirectDraftRow[] {
  const pruned=pruneConfirmedRedirectDeletes(rows,live);
  const next=pruned.map(row=>{
    if(row.removed)return row;
    const matches=live.filter(r=>sameRedirectAddress(r.url,row.url));
    const untouched=row.url===row.original&&row.expected.rows.length===1&&row.value===row.expected.rows[0].value;
    if(matches.length!==1||(!sameRedirectAddress(matches[0].value,row.value)&&!untouched))return row;
    if(row.original&&!sameRedirectAddress(row.original,row.url)&&live.some(r=>sameRedirectAddress(r.url,row.original)))return row;
    const actual=matches[0];
    if(row.original===actual.url&&row.value===actual.value&&JSON.stringify(row.expected.rows)===JSON.stringify([actual]))return row;
    return {...row,original:actual.url,url:actual.url,value:actual.value,expected:{rows:[{...actual}]}};
  });
  return next.length===rows.length&&next.every((r,i)=>r===rows[i])?rows:next;
}
export const redirectDraftKey=(scope:string,owner:string)=>`redirect-draft:v1:${encodeURIComponent(owner)}:${scope}`;
export function readRedirectDraft(raw:string|null):RedirectDraftDocument|null {
  try {const value=JSON.parse(raw||'null');if(value?.version!==1||!Array.isArray(value.rows)||value.rows.length>1000||typeof value.saved_at!=='string')return null;
    const rows:RedirectDraftRow[]=value.rows.map((r:RedirectDraftRow)=>{if(!r||typeof r.id!=='string'||typeof r.original!=='string'||typeof r.url!=='string'||typeof r.value!=='string'||!Array.isArray(r.expected?.rows)||r.expected.rows.some(e=>typeof e.url!=='string'||typeof e.value!=='string'))throw new Error('Invalid draft');return {id:r.id,original:r.original,url:r.url,value:r.value,removed:r.removed===true,expected:{rows:r.expected.rows.map(e=>({url:e.url,value:e.value}))}};});
    return {version:1,rows,saved_at:value.saved_at};
  }catch{return null;}
}
export function recoveryDraft(raw:string|null,path:string,base:DraftRedirect[],id:()=>string):RedirectDraftDocument|null {
  try {const value=JSON.parse(raw||'null');if(value?.version!==1||value.path!==path||!Array.isArray(value.desiredRows)||value.desiredRows.length>1000)return null;
    const rows:RedirectDraftRow[]=base.map(r=>({...r,id:id(),original:r.url,expected:{rows:[{...r}]}}));
    for(const desired of value.desiredRows){if(typeof desired.url!=='string'||typeof desired.value!=='string')return null;const index=rows.findIndex(r=>r.url===desired.url);if(index>=0)rows[index]={...rows[index],value:desired.value,removed:desired.removed===true};else rows.push({id:id(),url:desired.url,value:desired.value,original:'',removed:desired.removed===true,expected:{rows:[]}});}
    return {version:1,rows,saved_at:typeof value.saved_at==='string'?value.saved_at:new Date().toISOString()};
  }catch{return null;}
}
/** Remove only the selected edge; confirmed rows keep their concurrency snapshot. */
export function removeDraftConnection(rows:RedirectDraftRow[],source:string,target:string):RedirectDraftRow[] {
  const index=rows.findIndex(row=>!row.removed&&row.url===source&&row.value===target);
  if(index<0)return rows;
  return rows.flatMap((row,i)=>i!==index?[row]:row.original?[{...row,removed:true}]:[]);
}

/** Remove completed deletions and unchanged baseline rows deleted elsewhere. */
export function pruneConfirmedRedirectDeletes(rows:RedirectDraftRow[],live:DraftRedirect[]):RedirectDraftRow[] {
  const key=(value:string)=>{try{const raw=value.trim().replace(/^\/+/, '').replace(/^https?:\/\//i,'').replace(/^\/+/, '');if(/[\\\s]/.test(raw))return null;const url=new URL('https://'+raw);if(url.username||url.password||url.port||!['','/'].includes(url.pathname)||url.search||url.hash)return null;return url.hostname.toLowerCase().replace(/\.$/,'')||null;}catch{return null;}};
  const sources=new Set(live.map(r=>key(r.url)).filter(Boolean));
  const next=rows.filter(row=>{const original=key(row.original),unchanged=row.url===row.original&&row.expected.rows.length===1&&key(row.expected.rows[0].url)===original&&row.value===row.expected.rows[0].value;return !(original&&!sources.has(original)&&(row.removed||unchanged));});
  return next.length===rows.length?rows:next;
}

export function settledRedirectDeleteFailures<T extends {status:string;request:{action:string;redirect_delete?:unknown;redirect_original_source?:unknown;redirect_source?:unknown}}>(items:T[],live:DraftRedirect[]):T[] {
  return items.filter(item=>{if(item.status!=='failed'||item.request.action!=='domain_redirect'||item.request.redirect_delete!==true)return false;const source=String(item.request.redirect_original_source||item.request.redirect_source||'');return pruneConfirmedRedirectDeletes([{id:'receipt',url:source,value:'',original:source,removed:true,expected:{rows:[]}}],live).length===0;});
}

/** Old receipts remain in history, but only unresolved current edits are errors. */
export function unresolvedRedirectFailures(items:NetworkEditItem[],live:DraftRedirect[]):NetworkEditItem[] {
  const raw=(value:unknown)=>String(value||'').trim().replace(/^\/+/, '').replace(/^https?:\/\//i,'').replace(/^\/+/, '');
  const source=(value:unknown)=>{try{const u=new URL('https://'+raw(value));if(u.username||u.password||u.port||!['','/'].includes(u.pathname)||u.search||u.hash)return String(value||'');return u.hostname.toLowerCase().replace(/\.$/,'');}catch{return String(value||'');}};
  const address=redirectAddressKey;
  const key=(item:NetworkEditItem)=>item.request.action==='domain_redirect'?source(item.request.redirect_original_source||item.request.redirect_source):item.request.action;
  const latest=new Map<string,NetworkEditItem>();
  for(const item of items){if(!['domain_redirect','domain_redirects_main'].includes(item.request.action))continue;const previous=latest.get(key(item));if(!previous||(item.created_at||'')>(previous.created_at||''))latest.set(key(item),item);}
  return [...latest.values()].filter(item=>{
    if(item.status!=='failed')return false;
    if(item.message?.startsWith('REDIRECT_TARGET_HTTP:'))return true;
    if(item.request.action!=='domain_redirect')return true;
    const from=source(item.request.redirect_source),original=source(item.request.redirect_original_source);
    if(item.request.redirect_delete)return !original||live.some(row=>source(row.url)===original);
    if(original&&original!==from&&live.some(row=>source(row.url)===original))return true;
    const rows=live.filter(row=>source(row.url)===from),target=address(item.request.redirect_target);
    return !target||rows.length!==1||address(rows[0].value)!==target;
  });
}
