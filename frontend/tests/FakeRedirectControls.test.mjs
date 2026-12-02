import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

const server=await createServer({configFile:false,root:new URL('..',import.meta.url).pathname,server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
after(()=>server.close());
const {FakeRedirectControls}=await server.ssrLoadModule('/src/FakeRedirectControls.tsx');
const render=props=>renderToStaticMarkup(React.createElement(FakeRedirectControls,{
 paths:['/old/','/branze/'],current:'/branze/',canon:'main.test',enabled:false,disabled:false,available:true,groups:[],
 journalHref:'/project-logs/main.test/',onToggle:async()=>true,onSave:async()=>true,...props,
}));

test('compact fake redirect form retains both searchable controls and submit action',()=>{
 const html=render();
 assert.equal((html.match(/role="combobox"/g)||[]).length,2);
 assert.equal((html.match(/aria-autocomplete="list"/g)||[]).length,2);
 assert.match(html,/Фейковая страница: откуда/);
 assert.match(html,/Фейковая страница: куда/);
 assert.match(html,/class="redirectEditorRow fakeRedirectEditor"/);
 assert.match(html,/Отправить 301/);
 assert.doesNotMatch(html,/<select|<datalist/);
});

test('fake redirect summary shows current path without the removed paragraphs',()=>{
 const html=render();
 assert.match(html,/Фейковый внутряк: <strong>\/branze\/<\/strong>/);
 assert.doesNotMatch(html,/Выберите направление|Чтобы изменить формат/);
 assert.match(html,/role="switch"[^>]*aria-label="301 со старых фейковых страниц на текущую"[^>]*aria-checked="false"/);
});

test('fake redirect summary uses this project path and highlights only its value',()=>{
 const html=render({current:'/other-project/'});
 assert.match(html,/<p class="muted fakeRedirectCurrent">Фейковый внутряк: <strong>\/other-project\/<\/strong><\/p>/);
 assert.doesNotMatch(html,/Текущий путь:|the-velocyt|<strong>Фейковый внутряк/);
});

test('unavailable page redirects disable their editor but keep its controls visible',()=>{
 const html=render({available:false});
 assert.match(html,/<fieldset[^>]*disabled=""/);
 assert.equal((html.match(/role="combobox"/g)||[]).length,2);
 assert.match(html,/Отправить 301/);
});
