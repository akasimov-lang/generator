import React from 'react';
import {createRoot} from 'react-dom/client';
import {RedirectWorkspace} from '../src/RedirectWorkspace';
import '../src/styles/global.css';
import '../src/styles/template-generator.css';
import '../src/styles/network-settings.css';
import {FakeRedirectControls} from '../src/FakeRedirectControls';
const domains=['main.test','root-source.test','inner-a.test','inner-b.test','spare.test'];
const seed=[{url:'root-source.test',value:'main.test'},{url:'inner-a.test',value:'main.test/branze/'},{url:'inner-b.test',value:'main.test/branze/'}];
const scope='graph-validation';
const board={placed:['spare.test'],zoom:1,positions:{'main:main.test':{x:60,y:40},'main:main.test/branze/':{x:480,y:40},'root-source.test':{x:60,y:340},'inner-a.test':{x:420,y:340},'inner-b.test':{x:780,y:340},'spare.test':{x:60,y:550}}};
if(!localStorage.getItem('graph-test-initialized')){
 for(const field of ['placed','positions'])localStorage.setItem(`redirect-${field==='positions'?'layout':field}:${scope}`,JSON.stringify(board[field]));
 localStorage.setItem('graph-test-initialized','yes');
}
window.fixture={calls:[],domains,seed};
function SettingsFixture(){return <main className="projectNetworkPanel" style={{padding:20}}><div className="networkFieldWithCaption"><label style={{display:'block',width:'100%'}}>Альтернейты<textarea rows={3} style={{width:'100%',display:'block'}}/></label><small className="muted networkFieldCaption">Вне поля или Enter — сохранить · Shift+Enter — новая строка</small></div><FakeRedirectControls paths={['/old/','/branze/','/resources/']} current="/branze/" canon="main.test" enabled={false} disabled={false} available groups={[]} journalHref="/project-logs/main.test/" onToggle={async()=>true} onSave={async()=>true}/><div className="networkFieldWithCaption"><label>Путь фейковой главной<input placeholder="/events/"/></label><small className="muted networkFieldCaption">Вне поля или Enter — создать и назначить</small></div></main>;}
function Harness(){const[rows,setRows]=React.useState(seed);const live=React.useRef(seed);return <div className="redirectFullscreen"><RedirectWorkspace domains={domains} redirects={rows} revision="fixture-revision" available disabled={false} canon="main.test" types={{'spare.test':'drop'}} schema scope={scope} selectedInnerPath="/branze/" onRetargetMain={async()=>false} onSave={async(edit,revision)=>{window.fixture.calls.push({edit,revision});live.current=live.current.map(row=>row.url===edit.redirect_source?{url:row.url,value:edit.redirect_target}:row);setRows([...live.current]);return true;}}/></div>;}
createRoot(document.getElementById('root')).render(new URLSearchParams(location.search).has('settings')?<SettingsFixture/>:<Harness/>);
