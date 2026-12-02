import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

const server=await createServer({configFile:false,root:new URL('..',import.meta.url).pathname,server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
after(()=>server.close());
const {NetworkSettingsIssue}=await server.ssrLoadModule('/src/NetworkSettingsIssue.tsx');

test('settings failure is a compact keyboard-accessible link to the project journal',()=>{
 const html=renderToStaticMarkup(React.createElement(NetworkSettingsIssue,{journalHref:'/project-logs/example.test/',label:'Динамические страницы'}));
 assert.match(html,/^<a[^>]*href="\/project-logs\/example.test\/"/);
 assert.match(html,/aria-label="Динамические страницы: есть ошибка. Открыть журнал проекта"/);
 assert.match(html,/>!<\/a>$/);
 assert.doesNotMatch(html,/tabindex="-1"|<p|saveIndicatorText/);
});
