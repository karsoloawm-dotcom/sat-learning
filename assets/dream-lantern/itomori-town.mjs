import { schoolAnnex, shrineCourt } from './itomori-landmarks.mjs';
import { buildClipDetails, DETAIL_PLOTS, FACADE_APPROACH, FESTIVAL_END,
  LOWER_GATE, STAIR_BASE, TERRACE_HOUSE_APPROACH, UPPER_GATE, UTILITY_APPROACH } from './itomori-clip-details.mjs';

// Coordinates are in the lake GLB's XZ plane. Shared by the film and the walk.
// Metres per authored unit in the walkable version.
export const WORLD_SCALE = 13;
export const HEIGHT_SCALE = 5.5;
export const START = [-32.2, 27.6];
export const BRIDGE = [23,39.55];
export const AERIAL = { from:[-14,123,58], aim:[-4,3,5], fov:48 };
export const LANDMARKS = [
  { id: 'school', label: 'Itomori High School', point: [36.58, 31.96], yaw: 0,
    detail: 'Cross the covered gallery to enter the three classrooms. Each has a different lesson on its chalkboard.' },
  { id: 'torii', label: 'Torii Gate', point: LOWER_GATE,
    detail: 'The lower torii marks the landing between the two long flights.' },
  { id: 'shrine', label: 'Miyamizu Shrine', point: [-30.5, -50.27], yaw: .22,
    detail: 'Follow the festival approach to the worship hall, purification basin and prayer plaques.' },
  { id: 'festival', label: 'Festival Lane', point: UPPER_GATE,
    detail: 'Paper lanterns and striped stalls line the stone terrace above the stairs.' },
  { id: 'substation', label: 'Substation', point: UTILITY_APPROACH,
    detail: 'The lane along the north rim ends at a fenced utility yard.' },
  { id: 'terrace-house', label: 'Terrace House', point: TERRACE_HOUSE_APPROACH,
    detail: 'A layered tile roof and timber porch overlook the lower shrine approach.' },
  { id: 'ornate-building', label: 'Ornate Building', point: FACADE_APPROACH,
    detail: 'Look for the curved parapet from Lakeside Road.' },
];
const ROADS = [
  { kind: 'shore', width: 2.15, existing: true, points: [[10,34],[5,34.6],[-1,35.7],[-7,37.4],[-13,38.8],[-20,38.2],[-25.7,34.85],[-27.05,32.65],[-28.3,31.7],[-30.05,31],START,[-34.7,21],[-36,17],[-39.2,12],[-40.6,5],[-40.5,0],[-38.2,-6],[-33.3,-9.5],[-26,-13.3],[-23,-17],[-20,-24],[-17,-29.5],[-16,-31],[-11,-36],[-4,-39.3],[4,-38.9]] },
  { kind: 'terrace', width: 1.65, points: [START,[-33.25,27.86],[-34.13,27.86],[-35.23,28.16],[-36,28.65],[-40,30],[-42,34],[-42,39],[-39.5,44],[-35,47],[-28.5,50],[-24,50],[-20,48.6],[-17.4,46.6],[-16,44.5],[-16,42.5],[-14.95,41.35],[-13.4,40.5],[-13,38.8]] },
  { kind: 'terrace', width: 1.4, points: [[-40,30],[-45,31.5],[-47,35],[-46.5,40],[-43.5,44],[-39.5,46],[-35,47]] },
  { kind: 'school', width: 1.9, points: [[10,34],[14,34.8],[19,37],BRIDGE,[24,40],[28,40.3],[31,37],[33,34],[34,32.5],[35,31]] },
  { kind: 'path', width: 1.03, points: [[-17,-29.5],[-17.5,-28.75],[-18.7,-28.65],[-19.75,-30.55],[-20.1,-32.75],[-20.55,-34.05],[-22.7,-35.1],[-24.55,-36.65],STAIR_BASE,LOWER_GATE,UPPER_GATE,[-29.68,-50.27],FESTIVAL_END] },
  { kind: 'south', width: 1.45, points: [[-13,38.8],[-11.0,40.45],[-10.87,42.25],[-9.5,43.45],[-8.1,43.7],[-2,43.8],[4,43],[9.8,42.3],[15,41],[19,37]] },
  { kind: 'north', width: 1.24, points: [[-11,-36],[-9.54,-39.25],[-9.55,-39.98],[-9.21,-40.72],[-9.15,-41.6],[-7.8,-44],[-3,-45.3],[1.4,-44.5],[4.6,-42.35],[4,-38.9]] },
  { kind: 'service', width: 1.1, points: [[4.6,-42.35],[5.85,-43.1],[6.9,-44.05],UTILITY_APPROACH] },
  { kind: 'foot', width: .80, points: [STAIR_BASE,[-25.7,-39.25],[-27.7,-39.55],[-29.05,-39.35],TERRACE_HOUSE_APPROACH] },
  { kind: 'foot', width: .72, points: [[-34.7,21],[-35.55,20.7],FACADE_APPROACH] },
];
const STREAM = [[27,50],[25,46],[24.3,42.9],BRIDGE,[22,36],[21.3,33],[20.45,29.7],[19.6,26.2],[19.2,24.7]];
const RESERVED = [[33,27,47,38],[-37.3,-56.8,-26,-48],...DETAIL_PLOTS];
const tint = ['#e5cfaa','#e5ddd0','#b9987c','#b3b7a9','#f1dfbc'];
const roofing = ['#45545d','#536b6b','#726380','#875b52','#5d667b','#596777'];
const sq = (x,z) => x*x+z*z;

function segmentDistance(x,z,a,b) {
  const dx=b[0]-a[0], dz=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/sq(dx,dz)));
  return sq(x-a[0]-dx*t,z-a[1]-dz*t);
}

// Index the triangles in XZ so walking and planting sample the exact visible slope.
export function terrainSampler(geometry) {
  const pos=geometry.attributes.position, idx=geometry.index, cells=new Map(), step=5;
  const index=(x,z)=>Math.floor(x/step)*1000+Math.floor(z/step);
  for(let i=0;i<idx.count;i+=3) {
    const [a,b,c]=[idx.getX(i),idx.getX(i+1),idx.getX(i+2)].map(j=>[pos.getX(j),pos.getY(j),pos.getZ(j)]);
    const dx=b[0]-a[0], dz=b[2]-a[2], ex=c[0]-a[0], ez=c[2]-a[2], det=dx*ez-dz*ex;
    if(Math.abs(det)<1e-7) continue;
    const tri={a,dx,dz,ex,ez,det,by:b[1]-a[1],cy:c[1]-a[1]};
    const minX=Math.floor(Math.min(a[0],b[0],c[0])/step), maxX=Math.floor(Math.max(a[0],b[0],c[0])/step);
    const minZ=Math.floor(Math.min(a[2],b[2],c[2])/step), maxZ=Math.floor(Math.max(a[2],b[2],c[2])/step);
    for(let x=minX;x<=maxX;x++) for(let z=minZ;z<=maxZ;z++) {
      const key=x*1000+z;
      if(!cells.has(key)) cells.set(key,[]);
      cells.get(key).push(tri);
    }
  }
  return (x,z)=>{
    let y=-Infinity;
    for(const {a,dx,dz,ex,ez,det,by,cy} of cells.get(index(x,z)) || []) {
      const px=x-a[0], pz=z-a[2];
      const u=(px*ez-pz*ex)/det, v=(dx*pz-dz*px)/det;
      if(u>=-1e-5&&v>=-1e-5&&u+v<=1.00001) y=Math.max(y,a[1]+u*by+v*cy);
    }
    return y;
  };
}

function footprints(flat) {
  const result=[];
  for(let i=0;i<flat.length;i+=5) result.push(flat.slice(i,i+5));
  return result;
}
function within(x,z,box,pad=0) {
  const [bx,bz,w,d,angle=0]=box;
  const dx=x-bx, dz=z-bz, cos=Math.cos(angle), sin=Math.sin(angle);
  return Math.abs(dx*cos-dz*sin)<w+pad && Math.abs(dx*sin+dz*cos)<d+pad;
}

export function buildTown(THREE, { terrain, village, groves, material, glow, gate, treeHeightScale=1, streetProportions=false }) {
  const ground=terrainSampler(terrain.geometry), originalLots=footprints(village.userData.footprints);
  const houseScale=streetProportions?.57:1;
  const bakedScale=streetProportions&&village.geometry.hasAttribute('_lot_id')?houseScale:1;
  const lotOffsets=originalLots.map(()=>[0,0,0]);
  const bakedLots=originalLots.map(([x,z,w,d,a])=>[x,z,w*bakedScale,d*bakedScale,a]);
  const buildings=bakedLots.slice();
  const obstacles=[], decks=[], root=new THREE.Group(), lights=new THREE.Group(), windows=[], lamps=[], aerialLights=[];
  const owned=[], stamps=new Map(), surfaces={positions:[],colors:[]};
  const v=new THREE.Vector3(), p=new THREE.Vector3(), scale=new THREE.Vector3(), q=new THREE.Quaternion();
  const matrix=new THREE.Matrix4(), up=new THREE.Vector3(0,1,0), color=new THREE.Color();
  const measure=([x,z],[a,b])=>Math.hypot(x-a,z-b);
  const box=new THREE.BoxGeometry(1,1,1), round=new THREE.CylinderGeometry(.43,.5,1,7);
  const roof=new THREE.BufferGeometry();
  roof.setAttribute('position',new THREE.Float32BufferAttribute([
    -.5,0,.5, .5,0,.5, 0,1,.5,  .5,0,-.5,-.5,0,-.5,0,1,-.5,
    -.5,0,-.5,-.5,0,.5,0,1,.5, -.5,0,-.5,0,1,.5,0,1,-.5,
    .5,0,.5,.5,0,-.5,0,1,-.5, .5,0,.5,0,1,-.5,0,1,.5,
  ],3));
  roof.computeVertexNormals();
  const speedDisc=new THREE.CylinderGeometry(.5,.5,1,24);
  owned.push(box,round,roof,speedDisc);

  // Preserve the size of roads and parcels while correcting the aspect of buildings and fixtures.
  let parcelMatrix;
  function fitParcel(x,z,factor,build,[dx,dy,dz]=[0,0,0]) {
    if(!streetProportions) { build(); return; }
    const childCount=root.children.length, obstacleCount=obstacles.length, deckCount=decks.length;
    const windowCount=windows.length, lampCount=lamps.length;
    parcelMatrix=new THREE.Matrix4().makeScale(factor,1,factor);
    parcelMatrix.setPosition(x*(1-factor)+dx,dy,z*(1-factor)+dz);
    build();
    for(const child of root.children.slice(childCount)) child.applyMatrix4(parcelMatrix);
    parcelMatrix=undefined;
    const mapX=value=>x+(value-x)*factor+dx, mapZ=value=>z+(value-z)*factor+dz;
    for(let i=obstacleCount;i<obstacles.length;i++) {
      const [cx,cz,w,d,a]=obstacles[i];
      obstacles[i]=[mapX(cx),mapZ(cz),w*factor,d*factor,a];
    }
    for(const deck of decks.slice(deckCount)) {
      deck.x0=mapX(deck.x0); deck.x1=mapX(deck.x1);
      deck.z0=mapZ(deck.z0); deck.z1=mapZ(deck.z1);
      if(deck.rise) deck.rise/=factor;
      if(deck.depthRise) deck.depthRise/=factor;
    }
    for(const point of [...windows.slice(windowCount),...lamps.slice(lampCount)]) {
      point[0]=mapX(point[0]); point[1]+=dy; point[2]=mapZ(point[2]);
    }
  }

  function resizeBakedBuildings(mesh) {
    const lot=mesh.geometry.getAttribute('_lot_id');
    if(bakedScale===1||!lot) return;
    const pos=mesh.geometry.attributes.position, normal=mesh.geometry.attributes.normal;
    for(let i=0;i<lot.count;i++) {
      const index=lot.getX(i)-1;
      const plot=originalLots[index];
      if(!plot) continue;
      const [x,z]=plot;
      const [dx,dy,dz]=lotOffsets[index];
      pos.setXYZ(i,x+(pos.getX(i)-x)*bakedScale+dx,pos.getY(i)+dy,z+(pos.getZ(i)-z)*bakedScale+dz);
      v.set(normal.getX(i)/bakedScale,normal.getY(i),normal.getZ(i)/bakedScale).normalize();
      normal.setXYZ(i,v.x,v.y,v.z);
    }
    pos.needsUpdate=normal.needsUpdate=true;
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
  }

  function stamp(geometry, shade, x,y,z, sx,sy,sz, angle=0, lit=false, rotation=null) {
    const key=geometry.id+':'+Number(lit);
    if(!stamps.has(key)) stamps.set(key,{geometry,lit,items:[]});
    matrix.compose(p.set(x,y,z),rotation||q.setFromAxisAngle(up,angle),scale.set(sx,sy,sz));
    if(parcelMatrix) matrix.premultiply(parcelMatrix);
    stamps.get(key).items.push([matrix.clone(),shade]);
  }
  const block=(shade,x,y,z,w,h,d,a=0,lit=false)=>stamp(box,shade,x,y,z,w,h,d,a,lit);
  function solid(shade,x,y,z,width,height,depth) {
    block(shade,x,y,z,width,height,depth);
    obstacles.push([x,z,width/2,depth/2]);
  }
  function beam(shade,a,b,width,geometry=box) {
    const delta=v.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]), len=delta.length();
    stamp(geometry,shade,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,width,len,width,0,false,q.setFromUnitVectors(up,delta.normalize()));
  }
  function triangle(a,b,c,shade) {
    for(const point of [a,b,c]) {
      if(parcelMatrix) v.fromArray(point).applyMatrix4(parcelMatrix).toArray(surfaces.positions,surfaces.positions.length);
      else surfaces.positions.push(...point);
    }
    color.set(shade);
    for(let i=0;i<3;i++) surfaces.colors.push(color.r,color.g,color.b);
  }
  function quad(a,b,c,d,shade) {
    triangle(a,b,c,shade);
    triangle(a,c,d,shade);
  }

  function trace(points,spacing) {
    const curve=new THREE.CatmullRomCurve3(points.map(([x,z])=>new THREE.Vector3(x,0,z)));
    const length=curve.getLength(), count=Math.ceil(length/spacing);
    const samples=curve.getSpacedPoints(count).map(({x,z})=>[x,z]);
    return {curve,length,samples};
  }
  const roads=ROADS.map(road=>({...road,...trace(road.points,.34)}));
  const stream=trace(STREAM,.31);
  const streamEdges=stream.samples.slice(1).map((b,i)=>[stream.samples[i],b]);
  const onStream=(x,z,pad=0)=>streamEdges.some(([a,b])=>segmentDistance(x,z,a,b)<(.81+pad)**2);
  const bridgeAngle=1.12, bridgeX=Math.sin(bridgeAngle), bridgeZ=Math.cos(bridgeAngle);
  const bridgeY=ground(...BRIDGE)+.89;
  function bridgeDistance(x,z) {
    const dx=x-BRIDGE[0],dz=z-BRIDGE[1];
    return [dx*bridgeX+dz*bridgeZ,dx*bridgeZ-dz*bridgeX];
  }
  function bridgeHeight(x,z,lift) {
    const [along,across]=bridgeDistance(x,z);
    const fade=Math.max(0,1-Math.max(0,Math.abs(along)-1.14)/2.05);
    const grade=ground(x,z)+lift;
    return Math.abs(across)<1.11?grade+(Math.max(grade,bridgeY)-grade)*fade:grade;
  }
  const edges=roads.flatMap(r=>r.samples.slice(1).map((b,i)=>[r.samples[i],b,r]));
  const bakedRoadCells=new Map(), roadSamples=village.userData.road_samples??[], roadCell=2;
  const cellKey=(x,z)=>x*1000+z;
  for(let i=0;i<roadSamples.length;i+=3) {
    const [x,z,width]=roadSamples.slice(i,i+3);
    const key=cellKey(Math.floor(x/roadCell),Math.floor(z/roadCell));
    if(!bakedRoadCells.has(key)) bakedRoadCells.set(key,[]);
    bakedRoadCells.get(key).push([x,z,width]);
  }
  function onRoad(x,z,pad=0) {
    const reach=pad+.65;
    for(let u=Math.floor((x-reach)/roadCell);u<=Math.floor((x+reach)/roadCell);u++) {
      for(let v=Math.floor((z-reach)/roadCell);v<=Math.floor((z+reach)/roadCell);v++) {
        if(bakedRoadCells.get(cellKey(u,v))?.some(([a,b,w])=>sq(x-a,z-b)<(w+pad)**2)) return true;
      }
    }
    return edges.some(([a,b,r])=>segmentDistance(x,z,a,b)<(r.width/2+pad)**2);
  }
  const inReservedPlot=(x,z,pad=0)=>RESERVED.some(([a,b,c,d])=>x>a-pad&&x<c+pad&&z>b-pad&&z<d+pad);
  const samplesInLot=([x,z,w,d,angle],steps,pad=0)=>{
    const cos=Math.cos(angle),sin=Math.sin(angle),points=[];
    for(const u of steps) for(const v of steps) {
      points.push([x+u*(w+pad)*cos+v*(d+pad)*sin,z-u*(w+pad)*sin+v*(d+pad)*cos]);
    }
    return points;
  };
  const lotPoints=box=>samplesInLot(box,[-1,-.5,0,.5,1],.06);
  const overlapsStreet=([x,z])=>onRoad(x,z,.035)||onStream(x,z,.075)||inReservedPlot(x,z);
  const anchors=new Map();
  if(bakedScale!==1) {
    for(let i=0;i<bakedLots.length;i++) {
      const lot=bakedLots[i], [x,z,w,d,angle]=lot, key=x+','+z;
      const existing=anchors.get(key);
      if(existing) {
        lotOffsets[i]=existing;
        const [dx,,dz]=existing;
        lot[0]+=dx; lot[1]+=dz;
        continue;
      }
      const base=ground(x,z);
      let placed=lot;
      if(lotPoints(lot).some(overlapsStreet)) {
        const largeLot=w>.8;
        const maxRings=largeLot?32:20, maxGrade=largeLot?1.55:.92;
        search: for(let ring=1;ring<=maxRings;ring++) {
          for(let sample=0;sample<20;sample++) {
            const direction=sample*Math.PI/10;
            const candidate=[x+Math.cos(direction)*ring*.19,z+Math.sin(direction)*ring*.19,w,d,angle];
            const points=lotPoints(candidate);
            const grade=points.map(point=>ground(...point));
            if(Math.min(...grade)<.27||Math.max(...grade)-Math.min(...grade)>maxGrade) continue;
            if(points.some(point=>overlapsStreet(point)||bakedLots.some((other,index)=>index!==i&&
              (other[0]!==x||other[1]!==z)&&within(...point,other,.16)))) continue;
            placed=candidate;
            break search;
          }
        }
      }
      const [cx,cz]=placed;
      const grade=samplesInLot(placed,[-1,0,1]).map(point=>ground(...point));
      const plinth=Math.max(...grade)+.055, bottom=Math.min(...grade)-.11;
      const offset=[cx-x,plinth-base,cz-z];
      anchors.set(key,offset);
      lotOffsets[i]=offset;
      lot[0]=cx; lot[1]=cz;
      if(plinth-base>.16||Math.abs(cx-x)+Math.abs(cz-z)>.01) {
        block('#9b9080',cx,(plinth+bottom)/2,cz,2*w+.035,plinth-bottom,2*d+.035,angle);
      }
    }
  }

  function crossSection(road,t,d) {
    const pt=road.curve.getPointAt(t), dir=road.curve.getTangentAt(t);
    return [pt.x-dir.z*d,pt.z+dir.x*d];
  }
  function roadPoint([x,z], lift, kind) {
    return [x,kind==='school'?bridgeHeight(x,z,lift):ground(x,z)+lift,z];
  }

  const clip=buildClipDetails({THREE,ground,block,beam,stamp,roof,round,quad,landPad,lamps,windows,roads,crossSection,fitParcel,
    occupy:(x,z,w,d,angle=0)=>obstacles.push([x,z,w,d,angle])});

  for(const road of roads) {
    const {kind,width,samples,existing,length}=road;
    for(let i=1;i<samples.length;i++) {
      const t=(i-1)/(samples.length-1), next=i/(samples.length-1);
      const onShrineDeck=kind==='path'&&clip.coversPath(...samples[i]);
      if(!existing&&!onShrineDeck) {
        const bands=[-width/2-.13,-width/2,-width*.29,0,width*.29,width/2,width/2+.13];
        for(let j=1;j<bands.length;j++) {
          const side=j===1||j===bands.length-1;
          const isFootpath=kind==='path'||kind==='foot';
          const shade=isFootpath?(side?'#a39880':i%4===0?'#9d9989':'#bbb29b'):(side?'#ae9d82':i%7===0?'#62666e':'#686c70');
          const a=roadPoint(crossSection(road,t,bands[j-1]),.065,kind);
          const b=roadPoint(crossSection(road,t,bands[j]),.065,kind);
          const c=roadPoint(crossSection(road,next,bands[j]),.065,kind);
          const d=roadPoint(crossSection(road,next,bands[j-1]),.065,kind);
          quad(a,b,c,d,kind==='school'&&Math.abs(bridgeDistance(...samples[i])[0])<1.68?'#929087':shade);
        }
      }
      if(kind==='path' && !onShrineDeck && i%3===1) {
        const [x,z]=samples[i], dir=road.curve.getTangentAt(next), y=ground(x,z);
        block(i%2?'#a7a192':'#b9b2a3',x,y+.03,z,.91,.13,.34,Math.atan2(dir.x,dir.z));
      }
      if(kind==='school' && i%9<=2) {
        quad(...[[-.025,t],[.025,t],[.025,next],[-.025,next]].map(([d,f])=>{
          const p=roadPoint(crossSection(road,f,d),.065,kind);
          p[1]+=.022;
          return p;
        }),'#e2d6af');
      }
    }
    // A bright shore spine, smaller residential branches, and a gap around the wooded rim.
    if(kind==='path'||kind==='service'||kind==='foot') continue;
    for(let at=.65;at<length-.35;at+=kind==='shore'?.89:kind==='school'?1.15:1.43) {
      const side=Math.floor(at*1.7)%4===1?-1:1;
      const [x,z]=crossSection(road,at/length,side*(width/2+.19));
      const isBridge=kind==='school'&&Math.abs(bridgeDistance(x,z)[0])<1.65;
      const sparse=kind==='shore'&&z>-21&&z<19;
      if(isBridge||sparse&&Math.floor(at*2.1)%5===0||kind==='school'&&x>27&&Math.floor(at)%4!==0) continue;
      const y=kind==='school'?bridgeHeight(x,z,.07):ground(x,z)+.07;
      if(y<.23) continue;
      aerialLights.push([x,y+.43+(Math.sin(at*1.91)+1)*.13,z]);
      if(kind!=='shore') {
        block('#625d55',x,y+.13,z,.08,.25,.08);
        block('#ffdb9d',x,y+.27,z,.11,.075,.11,0,true);
      }
    }
  }

  for(let i=1;i<stream.samples.length;i++) {
    const a=(i-1)/(stream.samples.length-1), b=i/(stream.samples.length-1);
    const bands=[-.95,-.76,-.55,0,.55,.76,.95];
    const shades=['#888a76','#526e68','#4e8993','#477d89','#586f66','#8e8a74'];
    for(let j=1;j<bands.length;j++) {
      const edge=j===1||j===bands.length-1;
      const at=(t,d)=>roadPoint(crossSection(stream,t,d),edge?.14:.092);
      quad(at(a,bands[j-1]),at(a,bands[j]),at(b,bands[j]),at(b,bands[j-1]),shades[j-1]);
    }
    if(i%5===0) {
      const d=Math.sin(i*1.41)*.34;
      const at=(t,s)=>roadPoint(crossSection(stream,t,s),.108);
      quad(at(a,d-.13),at(a,d+.08),at(b,d+.21),at(b,d+.16),'#739f9d');
    }
    if(i%6===0) {
      const side=i%4===0?1:-1,[x,z]=crossSection(stream,b,side*.88);
      const y=ground(x,z);
      if(y>.13&&Math.abs(bridgeDistance(x,z)[1])>1) {
        stamp(round,i%3===0?'#939489':'#747f76',x,y+.07,z,.30,.20,.25,i);
        const [rx,rz]=crossSection(stream,b,side*1.06);
        stamp(round,'#728b4e',rx,ground(rx,rz)+.16,rz,.17,.31,.17,i);
      }
    }
  }
  const acrossBridge=(along,side,y)=>[BRIDGE[0]+bridgeX*along+bridgeZ*side,bridgeY+y,BRIDGE[1]+bridgeZ*along-bridgeX*side];
  for(const side of [-.96,.96]) {
    const shell='#a69d86', railing='#7f7466';
    const arch=t=>acrossBridge(t,side,.12+1.09*Math.sqrt(Math.max(0,1-(t/1.62)**2)));
    beam(shell,acrossBridge(-1.72,side,-.08),acrossBridge(1.72,side,-.08),.24);
    beam(railing,acrossBridge(-1.62,side,.34),acrossBridge(1.62,side,.34),.048);
    for(let i=0;i<12;i++) beam(shell,arch(-1.62+i*.27),arch(-1.62+(i+1)*.27),.115);
    for(const t of [-1.25,-.85,-.43,0,.43,.85,1.25]) beam(shell,acrossBridge(t,side,.025),arch(t),.076);
    for(const t of [-1.64,1.64]) {
      const [x,y,z]=acrossBridge(t,side,.29);
      block('#b4a68a',x,y,z,.25,.61,.24,bridgeAngle);
      aerialLights.push([x,y+.33,z]);
      block('#ffdfb0',x,y+.32,z,.15,.08,.14,bridgeAngle,true);
    }
  }

  function landPad(x0,z0,x1,z1,y,shade) {
    quad([x0,y,z0],[x0,y,z1],[x1,y,z1],[x1,y,z0],shade);
    const rim=[[x0,z0],[x0,z1],[x1,z1],[x1,z0],[x0,z0]];
    for(let side=1;side<rim.length;side++) {
      const a=rim[side-1],b=rim[side], steps=Math.ceil(measure(a,b));
      for(let i=0;i<steps;i++) {
        const from=a.map((value,k)=>value+(b[k]-value)*i/steps);
        const to=a.map((value,k)=>value+(b[k]-value)*(i+1)/steps);
        const foot=point=>[point[0],Math.min(y-.08,ground(...point)-.12),point[1]];
        quad([from[0],y,from[1]],foot(from),foot(to),[to[0],y,to[1]],'#8b8a78');
      }
    }
    decks.push({x0,z0,x1,z1,y});
  }

  // The original village mesh records window centres and rotated house footprints.
  const originalWindows=village.userData.windows, bakedWindows=[];
  for(let i=0;i<originalWindows.length;i+=3){
    const [x,y,z]=originalWindows.slice(i,i+3);
    let nearest=.13, outward, anchor;
    for(const [cx,cz,w,d,angle] of originalLots){
      const dx=x-cx,dz=z-cz,cos=Math.cos(angle),sin=Math.sin(angle);
      const u=dx*cos-dz*sin,v=dx*sin+dz*cos;
      const edgeX=Math.abs(Math.abs(u)-w),edgeZ=Math.abs(Math.abs(v)-d);
      if(Math.abs(v)<d && edgeX<nearest){
        nearest=edgeX; anchor=[cx,cz];
        outward=angle+Math.sign(u)*Math.PI/2;
      }
      if(Math.abs(u)<w && edgeZ<nearest){
        nearest=edgeZ; anchor=[cx,cz];
        outward=angle+(v<0?Math.PI:0);
      }
    }
    if(!anchor) { bakedWindows.push([x,y,z]); continue; }
    const [cx,cz]=anchor;
    const offset=anchors.get(cx+','+cz)??[0,0,0];
    bakedWindows.push([cx+(x-cx)*bakedScale+offset[0],y+offset[1],cz+(z-cz)*bakedScale+offset[2]]);
    fitParcel(cx,cz,bakedScale,()=>{
      const nx=Math.sin(outward),nz=Math.cos(outward);
      block('#665648',x+nx*.020,y,z+nz*.020,.018,.23,.025,outward);
      block('#a19b89',x+nx*.031,y-.133,z+nz*.031,.24,.033,.095,outward);
      if(i%9===0) block('#666962',x+nx*.054,y+.155,z+nz*.054,.30,.034,.16,outward);
    },offset);
  }

  let seed=4192;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  let homes=0;
  for(const road of roads.filter(r=>r.kind!=='path'&&r.kind!=='service'&&r.kind!=='foot')) {
    const {kind}=road, interval=kind==='terrace'?2.55:kind==='south'?1.95:kind==='north'?2.34:2.75;
    for(let at=2.7;at<road.length-2;at+=interval) for(const side of [-1,1]) {
      const t=at/road.length, dir=road.curve.getTangentAt(t);
      const [x,z]=crossSection(road,t,side*(road.width/2+1.17+rand()*.35));
      const w=1.05+rand()*.49, d=.85+rand()*.40, r=Math.hypot(w,d)/2;
      if(kind==='shore'&&!(z>15&&z<24||z<-9&&z>-20)||kind==='school'&&(x>27||x<11)) continue;
      if(onStream(x,z,r+.09)||onRoad(x,z,r+.06)||buildings.some(b=>within(x,z,b,r+.18))||RESERVED.some(([a,b,c,e])=>x>a&&x<c&&z>b&&z<e)) continue;
      const y=ground(x,z), h=.95+rand()*.58;
      if(!Number.isFinite(y)||y<.5) continue;
      const angle=Math.atan2(dir.x,dir.z)+Math.PI/2, cos=Math.cos(angle), sin=Math.sin(angle);
      const here=(u,v)=>[x+u*cos+v*sin,z-u*sin+v*cos];
      const lot=[x,z,w*houseScale/2,d*houseScale/2,angle];
      const grade=samplesInLot(lot,[-1,0,1]).map(point=>ground(...point));
      const floor=Math.max(...grade)+.06, bottom=Math.min(...grade)-.12;
      fitParcel(x,z,houseScale,()=>{
        block('#a19582',x,(floor+bottom)/2,z,w+.03,floor-bottom,d+.03,angle);
        block(tint[homes%tint.length],x,floor+h/2,z,w,h,d,angle);
        const pitch=.35+rand()*.18;
        stamp(roof,roofing[homes%roofing.length],x,floor+h-.01,z,w+.24,pitch,d+.22,angle);
        const front=side, timber=homes%3===0?'#775940':'#584a41';
        function trim(shade,u,y,v,width,height,depth){
          const [px,pz]=here(u,v*front);
          block(shade,px,floor+y,pz,width,height,depth,angle);
        }
        trim('#57585a',0,h+pitch,0,.095,.067,d+.29);
        for(const edge of [-1,1]){
          trim('#655e58',edge*(w/2+.10),h-.01,0,.058,.057,d+.24);
          trim(timber,edge*(w/2-.036),h*.50,d/2+.014,.055,h,.046);
        }
        block('#574b50',x,floor+.14,z,w+.05,.11,d+.05,angle);
        for(const face of [-1,1]) {
          const [wx,wz]=here(-.16,face*(d*.5+.026));
          block('#414f62',wx,floor+h*.63,wz,.37,.29,.07,angle);
          if(homes%7<4||(kind==='south'||kind==='north')&&homes%3!==1) {
            block(homes%5===0?'#ffe0b1':'#ffba70',wx,floor+h*.63,wz,.28,.21,.079,angle,true);
            if(face===1) windows.push([wx,floor+h*.63,wz]);
          }
        }
        const facade=d*.5;
        trim('#64534b',.29,.36,facade+.035,.26,.67,.07);
        trim('#93a19a',.29,.49,facade+.077,.16,.26,.018);
        trim(timber,-.16,h*.63,facade+.077,.026,.29,.028);
        trim('#a59576',-.16,h*.63-.16,facade+.055,.45,.046,.13);
        trim('#908778',.29,.055,facade+.12,.45,.11,.24);
        if(homes%3===0){
          trim('#536364',0,h*.84,facade+.16,w+.05,.075,.40);
          for(const u of [-1,1]) trim(timber,u*(w/2-.055),h*.42,facade+.30,.042,h*.84,.042);
        } else {
          trim('#666565',.29,.75,facade+.11,.46,.063,.25);
          trim('#8c9290',-w*.5+.10,h*.48,facade+.058,.035,h*.95,.035);
        }
      });
      buildings.push(lot);
      homes++;
    }
  }

  // School courtyard, retaining wall, three-storey classroom wing and sports markings.
  const schoolY=Math.max(ground(34,31),ground(44,30),ground(43,35))+.22;
  landPad(34,27,46,37,schoolY,'#b7a889');
  const schoolEntrance={ from:[31,37],to:[34,32.5],width:2.65,y0:ground(31,37)+.10,y1:schoolY };
  function ramp({from,to,width,y0,y1}) {
    const len=measure(from,to), dx=(to[0]-from[0])/len,dz=(to[1]-from[1])/len;
    const v=(x,z,y,side)=>[x-dz*width*side/2,y,z+dx*width*side/2];
    const a=v(...from,y0,-1),b=v(...from,y0,1),c=v(...to,y1,1),d=v(...to,y1,-1);
    quad(a,b,c,d,'#a9a296');
    for(const [p,q] of [[a,d],[c,b]]) {
      for(let i=0;i<10;i++) {
        const at=t=>p.map((n,k)=>n+(q[k]-n)*t);
        const start=at(i/10),end=at((i+1)/10);
        const foot=([x,y,z])=>[x,Math.min(y-.02,ground(x,z)-.10),z];
        quad(start,end,foot(end),foot(start),'#8b8a78');
      }
    }
    return (x,z)=>{
      const ax=x-from[0],az=z-from[1],distance=ax*dx+az*dz;
      return distance>=0&&distance<=len&&Math.abs(ax*dz-az*dx)<=width/2
        ? y0+(y1-y0)*distance/len : -Infinity;
    };
  }
  const schoolRamp=ramp(schoolEntrance);
  fitParcel(42,29.6,.70,()=>{
    block('#dedac6',42,schoolY+1.65,29.6,7.3,3.3,3.5);
    block('#667989',42,schoolY+3.36,29.6,7.65,.24,3.84);
    block('#c9ccbe',45.4,schoolY+1.31,34,2.5,2.62,4.1);
    block('#687b85',45.4,schoolY+2.68,34,2.7,.18,4.3);
    block('#566776',41,schoolY+3.63,29.4,1.7,.47,1.65);
    obstacles.push([42,29.6,3.68,1.8],[45.4,34,1.27,2.1]);
    for(let floor=0;floor<3;floor++) {
      const y=schoolY+.63+floor*1.03;
      block('#a3aba2',42,y-.39,29.6,7.42,.10,3.56);
      for(let pane=0;pane<9;pane++) for(const face of [-1,1]) {
        const x=38.93+pane*.75,z=29.6+face*1.77;
        block('#496479',x,y,z,.51,.44,.075);
        block('#c1bfb1',x,y,z+face*.052,.031,.43,.025);
        block('#aaa799',x,y-.24,z+face*.025,.60,.052,.16);
        if(floor<2&&pane>1&&pane<5) {
          block('#f1cd97',x,y,z,.43,.35,.081,0,true);
          if(face===1) windows.push([x,y,z]);
        }
      }
    }
    block('#a9b6b1',41.6,schoolY+.5,31.45,1.0,1,.16);
    block('#6a777c',41.6,schoolY+1.16,31.66,1.58,.11,.7);
    for(const x of [40.98,42.22]) block('#888e88',x,schoolY+.55,31.88,.085,1.10,.085);
    block('#56646a',41.6,schoolY+.5,31.55,.056,.96,.035);
    for(const x of [41.34,41.86]){
      block('#658692',x,schoolY+.58,31.55,.40,.64,.034);
      block('#d3d1bb',x,schoolY+.42,31.58,.38,.027,.022);
    }
    // Courtyard clock bridges the two classroom bays above the entrance.
    const clock=[41.56,schoolY+2.85,31.48];
    const clockFace=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI/2);
    stamp(speedDisc,'#526266',...clock,.50,.084,.50,0,false,clockFace);
    stamp(speedDisc,'#eee4c8',clock[0],clock[1],31.53,.44,.025,.44,0,false,clockFace);
    beam('#465457',[clock[0],clock[1],31.552],[41.48,schoolY+2.93,31.552],.023);
    beam('#465457',[clock[0],clock[1],31.553],[41.68,schoolY+2.90,31.553],.019);
    block('#725e46',40.3,schoolY+.76,31.43,.73,.49,.10);
    block('#55736b',40.3,schoolY+.76,31.49,.65,.41,.025);
    for(const [dx,dy] of [[-.16,.04],[.01,-.025],[.17,.055]])
      block('#ddd6ae',40.3+dx,schoolY+.76+dy,31.51,.118,.18,.015);
    for(let bay=0;bay<4;bay++){
      const z=32.58+bay*.84;
      block('#677e85',44.12,schoolY+1.8,z,.075,.66,.59);
      block('#dad4bc',44.07,schoolY+1.8,z,.046,.65,.042);
    }
  });
  fitParcel(36.58,30.65,.60,()=>{
    schoolAnnex({THREE,root,owned,block,solid,base:schoolY});
  });
  for(const [x,z,w,d] of [[37.8,32.7,5,.055],[37.8,36,5,.055],[35.3,34.35,.055,3.3],[40.3,34.35,.055,3.3],[37.8,34.35,.055,3.3]]) {
    block('#e5dabe',x,schoolY+.013,z,w,.026,d);
  }
  for(let z=28;z<37;z+=1.45) block('#526865',45.88,schoolY+.4,z,.06,.8,.06);
  for(const h of [.17,.65]) block('#526865',45.88,schoolY+h,32.5,.05,.05,8.7);

  // The ceremony stage sits beyond the upper festival terrace.
  const stageY=Math.max(ground(-32,-56),ground(-34,-53),ground(-29,-53))+.52;
  landPad(-37.3,-56.7,-26.3,-51.6,stageY,'#b0a18a');
  const walkY=ground(-30.5,-50)+.10;
  const stairs=8;
  for(let i=0;i<stairs;i++) {
    const z=-50-i*.22,y=walkY+(stageY-walkY)*(i+1)/stairs;
    block(i%2?'#a8a194':'#beb3a2',-30.5,y-.085,z,2.1,.19,.245);
  }
  decks.push({x0:-31.55,z0:-51.76,x1:-29.45,z1:-49.89,y:walkY,rise:0,depthRise:(stageY-walkY)/1.87});
  fitParcel(-31.4,-53.65,.64,()=>{
    block('#775c49',-31.4,stageY+.15,-54.0,5.3,.26,3.3);
    block('#635448',-31.4,stageY+1.18,-55.48,5.13,2.02,.17);
    for(const x of [-33.7,-31.4,-29.1]) for(const z of [-55.27,-52.77]) {
      if(x===-31.4&&z===-52.77) continue;
      block('#8c583d',x,stageY+1.18,z,.18,2.09,.18);
      obstacles.push([x,z,.14,.14]);
    }
    obstacles.push([-31.4,-55.48,2.6,.16]);
    block('#ad9a77',-31.4,stageY+2.22,-54.04,5.4,.15,3.29);
    for(let i=0;i<13;i++){
      const x=-33.82+i*.40;
      block('#75583e',x,stageY+2.10,-54.04,.085,.16,3.39);
      block('#86694c',x,stageY+1.15,-55.37,.042,1.92,.05);
    }
    for(const y of [.72,1.48]) block('#a88055',-31.4,stageY+y,-55.32,5.08,.083,.09);
    block('#82633f',-31.4,stageY+.45,-54.35,1.2,.4,.48);
    for(const x of [-33.15,-29.65]) {
      block('#bc8051',x,stageY+1.66,-52.82,.24,.38,.24);
      block('#ffca87',x,stageY+1.67,-52.82,.205,.29,.252,0,true);
      lamps.push([x,stageY+1.67,-52.76]);
    }
    decks.push({x0:-34.05,x1:-28.75,z0:-55.65,z1:-52.35,y:stageY+.28});
    for(let i=0;i<3;i++) {
      const y=stageY+.085*(i+1),z=-51.78-i*.23;
      block('#a1927d',-31.4,y-.085,z,1.92,.17,.245);
      decks.push({x0:-32.36,x1:-30.44,z0:z-.126,z1:z+.126,y});
    }
    shrineCourt({THREE,root,owned,block,beam,stamp,roof,quad,solid,lamps,base:stageY});
  });
  for(const [x,z] of [[-25.8,-40.7],[-27.6,-42.3],[-27,-46.6],[-29.5,-47.4]]) {
    const y=height(x,z);
    block('#868379',x,y+.08,z,.36,.2,.36);
    block('#969085',x,y+.38,z,.17,.56,.17);
    block('#eac38b',x,y+.67,z,.23,.23,.23,0,true);
    stamp(roof,'#6f7068',x,y+.77,z,.43,.16,.43);
    lamps.push([x,y+.67,z]);
  }

  function roadsideClear(x,z,radius) {
    return ground(x,z)>.26&&!onRoad(x,z,radius)&&!onStream(x,z,radius)&&
      !buildings.some(b=>within(x,z,b,radius+.08))&&!obstacles.some(b=>within(x,z,b,radius));
  }

  const utilityPoles=[];
  for(const road of roads) {
    if(['path','foot'].includes(road.kind)) continue;
    const {kind,width,length}=road;
    let previous;
    const spacing=kind==='shore'?6.4:kind==='service'?3.3:4.8;
    for(let at=2.6;at<length-1.2;at+=spacing) {
      const t=at/length;
      const point=[.38,.64,.90].map(pad=>crossSection(road,t,width/2+pad))
        .find(([x,z])=>!inReservedPlot(x,z)&&roadsideClear(x,z,.19)&&
          utilityPoles.every(([a,b])=>Math.hypot(x-a,z-b)>1.7));
      if(!point) continue;
      const [x,z]=point,y=ground(x,z),top=y+1.66;
      const dir=road.curve.getTangentAt(t);
      const across=[-dir.z,dir.x], angle=Math.atan2(across[0],across[1]);
      stamp(round,'#696666',x,y+.79,z,.047,1.73,.047);
      stamp(round,'#888780',x,y+.195,z,.060,.44,.060);
      block('#676466',x,top,z,.047,.038,.36,angle);
      const wireEnds=[-.145,.145].map(d=>{
        const wx=x+across[0]*d,wz=z+across[1]*d;
        stamp(round,'#d4dad3',wx,top+.058,wz,.027,.096,.027);
        return [wx,top+.105,wz];
      });
      if(utilityPoles.length%3===0) {
        const reach=.22,lx=x-across[0]*reach,lz=z-across[1]*reach;
        beam('#4b505b',[x,top-.31,z],[lx,top-.25,lz],.024);
        block('#646367',lx,top-.25,lz,.14,.045,.082,angle);
        block('#ffd496',lx,top-.272,lz,.10,.024,.058,angle,true);
        lamps.push([lx,top-.29,lz]);
      }
      utilityPoles.push([x,z]);
      obstacles.push([x,z,.035,.035]);
      if(previous&&at-previous.at<spacing*1.8) {
        for(let i=0;i<wireEnds.length;i++) {
          const a=previous.ends[i], b=wireEnds[i];
          const wire=t=>a.map((value,k)=>value+(b[k]-value)*t-(k===1?.15*4*t*(1-t):0));
          // Skip a span if the terrain would cut through the wire on a steep bend.
          if([.25,.5,.75].some(t=>{const [x,y,z]=wire(t);return y-ground(x,z)<.80})) continue;
          for(let j=0;j<8;j++) beam('#424452',wire(j/8),wire((j+1)/8),.008);
        }
      }
      previous={at,ends:wireEnds};
    }
  }

  const signPlans=[{x:-31.1,z:29.9,angle:-.45,limit:30},...clip.signs];
  const signs=[];
  for(const plan of signPlans) {
    let location;
    search: for(let ring=0;ring<=12;ring++) for(let j=0;j<12;j++) {
      const a=j*Math.PI/6,x=plan.x+ring*.17*Math.cos(a),z=plan.z+ring*.17*Math.sin(a);
      if(roadsideClear(x,z,.15)) {location=[x,z];break search}
    }
    if(!location) continue;
    const [x,z]=location, sign={...plan,x,z};
    signs.push(sign);
    const postX=x-Math.sin(sign.angle)*.034, postZ=z-Math.cos(sign.angle)*.034;
    obstacles.push([postX,postZ,.04,.04]);
    const foot=height(postX,postZ);
    sign.y=height(x,z)+.41;
    const postHeight=sign.y-foot+.065;
    block('#66584b',postX,foot+postHeight/2-.02,postZ,.044,postHeight+.04,.044,sign.angle);
    const nx=Math.sin(sign.angle)*.018,nz=Math.cos(sign.angle)*.018;
    beam('#a94d49',[x-nx,sign.y,z-nz],[x+nx,sign.y,z+nz],.26,speedDisc);
  }

  const surface=new THREE.BufferGeometry();
  surface.setAttribute('position',new THREE.Float32BufferAttribute(surfaces.positions,3));
  surface.setAttribute('color',new THREE.Float32BufferAttribute(surfaces.colors,3));
  surface.computeVertexNormals();
  root.add(new THREE.Mesh(surface,material)); owned.push(surface);
  for(const {geometry,lit,items} of stamps.values()) {
    const mesh=new THREE.InstancedMesh(geometry,lit?glow:material,items.length);
    for(let i=0;i<items.length;i++) {
      mesh.setMatrixAt(i,items[i][0]);
      mesh.setColorAt(i,color.set(items[i][1]));
    }
    (lit?lights:root).add(mesh);
  }
  root.add(lights);

  // Clear the lane/courtyard and move existing tree instances into uneven uphill groves.
  // The woodland gate belongs to the basin in both the film and the walk.
  const {shrine,shrineAhead}=village.userData;
  const [gx,gz]=shrine;
  const gateAngle=Math.atan2(gx-shrineAhead[0],gz-shrineAhead[1]);
  const ox=.42*Math.cos(gateAngle), oz=-.42*Math.sin(gateAngle);
  const forestGate=gate.clone();
  forestGate.material=material;
  const gateGroup=new THREE.Group();
  gateGroup.add(forestGate);
  gateGroup.scale.setScalar(.2);
  gateGroup.rotation.y=gateAngle;
  gateGroup.position.set(gx,Math.min(ground(gx+ox,gz+oz),ground(gx-ox,gz-oz)),gz);
  root.add(gateGroup);
  for(const side of [-1,1]) obstacles.push([gx+side*ox,gz+side*oz,.07,.07]);

  const treeObstacles=[];
  const planted=(x,z,r)=>clip.coversPath(x,z)||onRoad(x,z,r+.12)||onStream(x,z,r+.04)||
    RESERVED.some(([a,b,c,d])=>x>a-r&&x<c+r&&z>b-r&&z<d+r)||
    buildings.some(b=>within(x,z,b,r))||utilityPoles.some(([a,b])=>Math.hypot(a-x,b-z)<r+.15);
  const grovesBehind=[[-48,45,3.8],[-53,33,4.1],[-41,52,3.5],[-35,-48,3.4],[22,-46,4.4],[45,-30,4.2],[51,18,4]];
  groves.traverse(tree=>{
    if(!tree.isInstancedMesh) return;
    for(let i=0;i<tree.count;i++) {
      tree.getMatrixAt(i,matrix); matrix.decompose(p,q,scale);
      const radius=Math.max(.12,scale.x*.36);
      if(planted(p.x,p.z,radius)) {
        let placed=false;
        for(let attempt=0;attempt<9;attempt++) {
          const [cx,cz,r]=grovesBehind[Math.floor(rand()*grovesBehind.length)];
          const a=rand()*Math.PI*2,d=Math.sqrt(rand())*r;
          const x=cx+Math.cos(a)*d,z=cz+Math.sin(a)*d,y=ground(x,z);
          if(y>1&&!planted(x,z,radius)) {
            p.set(x,y-.05,z); placed=true; break;
          }
        }
        if(!placed) scale.setScalar(0);

      }
      matrix.compose(p,q,scale);
      // Stretch crowns about each trunk base, leaving its planting position intact.
      for(const axis of [1,5,9]) matrix.elements[axis]*=treeHeightScale;
      tree.setMatrixAt(i,matrix);
      if(scale.x>.2) treeObstacles.push([p.x,p.z,radius*.5,radius*.5]);
    }
    tree.instanceMatrix.needsUpdate=true;
    tree.computeBoundingSphere();
  });

  function height(x,z) {
    let y=Math.max(bridgeHeight(x,z,.07),schoolRamp(x,z),clip.height(x,z));
    for(const deck of decks) {
      if(x>=deck.x0&&x<=deck.x1&&z>=deck.z0&&z<=deck.z1) {
        y=Math.max(y,deck.y+(deck.rise||0)*(x-deck.x0)+(deck.depthRise||0)*(deck.z1-z));
      }
    }
    return y;
  }
  const clearance=streetProportions?.024:.11;
  const occupied=[...buildings,...obstacles,...treeObstacles];
  const buckets=new Map(), cell=4;
  for(const box of occupied) {
    const [x,z,w,d]=box, reach=Math.hypot(w+clearance,d+clearance);
    for(let i=Math.floor((x-reach)/cell);i<=Math.floor((x+reach)/cell);i++) {
      for(let j=Math.floor((z-reach)/cell);j<=Math.floor((z+reach)/cell);j++) {
        const key=i*1000+j;
        if(!buckets.has(key)) buckets.set(key,[]);
        buckets.get(key).push(box);
      }
    }
  }
  function walkable(x,z) {
    const [along,across]=bridgeDistance(x,z);
    const nearby=buckets.get(Math.floor(x/cell)*1000+Math.floor(z/cell));
    return x>-76&&x<63&&z>-68&&z<69&&height(x,z)>.16&&
      (!onStream(x,z)||Math.abs(along)<1.75&&Math.abs(across)<.9)&&
      !nearby?.some(b=>within(x,z,b,clearance));
  }

  return { root,lights,utilityPoles,bakedWindows,resizeBakedBuildings,windows,lamps,aerialLights,signs,roads,stream,ground,height,walkable,homes,
    dispose() {
      root.traverse(o=>{if(o.isInstancedMesh) o.dispose()});
      for(const geometry of owned) geometry.dispose();
      root.removeFromParent();
    } };
}
