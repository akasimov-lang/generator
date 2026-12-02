import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const server=await createServer({configFile:false,root:new URL('..',import.meta.url).pathname,server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
after(()=>server.close());
const {ProjectShowcaseScope}=await server.ssrLoadModule('/src/ProjectShowcaseScope.tsx');
const controls=()=>React.createElement('section',null,'Витрина · История работ с витриной');
const render=(site,children=React.createElement(controls))=>renderToStaticMarkup(React.createElement(ProjectShowcaseScope,{site},children));

test('explicit monobrand hides showcase controls and does not mount their data loaders',()=>{
 const site=Object.freeze({site_type:'monobrand',brand:'Общие ключи',cache_showcase:{count:5,brands:['A','B']}});
 const NeverMounted=()=>assert.fail('hidden showcase component must not mount or fetch');
 assert.equal(render(site,React.createElement(NeverMounted)),'');
 assert.equal(site.cache_showcase.count,5);
});

test('general keywords project shows showcase management and history despite a named brand',()=>{
 assert.match(render({site_type:'general',brand:'Lemon Casino'}),/Витрина · История работ с витриной/);
});

test('legacy projects use the existing brand classification only when explicit type is absent',()=>{
 assert.equal(render({brand:'Lemon Casino'}),'');
 assert.match(render({brand:'Общие ключи'}),/История работ с витриной/);
});
