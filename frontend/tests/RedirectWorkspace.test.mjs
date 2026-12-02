import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const server=await createServer({configFile:false,root:new URL('..',import.meta.url).pathname,server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
after(()=>server.close());
const {RedirectWorkspace}=await server.ssrLoadModule('/src/RedirectWorkspace.tsx');
const {PageRedirectWorkspace}=await server.ssrLoadModule('/src/PageRedirectWorkspace.tsx');
const base={canon:'main.test',revision:'one',available:true,disabled:false,onSave:async()=>true};
const locationDescriptor=Object.getOwnPropertyDescriptor(globalThis,'location');
Object.defineProperty(globalThis,'location',{value:{pathname:'/project-network/main.test/'},configurable:true});
after(()=>{if(locationDescriptor)Object.defineProperty(globalThis,'location',locationDescriptor);else delete globalThis.location;});
const counts=html=>[...html.matchAll(/<tbody>(.*?)<\/tbody>/g)].map(match=>(match[1].match(/<tr/g)||[]).length);
test('compact domain redirects show one header save status, remove obsolete actions and cap columns at fifteen rows',()=>{
  const redirects=Array.from({length:31},(_,i)=>({url:`source-${i}.test`,value:'main.test'}));
  const html=renderToStaticMarkup(React.createElement(RedirectWorkspace,{...base,redirects,domains:redirects.map(r=>r.url),onRetargetMain:async()=>true}));
  assert.deepEqual(counts(html),[15,15,1]);
  assert.match(html,/networkRedirectsHeading.*redirectSectionSaveStatus saved/);
  assert.doesNotMatch(html,/Подготовить подклей|Сохранить черновик|Схемы и копии|Подтверждённые настройки Webdev/);
  assert.equal((html.match(/redirectSectionSaveStatus/g)||[]).length,1);
});
test('page redirects use the same table layout and trash controls with exact paths',()=>{
  const groups=[{domain:'main.test',redirects:Array.from({length:16},(_,i)=>({url:i===0?'/page':'/page/'+i+'/',value:'https://main.test/new/'}))}];
  const html=renderToStaticMarkup(React.createElement(PageRedirectWorkspace,{...base,groups,domains:['main.test']}));
  assert.deepEqual(counts(html),[15,1]);
  assert.match(html,/redirectSectionSaveStatus saved/);
  assert.match(html,/value="\/page"/);
  assert.equal((html.match(/class="redirectTrashButton"/g)||[]).length,16);
  assert.equal((html.match(/role="combobox"/g)||[]).length,48);
  assert.doesNotMatch(html,/redirectPageRow|Подготовьте все строки/);
});
test('a failed Webdev receipt remains an error in the domain header after reload',()=>{
  const item={id:'failed-edit',status:'failed',message:'Webdev не подтвердил изменение',request:{action:'domain_redirect',revision:'one',expected:{rows:[]},redirect_source:'old.test',redirect_target:'other.test'}};
  const html=renderToStaticMarkup(React.createElement(RedirectWorkspace,{...base,redirects:[{url:'old.test',value:'main.test'}],domains:['old.test','main.test'],onRetargetMain:async()=>true,queue:{items:[item],latest:()=>item}}));
  assert.match(html,/networkRedirectsHeading.*redirectSectionSaveStatus error/);
  assert.doesNotMatch(html,/redirectSectionSaveStatus saved/);
});
test('a fulfilled old failure does not mark the current redirect table as erroneous',()=>{
  const item={id:'old-failure',status:'failed',message:'Редактируемое значение изменилось',request:{action:'domain_redirect',revision:'old',expected:{rows:[]},redirect_source:'old.test',redirect_target:'main.test'}};
  const html=renderToStaticMarkup(React.createElement(RedirectWorkspace,{...base,redirects:[{url:'old.test',value:'main.test'}],domains:['old.test','main.test'],onRetargetMain:async()=>true,queue:{items:[item],latest:()=>item}}));
  assert.match(html,/redirectSectionSaveStatus saved/);assert.doesNotMatch(html,/Редактируемое значение изменилось|networkEditStatus error/);
});
test('a later successful deletion supersedes the earlier failed addition in the table header',()=>{
  const failed={id:'old',created_at:'2026-11-23T09:00:00Z',status:'failed',message:'Старый конфликт',request:{action:'domain_redirect',revision:'old',expected:{rows:[]},redirect_source:'old.test',redirect_target:'main.test'}};
  const success={...failed,id:'new',created_at:'2026-12-02T09:00:00Z',status:'completed',request:{...failed.request,redirect_delete:true,redirect_original_source:'old.test'}};
  const html=renderToStaticMarkup(React.createElement(RedirectWorkspace,{...base,redirects:[],domains:['old.test','main.test'],onRetargetMain:async()=>true,queue:{items:[success,failed],latest:()=>success}}));
  assert.match(html,/redirectSectionSaveStatus saved/);assert.doesNotMatch(html,/Старый конфликт|redirectSectionSaveStatus error/);
});

test('redirect errors use a compact journal link instead of inline details',()=>{
 const item={id:'bad',status:'failed',message:'PRIVATE_REDIRECT_FAILURE',request:{action:'domain_redirect',redirect_source:'old.test',redirect_target:'other.test'}};
 const html=renderToStaticMarkup(React.createElement(RedirectWorkspace,{...base,redirects:[{url:'old.test',value:'main.test'}],domains:['old.test','main.test'],queue:{items:[item],latest:()=>item}}));
 assert.doesNotMatch(html,/PRIVATE_REDIRECT_FAILURE/);assert.match(html,/href="\/project-logs\/main.test\/"/);assert.match(html,/>!<\/a>/);
});
test('restored already applied rows leave the submit button disabled',()=>{
 globalThis.localStorage={getItem:()=>JSON.stringify({version:1,saved_at:'2026-12-02',rows:[{id:'one',original:'',url:'old.test',value:'main.test/branze/',expected:{rows:[]}}]})};
 try{
 const html=renderToStaticMarkup(React.createElement(RedirectWorkspace,{...base,redirects:[{url:'old.test',value:'main.test/branze'}],domains:['old.test','main.test']}));
 assert.match(html,/redirectSubmitButton" disabled=""/);assert.doesNotMatch(html,/Отправить изменения \(1\)/);
 }finally{delete globalThis.localStorage;}
});
