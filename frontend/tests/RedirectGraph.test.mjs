import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const server=await createServer({configFile:false,root:new URL('..',import.meta.url).pathname,server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
after(()=>server.close());
const {RedirectGraph}=await server.ssrLoadModule('/src/RedirectGraph.tsx');
const {RedirectWorkspace}=await server.ssrLoadModule('/src/RedirectWorkspace.tsx');
const rows=[{url:'root-source.test',value:'main.test'},{url:'inner-source.test',value:'https://www.main.test/branze/'}];
const domains=['main.test','root-source.test','inner-source.test'];
const positions={'main:main.test':{x:100,y:100},'main:main.test/branze/':{x:700,y:100},'root-source.test':{x:100,y:500},'inner-source.test':{x:700,y:500}};
const base={domains,rows,canon:'main.test',scope:'test',types:{},selectedInnerPath:'/branze/',onConnect:()=>{},onDisconnect:()=>true,initialBoard:{positions,placed:[],zoom:1}};
test('saved Main root and inner targets show separate rectangular cards and explicit paths immediately',()=>{
 const html=renderToStaticMarkup(React.createElement(RedirectGraph,base));
 assert.equal((html.match(/ mainNode/g)||[]).length,2);
 assert.match(html,/data-node-id="main:main.test"/);assert.match(html,/data-node-id="main:main.test\/branze\/"/);
 assert.match(html,/class="redirectMainTargetPath" title="Путь назначения: \/">\/<\/code>/);
 assert.match(html,/class="redirectMainTargetPath" title="Путь назначения: \/branze\/">\/branze\/<\/code>/);
 assert.equal((html.match(/class="redirectMain301"/g)||[]).length,2);
 assert.equal((html.match(/class="redirectMainCopy"/g)||[]).length,2);
});
test('incoming SVG edges terminate on their own exact Main endpoint rather than one collapsed host',()=>{
 const html=renderToStaticMarkup(React.createElement(RedirectGraph,base));
 const edge=label=>{const match=html.match(new RegExp(`aria-label="Выбрать связь ${label}[^]*?<line class="redirectEdgeHit" ([^>]*)`));assert.ok(match);return match[1];};
 const root=edge('root-source.test'),inner=edge('inner-source.test');
 const x2=value=>Number(value.match(/x2="([^"]+)"/)[1]);
 assert.ok(x2(root)<460);assert.ok(x2(inner)>=700);assert.notEqual(x2(root),x2(inner));
});
test('a restored unconnected visual Main copy persists without becoming a network domain or redirect',()=>{
 const html=renderToStaticMarkup(React.createElement(RedirectGraph,{...base,rows:[],initialBoard:{positions,placed:['main.test/branze/'],zoom:1}}));
 assert.equal((html.match(/ mainNode/g)||[]).length,2);assert.match(html,/aria-label="Убрать назначение main.test\/branze\/"/);
 assert.doesNotMatch(html,/aria-label="Выбрать связь/);assert.deepEqual(domains,['main.test','root-source.test','inner-source.test']);
});
test('the existing workspace renders its Main aliases through the real draft and queue editor',()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'location');
 Object.defineProperty(globalThis,'location',{value:{pathname:'/project-network/main.test/'},configurable:true});
 try{
 const html=renderToStaticMarkup(React.createElement(RedirectWorkspace,{domains,redirects:rows,canon:'main.test',revision:'current',available:true,disabled:false,schema:true,selectedInnerPath:'/branze/',onSave:async()=>true,onRetargetMain:async()=>false}));
 assert.match(html,/data-node-id="main:main.test\/branze\/"/);
 assert.match(html,/value="https:\/\/www.main.test\/branze\/"/);
 assert.match(html,/redirectSubmitButton" disabled=""/);
 }finally{if(original)Object.defineProperty(globalThis,'location',original);else delete globalThis.location;}
});
