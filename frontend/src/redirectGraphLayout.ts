type RedirectRow={url:string;value:string};
const host=(value:string)=>{try{return new URL(value.includes('://')?value.replace(/\s/g,''):'https://'+value.replace(/\s/g,'')).hostname.toLowerCase().replace(/^www\./,'');}catch{return '';}};
type Point={x:number;y:number};
/** A path on Main is its own visual destination; it is still the same real domain. */
export function graphAddressSuffix(value:string) {
  const raw=value.trim().replace(/^https?:\/\//i,'').replace(/^\/+/,''),index=raw.search(/[/?#]/);
  const suffix=index<0?'':raw.slice(index);
  return suffix==='/'?'':suffix;
}
export function graphDestinationKey(value:string,canon:string) {
  const name=host(value);
  return name+(name&&name===host(canon)?graphAddressSuffix(value):'');
}
export const routeKey=(from:string,to:string)=>`${host(from)}>${host(to)}${graphAddressSuffix(to)}`;
export const graphPositionKey=(value:string,canon:string)=>host(value)===host(canon)?`main:${graphDestinationKey(value,canon)}`:host(value);

/** Keep the root and each explicitly used Main path visible without adding network entities. */
export function redirectGraphNodes(domains:string[],rows:RedirectRow[],canon:string,placed:string[]) {
  const all:string[]=[],seen=new Set<string>(),main=host(canon);
  for(const domain of [canon,...domains,...rows.flatMap(r=>[r.url,host(r.value)])]) {
    const name=host(domain);if(!name||seen.has(name))continue;seen.add(name);all.push(domain);
  }
  const linked=new Set(rows.flatMap(r=>[host(r.url),graphDestinationKey(r.value,canon)]));
  const manual=new Set(placed.map(d=>graphDestinationKey(d,canon)));
  const nodes=all.filter(d=>host(d)===main||linked.has(host(d))||manual.has(host(d)));
  const aliases=new Map<string,string>();
  for(const value of [...rows.map(r=>r.value),...placed]) {
    if(!main||host(value)!==main||!graphAddressSuffix(value))continue;
    const key=graphDestinationKey(value,canon);aliases.set(key,canon+graphAddressSuffix(value));
  }
  nodes.push(...aliases.values());
  const visible=new Set(nodes.map(host));
  return {nodes,unused:domains.filter(d=>!visible.has(host(d))),linked};
}

/** Place a new visual target below collisions so its controls remain reachable. */
export function freeGraphTargetPoint(start:Point,size:{width:number;height:number},occupied:(Point&{width:number;height:number})[]) {
  const point={...start};
  for(let attempt=0;attempt<=occupied.length;attempt++){
    const collisions=occupied.filter(box=>point.x<box.x+box.width+20&&point.x+size.width+20>box.x&&point.y<box.y+box.height+20&&point.y+size.height+20>box.y);
    if(!collisions.length)return point;
    point.y=Math.max(...collisions.map(box=>box.y+box.height))+24;
  }
  return point;
}
/** Reject URL/normalization tricks; preserve a deliberately entered final slash. */
export function mainTargetPath(value:string) {
  const path=value.trim();
  if(!path)return '/';
  if(!path.startsWith('/')||path.startsWith('//')||/[\\\s?#\u0000-\u001f\u007f]/.test(path)||/%(?:2f|5c|00|0[ad])/i.test(path))throw new Error('Укажите внутренний путь от / без домена, пробелов, параметров и якоря.');
  let decoded:string;try{decoded=decodeURIComponent(path);}catch{throw new Error('Проверьте кодирование внутреннего пути.');}
  if(decoded.split('/').some(part=>part==='.'||part==='..')||decoded.includes('//')||/[\\\s?#\u0000-\u001f\u007f]/.test(decoded))throw new Error('Путь не должен содержать переходы . или .., двойные слеши и скрытые разделители.');
  return path;
}
export function defaultMainTargetPath(domain:string,selectedInnerPath:string,copy=false) {
  const current=copy?'':graphAddressSuffix(domain);
  if(current)return current;
  try{return mainTargetPath(selectedInnerPath||'/');}catch{return '/';}
}
export function mainTargetAddress(canon:string,path:string) {
  const suffix=mainTargetPath(path);
  return canon+(suffix==='/'?'':suffix);
}
/** Changes only incoming redirects to this exact visual destination. */
export function retargetGraphDestination<T extends RedirectRow>(rows:T[],canon:string,previous:string,next:string) {
  const key=graphDestinationKey(previous,canon);
  return rows.map(row=>graphDestinationKey(row.value,canon)===key&&graphDestinationKey(row.value,canon)!==graphDestinationKey(next,canon)?{...row,value:next}:row);
}
/** Functional draft updates keep multiple incoming changes in one coherent save batch. */
export function connectGraphDraft<T extends RedirectRow>(rows:T[],from:string,to:string,create:(from:string,to:string)=>T) {
  const index=rows.findIndex(row=>host(row.url)===host(from));
  return index>=0?rows.map((row,i)=>i===index?{...row,value:to,removed:false}:row):[...rows,create(from,to)];
}
/** Follow outgoing redirects only: siblings sharing Main are not part of this path. */
export function redirectChain(domain:string,rows:RedirectRow[],canon:string) {
  const edges=new Map(rows.map(r=>[host(r.url),r]));
  const nodes=new Set<string>(),links=new Set<string>();
  let current=graphDestinationKey(domain,canon),cycle=false;
  const main=host(canon);
  while(current){
    if(nodes.has(current)){cycle=true;break;}
    nodes.add(current);
    if(host(current)===main)break;
    const row=edges.get(host(current));if(!row)break;
    const target=graphDestinationKey(row.value,canon);if(!target)break;
    links.add(routeKey(row.url,row.value));current=target;
  }
  return {nodes,links,cycle,reachesMain:!!main&&[...nodes].some(node=>host(node)===main)};
}
/** Incoming subtree of the active domain, plus its outgoing path to Main. */
export function redirectBranch(domain:string,rows:RedirectRow[],canon:string) {
  const result=redirectChain(domain,rows,canon),start=graphDestinationKey(domain,canon),main=host(canon);
  const incoming=new Map<string,RedirectRow[]>();
  for(const row of rows){const from=host(row.url),to=graphDestinationKey(row.value,canon);if(!from||!to||from===main)continue;incoming.set(to,[...(incoming.get(to)||[]),row]);}
  const pending=start?[start]:[],visited=new Set<string>();
  while(pending.length){const current=pending.pop()!;if(visited.has(current))continue;visited.add(current);
    for(const row of incoming.get(current)||[]){const from=host(row.url);result.nodes.add(from);result.links.add(routeKey(row.url,row.value));pending.push(from);}
  }
  return result;
}
/** Reverse reachability keeps cyclic, incomplete and isolated paths disconnected. */
export function unattachedGraphDomains(domains:string[],rows:RedirectRow[],canon:string) {
  const main=host(canon),incoming=new Map<string,string[]>();
  for(const row of rows){const from=host(row.url),to=graphDestinationKey(row.value,canon);if(from&&to)incoming.set(to,[...(incoming.get(to)||[]),from]);}
  const reached=new Set<string>(),pending=main?[...new Set([main,...domains.filter(d=>host(d)===main).map(d=>graphDestinationKey(d,canon))])]:[];
  while(pending.length){const current=pending.pop()!;if(reached.has(current))continue;reached.add(current);pending.push(...(incoming.get(current)||[]));}
  return new Set(domains.map(d=>graphDestinationKey(d,canon)).filter(name=>name&&!reached.has(name)));
}
export function extendedBoardHeight(current:number,viewport:number,zoom:number) {
  return Math.min(100000,Math.ceil(current+Math.max(1,viewport)/zoom));
}
type Block={width:number;height:number;positions:Record<string,Point>};
/** Pack redirect trees by destination. Each subtree occupies its own rectangle. */
export function arrangeRedirectGraph(domains:string[],rows:RedirectRow[],canon:string,viewportWidth:number,sizes:Record<string,{width:number;height:number}>={}) {
  const main=host(canon),names=[...new Set(domains.map(d=>graphDestinationKey(d,canon)).filter(Boolean))].sort();
  const included=new Set(names),parent=new Map<string,string>();
  for(const r of rows){const from=host(r.url),to=graphDestinationKey(r.value,canon);if(from!==main&&from!==to&&included.has(from)&&included.has(to))parent.set(from,to);}
  const children=new Map<string,string[]>();
  for(const [from,to] of parent)children.set(to,[...(children.get(to)||[]),from]);
  for(const list of children.values())list.sort();
  const gap=28,levelGap=64,margin=32;
  const boardWidth=Math.max(640,viewportWidth-2*margin);
  const branchWidth=Math.max(300,Math.min(640,Math.floor(boardWidth/3)));
  const visited=new Set<string>();
  function pack(blocks:Block[],limit:number):Block {
    let x=0,y=0,rowHeight=0,width=0;const positions:Record<string,Point>={};
    for(const block of blocks){if(x&&x+block.width>limit){x=0;y+=rowHeight+gap;rowHeight=0;}
      for(const [domain,p] of Object.entries(block.positions))positions[domain]={x:p.x+x,y:p.y+y};
      width=Math.max(width,x+block.width);rowHeight=Math.max(rowHeight,block.height);x+=block.width+gap;
    }
    return {positions,width,height:y+rowHeight};
  }
  function tree(domain:string):Block {
    visited.add(domain);const isMain=host(domain)===main,w=sizes[domain]?.width??(isMain?360:280),h=sizes[domain]?.height??(isMain?100:112);
    const blocks:Block[]=[];
    for(const child of children.get(domain)||[])if(!visited.has(child))blocks.push(tree(child));
    const packed=pack(blocks,isMain?boardWidth:branchWidth),width=Math.max(w,packed.width);
    const positions:Record<string,Point>={[domain]:{x:(width-w)/2,y:0}};
    for(const [child,p] of Object.entries(packed.positions))positions[child]={x:p.x+(width-packed.width)/2,y:p.y+h+levelGap};
    return {positions,width,height:h+(blocks.length?levelGap+packed.height:0)};
  }
  const roots=[...(included.has(main)?[main]:[]),...names.filter(n=>n!==main&&!parent.has(n))];
  const trees:Block[]=[];
  for(const root of [...roots,...names])if(!visited.has(root))trees.push(tree(root));
  // Main's component comes first. Detached paths and malformed cycles remain visible.
  const packed=pack(trees,boardWidth);
  return {positions:Object.fromEntries(Object.entries(packed.positions).map(([name,p])=>[host(name)===main?`main:${name}`:name,{x:p.x+margin,y:p.y+margin}])),width:packed.width+2*margin,height:packed.height+2*margin};
}

/** An incoming redirect does not prevent a domain from starting its next hop. */
export function graphCardAction(domain:string,rows:RedirectRow[],canon:string,intent:{connecting?:boolean;plus?:boolean;branch?:boolean}={}) {
  if(intent.branch)return 'branch';
  if(intent.connecting||intent.plus)return 'connect';
  return host(domain)===host(canon)||rows.some(r=>host(r.url)===host(domain))?'inspect':'connect';
}
