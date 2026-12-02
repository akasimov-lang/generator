import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const server=await createServer({configFile:false,root:new URL('..',import.meta.url).pathname,server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
after(()=>server.close());
const {ProjectNetworkTab}=await server.ssrLoadModule('/src/ProjectNetworkTab.tsx');

test('merged network tab retains a text accessible name and has a decorative unique domain SVG',()=>{
 const html=renderToStaticMarkup(React.createElement(ProjectNetworkTab,{href:'/project-network/example.test/',active:true,onClick:()=>{}}));
 assert.match(html,/aria-label="Сетка и переклей"/);
 assert.match(html,/aria-current="page"/);
 assert.match(html,/href="\/project-network\/example.test\/"/);
 assert.match(html,/<svg[^>]*width="24"[^>]*height="24"[^>]*aria-hidden="true"/);
 assert.equal((html.match(/<rect /g)||[]).length,3);
 assert.match(html,/>Сетка и переклей<\/a>$/);
});

test('normal click selects the network while modified click preserves native new-tab behavior',()=>{
 let selected=0,prevented=0;
 const node=ProjectNetworkTab({href:'/project-network/example.test/',active:false,onClick:()=>selected++});
 node.props.onClick({preventDefault:()=>prevented++});
 node.props.onClick({ctrlKey:true,preventDefault:()=>assert.fail('modified link must stay native')});
 node.props.onClick({metaKey:true,preventDefault:()=>assert.fail('modified link must stay native')});
 assert.equal(selected,1);assert.equal(prevented,1);
});
