import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {createServer} from 'vite';

const server=await createServer({configFile:false,root:new URL('..',import.meta.url).pathname,server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
after(()=>server.close());
const {fakeSaveFeedback}=await server.ssrLoadModule('/src/fakeSaveFeedback.ts');

const failed={id:'attempt',action:'create',path:'/aaz/',status:'failed',message:'Health-check old.test: ENOTFOUND',operation_ids:[],created_at:'2026-11-12T12:37:00Z',finished_at:'2026-11-12T12:37:10Z'};
const snapshot={fake_main_enabled:true,fake_main_current:'/aaz/',fake_main_paths:['/aaz/'],operations:[]};
const corrected={...snapshot,operations:[{action:'alternates',status:'confirmed',created_at:'2026-11-12T12:40:00Z'}]};

test('shows original failure even if part of the settings was written',()=>{
 assert.equal(fakeSaveFeedback([failed],snapshot).state,'error');
 assert.equal(fakeSaveFeedback([failed],snapshot).error,failed.message);
});
test('manual correction confirmed later clears current warning without rewriting history',()=>{
 assert.equal(fakeSaveFeedback([failed],corrected).state,'idle');
 assert.equal(failed.status,'failed');
});
test('a different selected path does not resolve the requested change',()=>{
 assert.equal(fakeSaveFeedback([failed],{...corrected,fake_main_current:'/old/'}).state,'error');
});
test('an unrelated later operation cannot clear a failed fake-page edit',()=>{
 assert.equal(fakeSaveFeedback([failed],{...snapshot,operations:[{action:'reserve',status:'confirmed',created_at:'2026-11-12T12:40:00Z'}]}).state,'error');
});
test('new active edit supersedes a historical failure and then confirms success',()=>{
 const current={...failed,id:'new',status:'processing',created_at:'2026-11-12T12:41:00Z'};
 assert.equal(fakeSaveFeedback([failed,current],snapshot).state,'saving');
 assert.equal(fakeSaveFeedback([failed,{...current,status:'completed'}],snapshot).state,'saved');
});

const collision={...failed,path:'/branze/',message:'По этому пути уже есть обычная страница. Выберите другой путь.'};
const disabledRealPage={fake_main_enabled:false,fake_main_current:'/branze/',fake_main_paths:['/branze/'],operations:[{action:'select_fake_main',status:'confirmed',created_at:'2026-11-12T12:40:00Z'}]};

test('confirmed switch to disabled dynamic routes retires the old create collision for the real current page',()=>{
 const history=structuredClone([collision]);
 assert.equal(fakeSaveFeedback(history,disabledRealPage).state,'idle');
 assert.deepEqual(history,[collision]);
});

test('a fresh real-page collision remains an error until a later fake-settings change confirms',()=>{
 assert.equal(fakeSaveFeedback([collision],{...disabledRealPage,operations:[]}).state,'error');
});

test('ordinary-page protection remains an error while dynamic routes are enabled',()=>{
 assert.equal(fakeSaveFeedback([collision],{...disabledRealPage,fake_main_enabled:true,operations:[]}).state,'error');
});

test('disabling fake mode does not discard a real server failure',()=>{
 const serverFailure={...collision,message:'Webdev вернул HTTP 500'};
 const feedback=fakeSaveFeedback([serverFailure],disabledRealPage);
 assert.equal(feedback.state,'error');
 assert.equal(feedback.error,serverFailure.message);
});

test('a later alternate save does not retire an unresolved ordinary-page collision',()=>{
 assert.equal(fakeSaveFeedback([collision],{...disabledRealPage,operations:[{action:'alternates',status:'confirmed',created_at:'2026-11-12T12:40:00Z'}]}).state,'error');
});

test('disabling a different selected path does not retire the rejected create',()=>{
 assert.equal(fakeSaveFeedback([collision],{...disabledRealPage,fake_main_current:'/different/'}).state,'error');
});

test('a settings confirmation older than the failed create does not retire it',()=>{
 assert.equal(fakeSaveFeedback([collision],{...disabledRealPage,operations:[{action:'select_fake_main',status:'confirmed',created_at:'2026-11-12T12:30:00Z'}]}).state,'error');
});

test('unknown fake mode does not retire a real-page collision',()=>{
 assert.equal(fakeSaveFeedback([collision],{...disabledRealPage,fake_main_enabled:undefined}).state,'error');
});
