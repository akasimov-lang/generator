import assert from 'node:assert/strict';
import {test} from 'node:test';
import {FakeMainQueue} from '../src/fakeMainQueue.ts';
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const snapshot=(items=[])=>({items,limit:10,active_count:items.length,network:null});
const queued=(id,path,action='delete')=>({id,path,action,status:'queued',message:'В очереди',operation_ids:[id]});

test('request lost before server acceptance retries automatically with the same id',async()=>{
 const posts=[];
 const queue=new FakeMainQueue('site',async(path,options)=>{
  if(options?.method!=='POST')return snapshot();
  const body=JSON.parse(options.body);posts.push(body);
  if(posts.length===1)throw Error('server restarting');
  return snapshot([queued(body.request_id,body.path,'create')]);
 });
 queue.enqueue('create','/_ABOUT.html');await settle();
 await queue.refresh();await settle();
 assert.equal(posts.length,2);assert.deepEqual(posts[0],posts[1]);
 assert.equal(queue.items[0].status,'queued');assert.equal(queue.count,1);
});

test('failed queue reads do not retry; repeated failures back off',async()=>{
 let now=100,readsFail=true,posts=0;
 const queue=new FakeMainQueue('site',async(path,options)=>{
  if(options?.method!=='POST'){if(readsFail)throw Error('unavailable');return snapshot();}
  posts++;throw Error('unavailable');
 },()=>now);
 queue.enqueue('create','new');await settle();
 await queue.refresh();assert.equal(posts,1);
 readsFail=false;await queue.refresh();await settle();assert.equal(posts,2);
 await queue.refresh();await settle();assert.equal(posts,2);
 now+=5000;await queue.refresh();await settle();assert.equal(posts,3);
});

test('polling continues during another field save without restoring stale network',async()=>{
 const queue=new FakeMainQueue('site',async()=>({...snapshot([queued('receipt','/new/')]),network:{revision:'old'}}));
 queue.setNetworkBusy(true);await queue.refresh();
 assert.equal(queue.count,1);assert.equal(queue.server.network,null);
});

test('validation rejection is terminal and is not retried automatically',async()=>{
 let posts=0;
 const queue=new FakeMainQueue('site',async(path,options)=>{
  if(options?.method!=='POST')return snapshot();
  posts++;throw Object.assign(Error('invalid path'),{statusCode:422});
 });
 queue.enqueue('create','new');await settle();await queue.refresh();
 assert.equal(posts,1);assert.equal(queue.items[0].status,'failed');
});

test('ten rapid clicks are accepted without waiting for remote deletion; eleventh is refused',async()=>{
 let unblock;const calls=[],items=[];
 const queue=new FakeMainQueue('site',async(path,options)=>{
  const body=JSON.parse(options.body);calls.push(body);
  if(calls.length===1)await new Promise(resolve=>{unblock=resolve;});
  items.push(queued(body.request_id,body.path));return snapshot([...items]);
 });
 for(let i=0;i<10;i++)assert.equal(queue.enqueue('delete',`/path-${i}/`),true);
 assert.equal(queue.count,10);assert.equal(queue.enqueue('delete','/eleven/'),false);
 assert.equal(calls.length,1);unblock();await settle();
 assert.equal(calls.length,10);assert.equal(queue.count,10);
 assert.equal(queue.enqueue('delete','/path-0/'),false);
});

test('create first click enqueues even while a deletion is waiting for Webdev',async()=>{
 const items=[queued('old','/old/')],calls=[];
 const queue=new FakeMainQueue('site',async(path,options)=>{
  if(options?.method!=='POST')return snapshot(items);
  const body=JSON.parse(options.body);calls.push(body);items.push(queued(body.request_id,body.path,body.action));return snapshot(items);
 });
 await queue.refresh();assert.equal(queue.enqueue('create','resources'),true);await settle();
 assert.equal(calls.length,1);assert.equal(calls[0].action,'create');assert.equal(calls[0].path,'/resources');
 assert.equal(queue.busyPath('/resources'),true);
});

test('lost enqueue response is reconciled by polling without sending a second operation',async()=>{
 const items=[];let posts=0;
 const queue=new FakeMainQueue('site',async(path,options)=>{
  if(options?.method!=='POST')return snapshot(items);
  posts++;const body=JSON.parse(options.body);items.push(queued(body.request_id,body.path));throw Error('timeout');
 });
 queue.enqueue('delete','/old/');await settle();assert.equal(queue.items[0].status,'unconfirmed');
 await queue.refresh();assert.equal(queue.items[0].status,'queued');assert.equal(posts,1);assert.equal(queue.count,1);
});

test('retry preserves request id after uncertain enqueue and cannot duplicate queued work',async()=>{
 const calls=[];
 const queue=new FakeMainQueue('site',async(path,options)=>{
  const body=JSON.parse(options.body);calls.push(body);if(calls.length===1)throw Error('timeout');
  return snapshot([queued(body.request_id,body.path)]);
 });
 queue.enqueue('delete','/old/');await settle();queue.retry(queue.items[0].id);await settle();
 assert.equal(calls.length,2);assert.equal(calls[0].request_id,calls[1].request_id);
 assert.equal(queue.count,1);
});

test('stale polling response cannot discard a just-enqueued path',async()=>{
 let resolveRead;
 const queue=new FakeMainQueue('site',async(path,options)=>{
  if(options?.method!=='POST')return new Promise(resolve=>{resolveRead=resolve;});
  const body=JSON.parse(options.body);return snapshot([queued(body.request_id,body.path)]);
 });
 const reading=queue.refresh();queue.enqueue('delete','/old/');await settle();resolveRead(snapshot());await reading;
 assert.equal(queue.busyPath('/old/'),true);assert.equal(queue.count,1);
});

test('other field loading does not block enqueue and its stale network snapshot is discarded',async()=>{
 let unblock;let posts=0;
 const queue=new FakeMainQueue('site',async(path,options)=>{
  if(options?.method!=='POST')return snapshot();
  posts++;const body=JSON.parse(options.body);await new Promise(resolve=>{unblock=resolve;});
  return {...snapshot([queued(body.request_id,body.path,'create')]),network:{revision:'stale'}};
 });
 queue.setNetworkBusy(true);
 assert.equal(queue.enqueue('create','resources'),true);assert.equal(posts,1);
 unblock();await settle();assert.equal(queue.server.network,null);assert.equal(queue.count,1);
});


test('enqueue response arriving after another field finished saving cannot restore stale network data',async()=>{
 let unblock;
 const queue=new FakeMainQueue('site',async(path,options)=>{
  const body=JSON.parse(options.body);await new Promise(resolve=>{unblock=resolve;});
  return {...snapshot([queued(body.request_id,body.path)]),network:{revision:'stale'}};
 });
 queue.enqueue('delete','old');
 queue.setNetworkBusy(true);queue.setNetworkBusy(false);
 unblock();await settle();
 assert.equal(queue.server.network,null);assert.equal(queue.count,1);
});

test('creation queue preserves a path without a trailing slash',async()=>{
 const calls=[];
 const queue=new FakeMainQueue('site',async(path,options)=>{const body=JSON.parse(options.body);calls.push(body);return snapshot([queued(body.request_id,body.path,'create')]);});
 assert.equal(queue.enqueue('create',' /index.php '),true);
 await settle();
 assert.equal(calls[0].path,'/index.php');
 assert.equal(queue.items[0].path,'/index.php');
});

test('uncertain submission can be cancelled without repeating creation',async()=>{
 const calls=[];
 const queue=new FakeMainQueue('site',async(path,options)=>{
  calls.push(path);const body=JSON.parse(options.body);
  if(!path.endsWith('/cancel'))throw Error('timeout');
  return snapshot([{...queued(body.request_id,body.path,'create'),status:'cancelled',message:'Отправка удалена.'}]);
 });
 queue.enqueue('create','/new/');await settle();const id=queue.items[0].id;
 await queue.cancel(id);queue.retry(id);
 assert.equal(queue.count,0);assert.equal(queue.items[0].status,'cancelled');assert.equal(calls.length,2);
});

test('late enqueue response cannot resurrect a confirmed cancellation',async()=>{
 let reply;
 const queue=new FakeMainQueue('site',async(path,options)=>{
  const body=JSON.parse(options.body),item=queued(body.request_id,body.path,'create');
  if(path.endsWith('/cancel'))return snapshot([{...item,status:'cancelled'}]);
  return new Promise(resolve=>{reply=()=>resolve(snapshot([item]));});
 });
 queue.enqueue('create','/late/');const id=queue.items[0].id;
 await queue.cancel(id);reply();await settle();
 assert.equal(queue.items[0].status,'cancelled');assert.equal(queue.count,0);
});

test('existing fake page selection uses durable queue',async()=>{
 let action;
 const queue=new FakeMainQueue('site',async(path,options)=>{
  const body=JSON.parse(options.body);action=body.action;
  return snapshot([queued(body.request_id,body.path,body.action)]);
 });
 queue.enqueue('select','/existing/');await settle();assert.equal(action,'select');
});

test('a hung poll expires and a later read observes the completed server job',async()=>{
 let reads=0,signal;
 const done={...queued('receipt','/existing/','create'),status:'completed'};
 const queue=new FakeMainQueue('site',async(path,options)=>{reads++;signal=options?.signal;if(reads===1)return new Promise(()=>{});return snapshot([done]);},Date.now,5);
 queue.server=snapshot([queued('receipt','/existing/','create')]);
 const read=queue.refresh();await new Promise(resolve=>setTimeout(resolve,15));await read;
 assert.equal(signal.aborted,true);assert.equal(queue.count,1);
 await queue.refresh();assert.equal(queue.count,0);assert.equal(queue.items[0].status,'completed');
});

test('a hung enqueue recovers its terminal receipt without another creation request',async()=>{
 let posts=0,submitted;
 const queue=new FakeMainQueue('site',async(path,options)=>{
  if(options?.method==='POST'){posts++;submitted=JSON.parse(options.body);return new Promise(()=>{});}
  return snapshot([{...queued(submitted.request_id,submitted.path,'create'),status:'failed',message:'Existing real page'}]);
 },Date.now,5);
 queue.enqueue('create','/branze/');await new Promise(resolve=>setTimeout(resolve,15));
 assert.equal(queue.items[0].status,'unconfirmed');await queue.refresh();
 assert.equal(posts,1);assert.equal(queue.count,0);assert.equal(queue.items[0].status,'failed');
});
