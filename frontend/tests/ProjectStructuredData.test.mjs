import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

const server=await createServer({configFile:false,root:new URL('..',import.meta.url).pathname,server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
after(()=>server.close());
const {StructuredDataView,readStructuredData}=await server.ssrLoadModule('/src/ProjectStructuredData.tsx');

test('structured data keeps verified code, state and actions without source/check metadata',()=>{
 const data={enabled:true,markup:'{"@type":"Organization"}',verified_at:'2026-12-02T10:00:00Z',source:'webdev'};
 const actions=React.createElement('button',{type:'button'},'Редактировать');
 const html=renderToStaticMarkup(React.createElement(StructuredDataView,{data,actions}));
 assert.match(html,/Код микроразметки/);
 assert.match(html,/Organization/);
 assert.match(html,/Включена/);
 assert.match(html,/<button[^>]*>Редактировать<\/button>/);
 assert.doesNotMatch(html,/Источник:|Проверено:|02\.12\.2026/);
});

test('removing the metadata caption does not accept an unverified source response',async()=>{
 await assert.rejects(readStructuredData(async()=>({enabled:true,markup:'{}',source:'cache'}),'site'),/Webdev не вернул/);
});
