import {test} from 'node:test';
import assert from 'node:assert/strict';
import {schemeProblems} from '../src/redirectScheme.ts';
import {graphCardAction,redirectChain,redirectBranch,unattachedGraphDomains,arrangeRedirectGraph,extendedBoardHeight,routeKey} from '../src/redirectGraphLayout.ts';
const row=(url,value)=>({url,value});

test('chain follows redirects to Main and leaves siblings out',()=>{
 const result=redirectChain('https://www.drop.test/',[row('drop.test','new.test'),row('new.test','main.test'),row('other.test','main.test')],'main.test');
 assert.deepEqual([...result.nodes],['drop.test','new.test','main.test']);assert.deepEqual([...result.links],['drop.test>new.test','new.test>main.test']);assert.equal(result.reachesMain,true);assert.equal(result.cycle,false);
});
test('incomplete paths do not claim to reach Main',()=>{const r=redirectChain('drop.test',[row('drop.test','end.test')],'main.test');assert.equal(r.reachesMain,false);assert.deepEqual([...r.nodes],['drop.test','end.test']);});
test('cycle tracing terminates and records the complete visible loop',()=>{const r=redirectChain('a.test',[row('a.test','b.test'),row('b.test','a.test')],'main.test');assert.equal(r.cycle,true);assert.equal(r.nodes.size,2);assert.equal(r.links.size,2);assert.equal(r.reachesMain,false);});
test('Main ends tracing even if malformed data contains its outgoing redirect',()=>{assert.equal(redirectChain('main.test',[row('main.test','bad.test')],'main.test').links.size,0);});
test('expansion adds one visible viewport using board coordinates at every zoom',()=>{assert.equal(extendedBoardHeight(1200,600,.5),2400);assert.equal(extendedBoardHeight(1200,600,2),1500);assert.equal(extendedBoardHeight(99999,600,1),100000);});
function assertNoOverlaps(layout,main){const boxes=Object.entries(layout.positions).map(([key,p])=>({...p,key,w:key==='main:'+main?360:280,h:key==='main:'+main?100:112}));for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y,`Overlap: ${a.key} / ${b.key}`);}}
test('sorting places each source below its destination and keeps chains together',()=>{const r=arrangeRedirectGraph(['main.test','new.test','drop.test'],[row('drop.test','new.test'),row('new.test','main.test')],'main.test',1400);assert.ok(r.positions['drop.test'].y>r.positions['new.test'].y);assert.ok(r.positions['new.test'].y>r.positions['main:main.test'].y);assertNoOverlaps(r,'main.test');});
test('large branching networks pack without overlap and do not mutate real redirects',()=>{const names=['main.test'],rows=[];for(let n=0;n<20;n++){names.push(`new${n}.test`);rows.push(row(`new${n}.test`,'main.test'));for(let d=0;d<3;d++){names.push(`drop${n}-${d}.test`);rows.push(row(`drop${n}-${d}.test`,`new${n}.test`));}}const before=JSON.stringify(rows);const result=arrangeRedirectGraph(names,rows,'main.test',1500);assert.equal(Object.keys(result.positions).length,81);assert.equal(JSON.stringify(rows),before);assertNoOverlaps(result,'main.test');assert.ok(result.width<1600);});
test('sorting keeps disconnected domains and malformed cycles visible exactly once',()=>{const names=['a.test','b.test','main.test','alone.test'];const result=arrangeRedirectGraph(names,[row('a.test','b.test'),row('b.test','a.test')],'main.test',900);assert.equal(Object.keys(result.positions).length,4);assertNoOverlaps(result,'main.test');});
test('sorting respects resized cards when separating siblings and redirect levels',()=>{const sizes={'main.test':{width:500,height:180},'a.test':{width:600,height:220},'b.test':{width:420,height:160}};const layout=arrangeRedirectGraph(Object.keys(sizes),[row('a.test','main.test'),row('b.test','main.test')],'main.test',1600,sizes);const main=layout.positions['main:main.test'],a=layout.positions['a.test'],b=layout.positions['b.test'];assert.ok(a.y>=main.y+180);assert.ok(b.y>=main.y+180);assert.ok(a.x+600<=b.x||b.x+420<=a.x||a.y+220<=b.y||b.y+160<=a.y);});
test('sorting is stable regardless of previous card order and aliases',()=>{const names=['www.drop.test','main.test','new.test'];const rows=[row('drop.test','https://new.test/path/'),row('new.test','main.test')];assert.deepEqual(arrangeRedirectGraph(names,rows,'www.main.test',1400),arrangeRedirectGraph([...names].reverse(),rows,'main.test',1400));assert.equal(routeKey('www.drop.test','https://new.test/'),'drop.test>new.test');});


test('moving a middle domain highlights every incoming subchain and its path to Main',()=>{
 const rows=[row('tiny.test','drop.test'),row('drop.test','new.test'),row('other-drop.test','new.test'),row('new.test','middle.test'),row('middle.test','main.test'),row('sibling.test','middle.test'),row('other.test','main.test')];
 const result=redirectBranch('www.new.test',rows,'main.test');
 assert.deepEqual([...result.nodes].sort(),['drop.test','main.test','middle.test','new.test','other-drop.test','tiny.test']);
 assert.equal(result.links.size,5);assert.equal(result.links.has('tiny.test>drop.test'),true);assert.equal(result.links.has('other-drop.test>new.test'),true);assert.equal(result.nodes.has('sibling.test'),false);assert.equal(result.nodes.has('other.test'),false);assert.equal(result.reachesMain,true);
});
test('moving Main highlights all its redirect branches but excludes disconnected domains',()=>{
 const result=redirectBranch('main.test',[row('drop.test','new.test'),row('new.test','main.test'),row('other.test','main.test'),row('alone.test','outside.test')],'main.test');
 assert.deepEqual([...result.nodes].sort(),['drop.test','main.test','new.test','other.test']);assert.equal(result.links.size,3);
});
test('incoming cycles terminate without losing their visible links',()=>{
 const result=redirectBranch('a.test',[row('a.test','b.test'),row('b.test','a.test'),row('drop.test','b.test')],'main.test');
 assert.equal(result.cycle,true);assert.equal(result.nodes.size,3);assert.equal(result.links.size,3);
});
test('an invalid outgoing Main redirect never merges unrelated branches into the active subtree',()=>{
 const result=redirectBranch('new.test',[row('new.test','main.test'),row('main.test','new.test'),row('other.test','main.test')],'main.test');
 assert.equal(result.nodes.has('other.test'),false);assert.equal(result.links.has('main.test>new.test'),false);
});

test('red warning includes only visible domains without a complete path to Main',()=>{const result=unattachedGraphDomains(['main.test','direct.test','indirect.test','alone.test','cycle-a.test','cycle-b.test'],[row('direct.test','main.test'),row('indirect.test','direct.test'),row('cycle-a.test','cycle-b.test'),row('cycle-b.test','cycle-a.test')],'main.test');assert.deepEqual([...result].sort(),['alone.test','cycle-a.test','cycle-b.test']);});
test('removing the middle edge marks its entire incoming subtree as disconnected',()=>{const names=['main.test','new.test','drop.test','tiny.test'];const rows=[row('new.test','main.test'),row('drop.test','new.test'),row('tiny.test','drop.test')];assert.equal(unattachedGraphDomains(names,rows,'main.test').size,0);assert.deepEqual([...unattachedGraphDomains(names,rows.slice(1),'main.test')].sort(),['drop.test','new.test','tiny.test']);});
test('restoring a path clears red warnings, including www aliases',()=>{assert.equal(unattachedGraphDomains(['www.drop.test','main.test'],[row('drop.test','https://www.main.test/')],'main.test').size,0);});


test('a newreg receiving an incoming redirect can immediately start its next hop',()=>{assert.equal(graphCardAction('new.test',[row('drop.test','new.test')],'main.test'),'connect');});
test('a domain already forwarding traffic inspects by body click but connects by plus',()=>{const rows=[row('new.test','next.test')];assert.equal(graphCardAction('new.test',rows,'main.test'),'inspect');assert.equal(graphCardAction('new.test',rows,'main.test',{plus:true}),'connect');});
test('an in-progress connection can choose a newreg that already has an outgoing redirect',()=>{assert.equal(graphCardAction('next.test',[row('next.test','main.test')],'main.test',{connecting:true}),'connect');});
test('hand zone always inspects the branch and never accidentally connects',()=>{assert.equal(graphCardAction('new.test',[],'main.test',{branch:true,connecting:true}),'branch');});
test('Main remains inspectable while a free chain endpoint starts a connection',()=>{assert.equal(graphCardAction('main.test',[],'main.test'),'inspect');assert.equal(graphCardAction('www.new.test',[row('drop.test','new.test')],'main.test'),'connect');});

// Main endpoints retain their paths through graph editing and saved board snapshots.
const targets=await import('../src/redirectGraphLayout.ts');
test('Main root and saved inner targets render as separate endpoints on one real domain',()=>{
 const domains=['www.main.test','root-source.test','inner-source.test'];
 const rows=[row('root-source.test','main.test'),row('inner-source.test','https://www.main.test/branze/')];
 const before=JSON.stringify(domains),result=targets.redirectGraphNodes(domains,rows,'www.main.test',[]);
 assert.deepEqual(result.nodes,['www.main.test','root-source.test','inner-source.test','www.main.test/branze/']);
 assert.equal(result.linked.has('main.test/branze/'),true);assert.equal(JSON.stringify(domains),before);
 assert.equal(targets.graphPositionKey('https://MAIN.test/','www.main.test'),'main:main.test');
 assert.equal(targets.graphPositionKey('https://www.MAIN.test/branze/','main.test'),'main:main.test/branze/');
});
test('the inner Main endpoint highlights its own incoming branch without the root branch',()=>{
 const rows=[row('root-source.test','main.test'),row('inner-source.test','www.main.test/branze/'),row('drop.test','inner-source.test')];
 const inner=redirectBranch('main.test/branze/',rows,'main.test'),root=redirectBranch('main.test',rows,'main.test');
 assert.deepEqual([...inner.nodes].sort(),['drop.test','inner-source.test','main.test/branze/']);
 assert.deepEqual([...root.nodes].sort(),['main.test','root-source.test']);
 assert.equal(inner.reachesMain,true);assert.equal(inner.links.has('root-source.test>main.test'),false);
});
test('Main alias positions and sizes survive board JSON round trips without collapsing paths',()=>{
 const rows=[row('a.test','main.test'),row('b.test','main.test/branze/')];
 const names=targets.redirectGraphNodes(['main.test','a.test','b.test'],rows,'main.test',['main.test/branze/']).nodes;
 const layout=arrangeRedirectGraph(names,rows,'main.test',1800,{'main.test/branze/':{width:410,height:150}});
 const board=JSON.parse(JSON.stringify({positions:layout.positions,placed:['main.test/branze/'],zoom:1,sizes:{'main.test/branze/':{width:410,height:150}}}));
 assert.notDeepEqual(board.positions['main:main.test'],board.positions['main:main.test/branze/']);
 assert.equal(board.sizes['main.test/branze/'].width,410);
 assert.deepEqual(targets.redirectGraphNodes(['main.test','a.test','b.test'],rows,'main.test',board.placed).nodes,names);
 assert.ok(board.positions['b.test'].y>=board.positions['main:main.test/branze/'].y+150);
});
test('editing one Main target keeps other incoming destinations and originals unchanged',()=>{
 const rows=[{...row('root.test','main.test'),id:'root',original:'root.test',expected:{rows:[row('root.test','main.test')]}},{...row('inner.test','main.test/branze/'),id:'inner',original:'inner.test',expected:{rows:[row('inner.test','main.test/branze/')]}},row('other.test','main.test/other/')];
 const next=targets.retargetGraphDestination(rows,'main.test','www.main.test/branze/','main.test/brands/');
 assert.equal(next[0],rows[0]);assert.equal(next[2],rows[2]);assert.equal(next[1].value,'main.test/brands/');
 assert.equal(next[1].original,'inner.test');assert.equal(next[1].expected,rows[1].expected);assert.equal(rows[1].value,'main.test/branze/');
});
test('repeated graph callbacks preserve every incoming edit in the same persisted draft batch',()=>{
 const baseline=['a.test','b.test','root.test'].map(url=>({...row(url,url==='root.test'?'main.test':'main.test/branze/'),id:url,original:url,expected:{rows:[row(url,url==='root.test'?'main.test':'main.test/branze/')]}}));
 const desired=targets.retargetGraphDestination(baseline,'main.test','main.test/branze/','main.test/brands/');
 let draft=baseline;for(let i=0;i<baseline.length;i++)if(desired[i]!==baseline[i])draft=targets.connectGraphDraft(draft,baseline[i].url,desired[i].value,()=>{throw new Error('Existing row must not be duplicated');});
 const restored=JSON.parse(JSON.stringify(draft));
 assert.deepEqual(restored.map(r=>r.value),['main.test/brands/','main.test/brands/','main.test']);
 assert.deepEqual(restored.map(r=>r.expected.rows[0].value),['main.test/branze/','main.test/branze/','main.test']);
 assert.equal(restored.length,baseline.length);assert.deepEqual(schemeProblems(restored,['main.test','a.test','b.test','root.test'],{},'main.test'),[]);
});
test('new graph connections keep the chosen Main path rather than the bare host',()=>{
 const draft=targets.connectGraphDraft([], 'drop.test','www.main.test/branze/',(url,value)=>({id:'new',url,value,original:'',expected:{rows:[]}}));
 assert.equal(draft[0].value,'www.main.test/branze/');assert.equal(draft[0].expected.rows.length,0);
});
test('new Main targets use the selected project inner path while edited aliases use their own path',()=>{
 assert.equal(targets.defaultMainTargetPath('main.test','/real-inner/'),'/real-inner/');
 assert.equal(targets.defaultMainTargetPath('main.test/other/','/real-inner/'),'/other/');
 assert.equal(targets.defaultMainTargetPath('main.test/other/','/real-inner/',true),'/real-inner/');
});
test('target path validation keeps case, filenames and the entered trailing slash',()=>{
 assert.equal(targets.mainTargetAddress('www.main.test',' /Branze/ '),'www.main.test/Branze/');
 assert.equal(targets.mainTargetAddress('main.test','/home.html'),'main.test/home.html');
 assert.equal(targets.mainTargetAddress('main.test','/'),'main.test');
});
test('target paths reject external addresses and network paths',()=>{
 assert.throws(()=>targets.mainTargetPath('https://evil.test/branze/'));
 assert.throws(()=>targets.mainTargetPath('//evil.test/branze/'));
});
test('target paths reject traversal and encoded path normalization',()=>{
 assert.throws(()=>targets.mainTargetPath('/one/../two/'));
 assert.throws(()=>targets.mainTargetPath('/one/%2e%2e/two/'));
 assert.throws(()=>targets.mainTargetPath('/one%2ftwo/'));
});
test('target paths reject whitespace, query strings and fragments',()=>{
 assert.throws(()=>targets.mainTargetPath('/two words/'));
 assert.throws(()=>targets.mainTargetPath('/branze/?next=other'));
 assert.throws(()=>targets.mainTargetPath('/branze/#top'));
});
test('a placed Main copy adds no domain redirect or network domain',()=>{
 const domains=['main.test','drop.test'],rows=[];
 const copied=targets.redirectGraphNodes(domains,rows,'main.test',['main.test/branze/']);
 assert.deepEqual(copied.nodes,['main.test','main.test/branze/']);
 assert.deepEqual(rows,[]);assert.deepEqual(domains,['main.test','drop.test']);
 assert.equal(unattachedGraphDomains(copied.nodes,rows,'main.test').size,0);
});

test('new Main copies avoid existing endpoint controls and resized source cards',()=>{
 const size={width:360,height:100};
 const occupied=[{x:60,y:40,...size},{x:480,y:40,...size},{x:420,y:340,width:700,height:170}];
 const next=targets.freeGraphTargetPoint({x:460,y:40},size,occupied);
 assert.deepEqual(next,{x:460,y:164});
 for(const box of occupied)assert.ok(next.x+size.width<=box.x||box.x+box.width<=next.x||next.y+size.height<=box.y||box.y+box.height<=next.y);
});
