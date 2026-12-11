import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/meshopt_decoder.module.js';

const files = ['', '1-house', '2-koenji-shop', '3-shibuya-midrise', '4-minato-skyscraper',
  '5-apartment-mansion', '6-wooden-house', '7-modern-townhouse', '8-apaato', '9-ramen-shop',
  '10-convenience-store', '11-coin-laundry', '12-stop-sign', '13-scramble-glass-corner',
  '14-scramble-dark-glass-store', '15-station-front-screens', '16-center-gai-wedge', '17-silver-cylinder-mall'];
// Shibuya landmarks: the model-space (x, z) direction of each one's signature face and
// the share of the model's height that sits below its roof line (the rest is crown, sign or plant).
const LANDMARK = {13:{f:[1,1],roof:1}, 14:{f:[0,1],roof:.8}, 15:{f:[0,1],roof:.72}, 16:{f:[0,1],roof:.77}, 17:{f:[1,1],roof:1}};
// The Center-gai triangle fills only ~60% of its bounding box, so the wedge uses a contained
// fit solved offline (LP over rotation and aspect): every plan point lies inside SHIBY footprint 458.
LANDMARK[16].fit = {x:-58.37, y:35.34, angle:1.4574, width:25.6, depth:22.8};
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

function nearest(point, path) {
  let best = Infinity, segment = 0, target = path[0];
  for (let i = 1; i < path.length; i++) {
    const [x,y] = path[i-1], dx = path[i][0]-x, dy = path[i][1]-y;
    const t = Math.max(0, Math.min(1, ((point[0]-x)*dx + (point[1]-y)*dy)/(dx*dx+dy*dy || 1)));
    const p = [x+t*dx,y+t*dy], d = Math.hypot(point[0]-p[0],point[1]-p[1]);
    if (d < best) { best = d; segment = i; target = p; }
  }
  return {distance:best,segment,target};
}

// A minimum-area oriented box handles surveying points along a single wall.
function orientedBox(p) {
  let box;
  for (let i=0; i<p.length; i++) {
    const a=p[i], b=p[(i+1)%p.length], angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
    if (a[0]===b[0] && a[1]===b[1]) continue;
    const c=Math.cos(angle), s=Math.sin(angle);
    const u=p.map(([x,y])=>x*c+y*s), v=p.map(([x,y])=>y*c-x*s);
    const u0=Math.min(...u), u1=Math.max(...u), v0=Math.min(...v), v1=Math.max(...v);
    const width=u1-u0, depth=v1-v0, area=width*depth;
    if (box && area>=box.area) continue;
    const uc=(u0+u1)/2, vc=(v0+v1)/2;
    box={x:uc*c-vc*s,y:uc*s+vc*c,width,depth,angle,area};
  }
  return box;
}

// A landmark fills its whole outline and turns its signature face toward the given point.
function landmarkLot(row, target) {
  const {f,fit}=LANDMARK[row.lm];
  if (fit) return {...fit,h:row.h,row,seed:.5,id:row.lm};
  const box=orientedBox(row.p);
  if (!box) return;
  const dx=target[0]-box.x, dy=target[1]-box.y;
  let best;
  for (let k=0; k<4; k++) {
    const a=box.angle+k*Math.PI/2, c=Math.cos(a), s=Math.sin(a);
    const score=(f[0]*c+f[1]*s)*dx+(f[0]*s-f[1]*c)*dy;
    if (!best || score>best.score) best={score,angle:a,width:k%2?box.depth:box.width,depth:k%2?box.width:box.depth};
  }
  return {x:box.x,y:box.y,angle:best.angle,width:best.width,depth:best.depth,h:row.h,row,seed:.5,id:row.lm};
}

function fittedLot(row, path, inside, rect) {
  const {p,h} = row;
  const box=rect||orientedBox(p);
  if (!box || Math.min(box.width,box.depth)<3) return;
  if (rect && box.area<Math.abs(row.area)*.6) return;
  // L-shaped and notched outlines: use their largest inscribed rectangle.
  const retry=()=>{const r=!rect&&inscribed(p,box.angle,inside);return r?fittedLot(row,path,inside,r):undefined;};
  if (!rect && Math.abs(row.area)<box.area*.80) return retry();
  const {x,y}=box;
  if (!inside(x,y,p)) return retry();
  const near=nearest([x,y],path);
  // Face the filming route. Then shrink the rectangle inside clipped corners.
  let angle=box.angle, width=box.width, depth=box.depth;
  const direction=Math.atan2(near.target[1]-y,near.target[0]-x);
  const turns=Math.round((direction-angle+Math.PI/2)/(Math.PI/2));
  angle+=turns*Math.PI/2;
  if (Math.abs(turns)%2) [width,depth]=[depth,width];
  const c=Math.cos(angle), s=Math.sin(angle);
  for (const k of [.96,.89,.81,.73]) {
    if ([-1,0,1].every(u=>[-1,0,1].every(v=>inside(x+k*(c*u*width-s*v*depth)/2,y+k*(s*u*width+c*v*depth)/2,p)))) {
      return {...near,x,y,angle,width:width*k,depth:depth*k,h,row};
    }
  }
  return retry();
}

function inscribed(p,angle,inside) {
  if (p.length>24) return;
  const c=Math.cos(angle), s=Math.sin(angle), q=p.map(([x,y])=>[x*c+y*s,y*c-x*s]);
  const us=[...new Set(q.map(v=>v[0]))].sort((a,b)=>a-b), vs=[...new Set(q.map(v=>v[1]))].sort((a,b)=>a-b);
  let best;
  for (let i=0;i<us.length;i++) for (let j=i+1;j<us.length;j++) for (let k=0;k<vs.length;k++) for (let l=k+1;l<vs.length;l++) {
    const [u0,u1,v0,v1]=[us[i],us[j],vs[k],vs[l]], area=(u1-u0)*(v1-v0);
    if (best && area<=best.area) continue;
    const e=.02*Math.min(u1-u0,v1-v0);
    if (![[u0+e,v0+e],[u1-e,v0+e],[u0+e,v1-e],[u1-e,v1-e],[(u0+u1)/2,(v0+v1)/2]].every(([u,v])=>inside(u,v,q))) continue;
    if (q.some(([u,v])=>u>u0+e && u<u1-e && v>v0+e && v<v1-e)) continue;
    const uc=(u0+u1)/2, vc=(v0+v1)/2;
    best={x:uc*c-vc*s,y:uc*s+vc*c,width:u1-u0,depth:v1-v0,angle,area};
  }
  return best;
}

// Long frontages become a row of roughly square lots so no model is stretched sideways.
function split(lot) {
  const n=Math.min(4,Math.round(lot.width/Math.max(lot.depth,6)/1.15));
  if (n<2) return [lot];
  const c=Math.cos(lot.angle), s=Math.sin(lot.angle), w=lot.width/n;
  return Array.from({length:n},(_,i)=>{const o=(i-(n-1)/2)*w;
    return {...lot,x:lot.x+c*o,y:lot.y+s*o,width:w*.97,seed:(lot.row.seed+i*.382)%1};});
}

function modelFor(name,lot) {
  const {h,width,depth,row}=lot, seed=lot.seed??row.seed;
  if (name==='tower') return h>=28 && h/Math.min(width,depth)>1.05?4:5;
  if (name==='shib') return 3;
  if (name==='xing') {
    if (h>8.5) return [7,2][Math.floor(seed*2)];
    if (width*depth>68) return 8;
    return [1,6,7][Math.floor(seed*3)];
  }
  const shops=[2,9,10,11], heights=[8,7.5,4.4,4.6];
  const score=i=>Math.abs(Math.log(h/heights[i]))*.65+Math.abs(Math.log(width/depth/([1.35,.9,1.5,1.24][i])))*.3+
    .85*((seed*(19+7*i))%1);
  return shops.map((id,i)=>[id,score(i)]).sort((a,b)=>a[1]-b[1])[0][0];
}

function stops(roads,path) {
  const nodes=new Map();
  for (const road of roads.filter(r=>r.t<=2 && r.w>=2.5)) {
    road.p.forEach(([x,y],i)=>{
      const key=x+','+y, legs=nodes.get(key)||new Map();
      for (const j of [i-1,i+1]) if (road.p[j]) {
        const [a,b]=road.p[j],len=Math.hypot(a-x,b-y);
        if (len>1) legs.set(a+','+b,{x,y,dx:(a-x)/len,dy:(b-y)/len,len,w:road.w});
      }
      nodes.set(key,legs);
    });
  }
  const out=[];
  for (const legs of nodes.values()) {
    if (legs.size<3) continue;
    const side=[...legs.values()].filter(a=>a.len>=6).sort((a,b)=>a.w-b.w)[0];
    if (!side || nearest([side.x,side.y],path).distance>33) continue;
    const {x,y,dx,dy,w}=side, setback=Math.max(...[...legs.values()].map(a=>a.w))/2+1;
    out.push({x:x+setback*dx, y:y+setback*dy, dx,dy,w,angle:Math.atan2(dx,-dy)});
  }
  return out;
}

function release(materials) {
  for (const m of materials) {
    for (const t of new Set([m.map,m.normalMap,m.emissiveMap,m.metalnessMap,m.roughnessMap,m.aoMap])) if(t){t.dispose();t.source?.data?.close?.();}
    m.dispose();
  }
}

export async function populate(T,S,path,inside) {
  const {name,gp,detailRows,buildingGeometry}=S;
  const radius={xing:48,koen:32,shib:135,tower:135}[name];
  const candidates=[], landmarks=[];
  for (const row of detailRows) {
    if (row.lm) {const lot=landmarkLot(row,S.C.c);if(lot)landmarks.push(lot);continue;}
    // A screen or rooftop billboard is fixed to this shell's facade and roof height.
    if (row.anchored || nearest(row.center,path).distance>radius || row.h<3) continue;
    if (name==='shib' && (row.h<10 || row.h>66)) continue;
    if (name==='tower' && (row.h<10 || inside(-589,-103,row.p) || inside(1,1,row.p))) continue;
    const lot=fittedLot(row,path,inside);
    if (lot && Math.max(lot.width,lot.depth)<(name==='tower'?75:name==='shib'?52:name==='xing'?40:24))
      candidates.push(...(name==='xing'||name==='koen'?split(lot):[lot]));
  }
  candidates.sort((a,b)=>a.distance-b.distance);
  const groups=new Map(), counts=new Map(), incomplete=new Set();
  // Reserve the closest suitable example of each building class before
  // spending the remaining draw budget on nearby lots.
  const reserved=new Set();
  for(const lot of candidates){
    const id=modelFor(name,lot);
    if(!reserved.has(id)){lot.priority=true;reserved.add(id);}
  }
  if(name==='koen'){
    const wide=[...candidates].filter(l=>!l.priority).sort((a,b)=>
      (a.h*.6-a.width*.25+a.distance*.12)-(b.h*.6-b.width*.25+b.distance*.12))[0];
    if(wide && !reserved.has(10)){wide.priority=true;wide.id=10;}
  }
  candidates.sort((a,b)=>Number(!!b.priority)-Number(!!a.priority)||a.distance-b.distance);
  const add=(id,lot)=>{if(!groups.has(id))groups.set(id,[]);groups.get(id).push(lot);};
  for (const lot of candidates) {
    const sector=name==='tower'?lot.segment:0, n=counts.get(sector)||0;
    if (n>=(name==='tower'?7:name==='shib'?16:name==='xing'?56:18)) {
      incomplete.add(lot.row);
      continue;
    }
    counts.set(sector,n+1);add(lot.id||modelFor(name,lot),lot);
  }
  for(const lot of landmarks)add(lot.id,lot);
  const signs=name==='xing'?stops(S.ROADS,path):[];
  for(const sign of signs) add(12,{...sign,x:sign.x+sign.dy*(sign.w/2+.35),y:sign.y-sign.dx*(sign.w/2+.35)});
  const hide=new Map(), ready=[];
  const loaded=await Promise.all([...groups].map(async ([id,lots])=>{
    let root;
    try {root=(await loader.loadAsync(new URL(files[id]+'.glb',import.meta.url).href)).scene;}
    catch(e){
      console.warn('Unmei building unavailable',files[id],e);
      for(const lot of lots)if(lot.row)incomplete.add(lot.row);
      return;
    }
    return {id,lots,root};
  }));
  // The shared index can only remove a whole footprint. Wait for every
  // model class before deciding which rows may contribute instances.
  for(const group of loaded){
    if(!group)continue;
    const {id,root}=group;
    const lots=group.lots.filter(lot=>!incomplete.has(lot.row));
    const materials=new Set();
    root.updateMatrixWorld(true);
    const size=new T.Box3().setFromObject(root,true).getSize(new T.Vector3());
    const placements=lots.map(l=> {
      const o=new T.Object3D();o.position.set(l.x,0,-l.y);o.rotation.y=l.angle;
      if(LANDMARK[id])o.scale.set(l.width/size.x,l.h/(size.y*LANDMARK[id].roof),l.depth/size.z);
      else if(id!==12){
        // Keep storeys believable: height follows the footprint scale within 25%.
        const sx=l.width/size.x, sz=l.depth/size.z, m=Math.sqrt(sx*sz);
        o.scale.set(sx,Math.min(1.25*m,Math.max(.8*m,l.h/size.y)),sz);
      }
      o.updateMatrix();return o.matrix;
    });
    root.traverse(mesh=>{
      if (!mesh.isMesh) return;
      materials.add(mesh.material);
      if(S.closed || !lots.length){mesh.geometry.dispose();return;}
      // Three requires positive instance determinants. Reflect a separate geometry
      // and reverse its winding once for all mirrored instances.
      for(const mirror of [false,true]){
        const rows=lots.map((l,i)=>({l,i})).filter(({l})=>(id!==12 && (l.seed??l.row.seed)>.53)===mirror);
        if(!rows.length)continue;
        let geometry=mesh.geometry, local=mesh.matrixWorld;
        if(mirror){
          geometry=geometry.clone();geometry.scale(-1,1,1);
          const a=geometry.index.array;
          for(let i=0;i<a.length;i+=3)[a[i+1],a[i+2]]=[a[i+2],a[i+1]];
          const flip=new T.Matrix4().makeScale(-1,1,1);local=flip.clone().multiply(local).multiply(flip);
        }
        const batch=new T.InstancedMesh(geometry,mesh.material,rows.length);
        batch.name='OSM '+files[id];batch.receiveShadow=true;batch.castShadow=id!==12;
        rows.forEach(({l,i},j)=>{
          batch.setMatrixAt(j,placements[i].clone().multiply(local));
          const t=l.seed??l.row?.seed;
          if(l.row)batch.setColorAt(j,new T.Color(.91+.09*t,.93+.06*t,.93+.07*(1-t)));
        });
        batch.computeBoundingSphere();ready.push(batch);
      }
      if(!ready.some(o=>o.geometry===mesh.geometry))mesh.geometry.dispose();
    });
    if(S.closed || !lots.length){release(materials);continue;}
    S.detailCleanup.push(()=>release(materials));
    for(const l of lots)if(l.row)hide.set(l.row.start,l.row);
  }
  if(S.closed){for(const b of ready){b.dispose();b.geometry.dispose();}return;}
  // Show every model in the same frame its shell is hidden, never alongside it.
  for(const b of ready)gp.add(b);
  // Compact the shared OSM index once. Failed downloads keep their fallback.
  const index=buildingGeometry.index.array;
  let src=0,dst=0;
  for(const row of [...hide.values()].sort((a,b)=>a.start-b.start)){
    index.copyWithin(dst,src,row.start);dst+=row.start-src;src=row.end;
  }
  index.copyWithin(dst,src);buildingGeometry.setDrawRange(0,dst+index.length-src);
  buildingGeometry.index.needsUpdate=true;
  // Let the scene swap a footprint's own screens, signs and street glow in this same frame.
  S.onCommit?.([...hide.values()]);
  if(signs.length){
    const map=await new T.TextureLoader().loadAsync(new URL('tomare.webp',import.meta.url).href);
    if(S.closed){map.dispose();return;}
    map.colorSpace=T.SRGBColorSpace;
    const mat=new T.MeshStandardMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
    const geo=new T.PlaneGeometry(.78,2.15);geo.rotateX(-Math.PI/2);
    const batch=new T.InstancedMesh(geo,mat,signs.length);batch.name='OSM tomare';
    signs.forEach((s,i)=>{const o=new T.Object3D();o.rotation.y=s.angle;
      o.position.set(s.x+2*s.dx+s.dy*s.w*.19,.035,-s.y-2*s.dy+s.dx*s.w*.19);o.updateMatrix();batch.setMatrixAt(i,o.matrix);});
    gp.add(batch);S.detailCleanup.push(()=>{map.dispose();mat.dispose();});
  }
}

