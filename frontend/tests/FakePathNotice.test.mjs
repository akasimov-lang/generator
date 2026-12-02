import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const server=await createServer({configFile:false,root:new URL('..',import.meta.url).pathname,server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});after(()=>server.close());
const {FakePathNotice,obsoleteFakePathConflict}=await server.ssrLoadModule('/src/FakePathNotice.tsx');
test('reuse notice links matching projects once and explicitly permits saving',()=>{
 const html=renderToStaticMarkup(React.createElement(FakePathNotice,{path:'/home.html',uses:[{path:'/HOME.html',project:'first.test'},{path:'/home.html',project:'first.test'},{path:'/other/',project:'other.test'}]}));
 assert.match(html,/href="\/project-network\/first.test\/"/);assert.match(html,/Сохранение доступно/);assert.doesNotMatch(html,/other.test|role="alert"|disabled/);assert.equal((html.match(/<a /g)||[]).length,1);
});
test('unused or empty paths do not display a warning',()=>{
 assert.equal(renderToStaticMarkup(React.createElement(FakePathNotice,{path:'/new/',uses:[]})), '');
 assert.equal(renderToStaticMarkup(React.createElement(FakePathNotice,{path:'',uses:[{path:'',project:'one.test'}]})), '');
});

test('only the retired peer-path prohibition is considered obsolete',()=>{
 assert(obsoleteFakePathConflict('Внутряк /home.html уже используется или зарезервирован в другой сетке этого бренда и GEO.'));
 assert(!obsoleteFakePathConflict('По этому пути уже есть обычная страница.'));
 assert(!obsoleteFakePathConflict('Сервер временно недоступен.'));
});
