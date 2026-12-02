import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {createServer} from 'vite';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {NetworkEditQueue} from '../src/networkEditQueue.ts';
const server=await createServer({configFile:false,root:new URL('..',import.meta.url).pathname,server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
after(()=>server.close());
const oldLocation=Object.getOwnPropertyDescriptor(globalThis,'location');Object.defineProperty(globalThis,'location',{value:{pathname:'/project-network/main.test/'},configurable:true});after(()=>{if(oldLocation)Object.defineProperty(globalThis,'location',oldLocation);else delete globalThis.location;});
const {DomainRedirects}=await server.ssrLoadModule('/src/DomainRedirects.tsx');
const {PageRedirects}=await server.ssrLoadModule('/src/PageRedirects.tsx');

test('a submitted domain edit locks the table while keeping confirmed destinations visible',()=>{
  const queue=new NetworkEditQueue('site',async()=>new Promise(()=>{}));
  queue.enqueue({action:'domain_redirect',revision:'r',expected:{rows:[]},redirect_source:'one.test',redirect_original_source:'one.test',redirect_target:'new.test'});
  const html=renderToStaticMarkup(React.createElement(DomainRedirects,{redirects:[{url:'one.test',value:'main.test'},{url:'two.test',value:'main.test'}],canon:'main.test',revision:'r',available:true,disabled:true,queue,onSave:async()=>true,onRetargetMain:async()=>true}));
  assert.match(html,/Отправляем на сервер/);
  assert.doesNotMatch(html,/aria-label="Редактировать редирект one.test"/);
  assert.match(html,/<fieldset[^>]*disabled=""/);
  assert.match(html,/aria-label="Удалить редирект two.test"/);
  assert.match(html,/value="main.test"/);
});

test('a queued page edit locks its table until confirmation',()=>{
  const queue=new NetworkEditQueue('site',async()=>new Promise(()=>{}));
  queue.enqueue({action:'page_redirect',revision:'r',expected:{rows:[]},page_redirect_domain:'main.test',page_redirect_source:'/one/',page_redirect_target:'https://main.test/new/'});
  const html=renderToStaticMarkup(React.createElement(PageRedirects,{groups:[{domain:'main.test',redirects:[{url:'/one/',value:'https://main.test/'},{url:'/two/',value:'https://main.test/'}]}],domains:['main.test'],canon:'main.test',revision:'r',available:true,disabled:true,queue,onSave:async()=>true}));
  assert.doesNotMatch(html,/aria-label="Изменить постраничный редирект main.test\/one\/"/);
  assert.match(html,/<fieldset[^>]*disabled=""/);
  assert.match(html,/aria-label="Удалить редирект main.test\/two\/"/);
  assert.match(html,/Отправляем на сервер/);
});

test('each saved domain redirect has a labelled delete action',()=>{
 const html=renderToStaticMarkup(React.createElement(DomainRedirects,{redirects:[{url:'one.test',value:'main.test/path'}],canon:'main.test',revision:'r',available:true,disabled:false,onSave:async()=>true,onRetargetMain:async()=>true}));
 assert.match(html,/aria-label="Удалить редирект one.test"/);
 assert.match(html,/redirectTrashButton/);
});

test('queued delete preserves its destination and locks row actions until confirmed',()=>{
 const queue=new NetworkEditQueue('site',async()=>new Promise(()=>{}));
 queue.enqueue({action:'domain_redirect',revision:'r',expected:{rows:[{url:'one.test',value:'main.test/path'}]},redirect_source:'one.test',redirect_original_source:'one.test',redirect_target:'',redirect_delete:true});
 const html=renderToStaticMarkup(React.createElement(DomainRedirects,{redirects:[{url:'one.test',value:'main.test/path'}],canon:'main.test',revision:'r',available:true,disabled:false,queue,onSave:async()=>true,onRetargetMain:async()=>true}));
 assert.match(html,/main.test\/path/);
 assert.match(html,/<fieldset[^>]*disabled=""/);
 assert.doesNotMatch(html,/aria-label="Редактировать редирект one.test"/);
});

test('completed deletion does not resurrect the deleted row from queue history',()=>{
 const queue=new NetworkEditQueue('site',async()=>new Promise(()=>{}));
 queue.server.items=[{id:'deleted',status:'completed',message:'Сохранено',request:{action:'domain_redirect',revision:'r',expected:{rows:[]},redirect_source:'one.test',redirect_original_source:'one.test',redirect_target:'',redirect_delete:true}}];
 const html=renderToStaticMarkup(React.createElement(DomainRedirects,{redirects:[],canon:'main.test',revision:'r',available:true,disabled:false,queue,onSave:async()=>true,onRetargetMain:async()=>true}));
 assert.match(html,/Доменные редиректы.*0/);
 assert.doesNotMatch(html,/one.test/);
});

test('failed unsaved domain redirect stays in journal instead of creating a misleading table row',()=>{
 const source='chimeraprime.com/careers/regular-hubspot-developer';
 const queue=new NetworkEditQueue('site',async()=>new Promise(()=>{}));
 queue.server.items=[{id:'failed',status:'failed',message:'Откуда: укажите домен без пути, параметров и якоря.',request:{action:'domain_redirect',revision:'r',expected:{rows:[]},redirect_source:source,redirect_original_source:'',redirect_target:'22betpolska.com'}}];
 const html=renderToStaticMarkup(React.createElement(DomainRedirects,{redirects:[],canon:'22betpolska.com',revision:'r',available:true,disabled:false,queue,onSave:async()=>true,onRetargetMain:async()=>true}));
 assert.match(html,/redirectIssueMarker/);
 assert.doesNotMatch(html,/Откуда: укажите домен без пути|regular-hubspot-developer/);
});

test('discarding failed draft removes its row but preserves saved same-host redirect',async()=>{
 const source='chimeraprime.com/careers/regular-hubspot-developer';
 const queue=new NetworkEditQueue('site',async()=>({items:[],limit:30,network:null}));
 queue.server.items=[{id:'failed',status:'failed',message:'Invalid source',request:{action:'domain_redirect',revision:'r',expected:{rows:[]},redirect_source:source,redirect_original_source:'',redirect_target:'22betpolska.com'}}];
 assert.equal(await queue.dismiss('failed'),true);
 const html=renderToStaticMarkup(React.createElement(DomainRedirects,{redirects:[{url:'chimeraprime.com',value:'22betpolska.com'}],canon:'22betpolska.com',revision:'r',available:true,disabled:false,queue,onSave:async()=>true,onRetargetMain:async()=>true}));
 assert.doesNotMatch(html,/regular-hubspot-developer/);
 assert.match(html,/aria-label="Удалить редирект chimeraprime.com"/);
});
