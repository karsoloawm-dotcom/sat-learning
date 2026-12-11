// Site coordinates use the same XZ plane as the lake asset and the walking map.
export const STAIR_BASE = [-24.55,-38.75];
export const UPPER_GATE = [-28.8,-48.4];
export const FESTIVAL_END = [-30.5,-52];
const STAIR_RUN = Math.hypot(UPPER_GATE[0]-STAIR_BASE[0],UPPER_GATE[1]-STAIR_BASE[1]);
const stairX=(UPPER_GATE[0]-STAIR_BASE[0])/STAIR_RUN;
const stairZ=(UPPER_GATE[1]-STAIR_BASE[1])/STAIR_RUN;
export const LOWER_GATE = [
  STAIR_BASE[0]+stairX*STAIR_RUN*.43, STAIR_BASE[1]+stairZ*STAIR_RUN*.43,
];
export const UTILITY_APPROACH = [7.65,-44.95];
export const TERRACE_HOUSE_APPROACH = [-29.85,-39.1];
export const FACADE_APPROACH = [-36.75,20.4];
export const DETAIL_PLOTS = [
  [5.75,-51.9,11.8,-45.9],
  [-36.5,-44.8,-30.6,-39.6],
  [-41.3,17.9,-36.8,24.35],
  [-32.9,-52.1,-26.2,-48.7],
];

function axes(a,b) {
  const run=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const dx=(b[0]-a[0])/run,dz=(b[1]-a[1])/run;
  return {
    run, angle:Math.atan2(dx,dz),
    point:(s,d=0)=>[a[0]+s*dx+d*dz,a[1]+s*dz-d*dx],
    local:(x,z)=>[(x-a[0])*dx+(z-a[1])*dz,(x-a[0])*dz-(z-a[1])*dx],
  };
}
const mix=(a,b,t)=>a+(b-a)*t;
const stone=['#b9b7aa','#aaa99c','#c3bdac','#b3b0a4'];

export function buildClipDetails({THREE,ground,block,beam,stamp,roof,round,quad,landPad,fitParcel,
  occupy,lamps,windows,roads,crossSection}) {
  const stairs=axes(STAIR_BASE,UPPER_GATE);
  const festival=axes(UPPER_GATE,FESTIVAL_END);
  const signs=[];
  const profiles=[];
  const gatePost='#a3352a';
  const bottomband='#777e79';
  const W=1.09;
  const landing=stairs.run*.43;

  function span(axis,s,a,y) {
    const [x,z]=axis.point(s,a);
    return [x,y,z];
  }
  function surface(axis,begin,end,w0,w1,y0,y1,color) {
    // Parameter order gives upward-facing triangles for the whole approach.
    quad(span(axis,begin,w0,y0),span(axis,begin,-w0,y0),
      span(axis,end,-w1,y1),span(axis,end,w1,y1),color);
  }
  function deckWall(axis,from,to,w0,w1,y0,y1) {
    for(const side of [-1,1]) {
      const a=span(axis,from,w0*side,y0),b=span(axis,to,w1*side,y1);
      const foot=([x,y,z])=>[x,Math.min(y-.018,ground(x,z)-.08),z];
      const corners=side<0?[a,foot(a),foot(b),b]:[a,b,foot(b),foot(a)];
      quad(...corners,bottomband);
    }
  }
  function elevation(axis,s,w) {
    return Math.max(...[-w,0,w].map(a=>ground(...axis.point(s,a))))+.055;
  }
  function widthAt(s) {
    return mix(.48,W,Math.min(1,s/2.3));
  }
  function buildFlight(from,to,y0,y1,count) {
    for(let i=0;i<count;i++) {
      const a=mix(from,to,i/count),b=mix(from,to,(i+1)/count);
      const wa=widthAt(a),wb=widthAt(b);
      const prev=profiles.at(-1)?.y1??y0;
      const y=Math.max(prev,mix(y0,y1,(i+1)/count),elevation(stairs,b,wb));
      surface(stairs,a,b,wa,wb,y,y,stone[i%4]);
      if(y>prev) quad(span(stairs,a,wa,prev),span(stairs,a,-wa,prev),
        span(stairs,a,-wa,y),span(stairs,a,wa,y),'#93968b');
      deckWall(stairs,a,b,wa,wb,y,y);
      profiles.push({a,b,wa,y1:y});
    }
  }
  const yStart=ground(...STAIR_BASE)+.072;
  const midY=elevation(stairs,landing+.47,W)+.04;
  const topY=elevation(stairs,stairs.run,W)+.10;
  buildFlight(0,landing-.51,yStart,midY,25);
  const midStart=landing-.51,midEnd=landing+.51;
  const middle=Math.max(midY,profiles.at(-1).y1);
  surface(stairs,midStart,midEnd,W,W,middle,middle,'#c1bdad');
  deckWall(stairs,midStart,midEnd,W,W,middle,middle);
  profiles.push({a:midStart,b:midEnd,wa:W,y1:middle});
  buildFlight(midEnd,stairs.run,middle,topY,29);
  const plazaTop=profiles.at(-1).y1;
  const shrinePadTop=Math.max(ground(-32,-56),ground(-34,-53),ground(-29,-53))+.52;

  function stairHeight(x,z) {
    const [s,d]=stairs.local(x,z);
    if(s<-.002||s>stairs.run+.002||Math.abs(d)>widthAt(Math.max(0,s))+.012) return -Infinity;
    return profiles.find(step=>s<=step.b+.002)?.y1??plazaTop;
  }
  function torii(axis,s,y,spanWidth) {
    for(const d of [-spanWidth,spanWidth]) {
      const [x,z]=axis.point(s,d);
      const base=ground(x,z);
      const baseY=Math.min(y-.11,base);
      block('#6f716e',x,baseY+.15,z,.40,.38,.44,axis.angle);
      stamp(round,gatePost,x,(baseY+y+2.03)/2,z,.23,y+2.03-baseY,.23,axis.angle);
      occupy(x,z,.17,.17,axis.angle);
    }
    const [x,z]=axis.point(s);
    block('#ae392d',x,y+1.73,z,2*spanWidth+.68,.15,.26,axis.angle);
    block(gatePost,x,y+2.21,z,2*spanWidth+1.05,.19,.33,axis.angle);
    block('#39454a',x,y+2.34,z,2*spanWidth+1.18,.125,.43,axis.angle);
    block('#9f8153',x,y+1.97,z,.27,.33,.17,axis.angle);
    for(const d of [-1,1]) {
      const a=span(axis,s,d*(spanWidth+.57),y+2.34);
      const b=span(axis,s,d*(spanWidth+.77),y+2.43);
      beam('#39454a',a,b,.10);
    }
  }
  torii(stairs,landing,middle,1.18);
  torii(stairs,stairs.run,plazaTop,1.20);

  const rail='#c6c5b8', baseEdge='#777c72';
  for(const side of [-1,1]) {
    for(let i=0;i<profiles.length;i+=5) {
      const {a,wa,y1}=profiles[i];
      const [x,z]=stairs.point(a,side*(wa+.025));
      block(rail,x,y1+.29,z,.09,.57,.09);
      if(i+5<profiles.length) {
        const next=profiles[i+5];
        beam(rail,[x,y1+.41,z],span(stairs,next.a,side*(next.wa+.025),next.y1+.41),.055);
      }
    }
  }

  // The upper approach continues from the top gate to the existing ceremony stage.
  const plazaY=(s)=>mix(plazaTop,shrinePadTop,Math.min(1,Math.max(0,s/festival.run)));
  const widthAtPlaza=s=>mix(1.10,2.25,Math.min(1,Math.max(0,s)/.65));
  function plazaHeight(x,z) {
    const [s,d]=festival.local(x,z);
    return s>=-.03&&s<=festival.run+.03&&Math.abs(d)<=widthAtPlaza(s)+.01 ? plazaY(s) : -Infinity;
  }
  const tiles=16;
  for(let i=0;i<tiles;i++) {
    const a=festival.run*i/tiles,b=festival.run*(i+1)/tiles;
    const w0=widthAtPlaza(a),w1=widthAtPlaza(b),y0=plazaY(a),y1=plazaY(b);
    surface(festival,a,b,w0,w1,y0,y1,baseEdge);
    deckWall(festival,a,b,w0,w1,y0,y1);
    const bands=7;
    for(let j=0;j<bands;j++) {
      const d=j/bands*2-1, end=(j+1)/bands*2-1;
      quad(span(festival,a+.013,w0*end-.018,y0+.013),span(festival,a+.013,w0*d+.018,y0+.013),
        span(festival,b-.012,w1*d+.018,y1+.013),span(festival,b-.012,w1*end-.018,y1+.013),
        stone[(i*3+j)%stone.length]);
    }
  }
  for(const side of [-1,1]) {
    for(let s=.35;s<festival.run-.23;s+=.50) {
      const d=side*(widthAtPlaza(s)-.05);
      const [x,z]=festival.point(s,d);
      block(rail,x,plazaY(s)+.30,z,.085,.59,.085);
      if(s+.48<festival.run) beam(rail,span(festival,s,d,plazaY(s)+.54),
        span(festival,s+.50,side*(widthAtPlaza(s+.5)-.05),plazaY(s+.5)+.54),.082);
    }
  }

  const canvasColors=[['#b35a35','#f2b75f'],['#646e38','#d7b454'],['#a03257','#df8b93'],['#527f79','#d5df9f']];
  for(const side of [-1,1]) for(let i=0;i<4;i++) {
    const s=1.02+i*.80,d=side*1.54,y=plazaY(s);
    const [x,z]=festival.point(s,d),[dark,pale]=canvasColors[(i+(side>0?2:0))%canvasColors.length];
    block('#755042',x,y+.25,z,.97,.50,.72,festival.angle);
    for(const a of [-.39,.39]) for(const b of [-.34,.34]) {
      const p=festival.point(s+b,d+a);
      block('#714837',p[0],plazaY(s+b)+.57,p[1],.055,1.18,.055);
    }
    const inner=d-side*.51,outer=d+side*.51,front=s-.37,back=s+.37;
    const left=side<0?outer:inner, right=side<0?inner:outer;
    const coverY=(d)=>y+1.18+(d===inner?.18:0);
    for(let stripe=0;stripe<5;stripe++) {
      const a=mix(front,back,stripe/5),b=mix(front,back,(stripe+1)/5);
      quad(span(festival,a,right,coverY(right)),span(festival,a,left,coverY(left)),
        span(festival,b,left,coverY(left)),span(festival,b,right,coverY(right)),stripe%2?pale:dark);
    }
    for(const offset of [-.25,.25]) {
      const [lx,lz]=festival.point(s+offset,inner+.065*side);
      stamp(round,'#ffe0a2',lx,y+1.08,lz,.145,.192,.145,0,true);
      block('#8b6d4d',lx,y+1.20,lz,.085,.055,.085);
      lamps.push([lx,y+1.09,lz]);
    }
    occupy(x,z,.52,.38,festival.angle);
  }
  for(const s of [.75,1.06,1.38]) {
    const [x,z]=festival.point(s,-2.12);
    const y=plazaY(s);
    block('#4c5751',x,y+1.42,z,.048,2.84,.048);
    const [bx,bz]=festival.point(s+.088,-2.13);
    block('#e6dbc2',bx,y+1.97,bz,.26,1.16,.027,festival.angle+Math.PI/2);
    for(let mark=0;mark<4;mark++) {
      block('#55605c',bx,y+2.25-mark*.14,bz+.011,.045,.074,.031,festival.angle+Math.PI/2);
    }
  }

  buildUtility();
  buildTerraceHouse();
  buildOrnateFacade();
  detailMountainRoad();
  return {
    signs,
    coversPath:(x,z)=>Number.isFinite(stairHeight(x,z))||Number.isFinite(plazaHeight(x,z)),
    height:(x,z)=>Math.max(stairHeight(x,z),plazaHeight(x,z)),
  };

  function pad(bounds,material,lift=.1) {
    const [x0,z0,x1,z1]=bounds;
    const base=Math.max(ground(x0,z0),ground(x0,z1),ground(x1,z0),ground(x1,z1))+lift;
    landPad(x0,z0,x1,z1,base,material);
    return base;
  }

  function buildUtility() {
    const bounds=DETAIL_PLOTS[0], [west,north,east,south]=bounds;
    const y=pad(bounds,'#93938a',.07);
    const cabinet='#72858a', frame='#546067';
    for(const [x,z] of [[7.35,-48.75],[9.95,-49.10]]) {
      block('#656c6a',x,y+.085,z,2.08,.17,1.57);
      block(cabinet,x,y+.79,z,1.75,1.42,1.15);
      block('#9daaa6',x,y+1.50,z,1.89,.15,1.27);
      for(let i=0;i<7;i++) for(const direction of [-1,1]) {
        block('#52636b',x-.62+i*.20,y+1.03,z+direction*.584,.08,.48,.045);
      }
      for(const d of [-.53,0,.53]) {
        stamp(round,'#45545b',x+d,y+1.75,z,.125,.42,.125);
        for(let ring=0;ring<4;ring++) {
          stamp(round,'#919995',x+d,y+1.65+ring*.09,z,.21,.034,.21);
        }
      }
      occupy(x,z,.91,.63);
    }
    for(const x of [6.40,9.05,11.22]) {
      for(const z of [-50.82,-47.52]) {
        block(frame,x,y+1.30,z,.095,2.6,.09);
        stamp(round,'#9da9a0',x,y+2.74,z,.19,.26,.19);
      }
      beam(frame,[x,y+2.53,-50.82],[x,y+2.53,-47.52],.10);
    }
    beam(frame,[6.40,y+2.59,-50.82],[11.22,y+2.59,-50.82],.10);
    beam(frame,[6.40,y+2.59,-47.52],[11.22,y+2.59,-47.52],.10);
    for(let panel=0;panel<5;panel++) {
      const x=6.41+panel*.96;
      beam('#69767b',[x,y+2.56,-50.82],[x+.90,y+2.17,-50.82],.041);
      beam('#69767b',[x,y+2.17,-50.82],[x+.90,y+2.56,-50.82],.041);
    }
    const wire='#6e7a79';
    const corners=[[west,north],[west,south],[east,south],[east,north],[west,north]];
    for(let i=1;i<corners.length;i++) {
      const [ax,az]=corners[i-1],[bx,bz]=corners[i];
      const len=Math.hypot(bx-ax,bz-az), panels=Math.ceil(len/.75);
      for(let n=0;n<=panels;n++) {
        const x=mix(ax,bx,n/panels),z=mix(az,bz,n/panels);
        block(wire,x,y+.62,z,.055,1.24,.055);
        if(n===panels) continue;
        const ex=mix(ax,bx,(n+1)/panels),ez=mix(az,bz,(n+1)/panels);
        for(const h of [.21,1.12]) beam(wire,[x,y+h,z],[ex,y+h,ez],.035);
        for(let j=0;j<3;j++) {
          const t=(j+.5)/3, cx=mix(x,ex,t),cz=mix(z,ez,t);
          block('#778181',cx,y+.65,cz,.026,.90,.026);
        }
        occupy((x+ex)/2,(z+ez)/2,Math.abs(ex-x)/2+.035,Math.abs(ez-z)/2+.035);
      }
    }
  }

  function buildTerraceHouse() {
    const bounds=DETAIL_PLOTS[1],y=pad(bounds,'#9a9983',.08),[west,,east,south]=bounds;
    const timber='#5b5145',wall='#c0b6a0',tile='#414c57';
    const [x,z]=[-33.52,-42.60];
    fitParcel(x,z,0.62,()=>{
      block(wall,x,y+.65,z,3.29,1.30,1.94);
      stamp(roof,tile,x,y+1.28,z,2.24,.59,3.69,Math.PI/2);
      block(timber,x,y+1.73,z-.16,2.38,.96,1.57);
      stamp(roof,'#4b5765',x,y+2.17,z-.16,1.94,.67,2.82,Math.PI/2);
      block(wall,x+1.78,y+.5,z+.48,1.37,1,1.64);
      stamp(roof,tile,x+1.78,y+.99,z+.48,1.62,.46,1.88);
      block(timber,x-.2,y+.23,z+1.12,2.98,.22,.44);
      for(const h of [.18,1.24]) block(timber,x,y+h,z,3.35,.10,1.99);
      for(const u of [-1.30,-.64,0,.64,1.30]) {
        block(timber,x+u,y+.68,z+.983,.073,1.12,.057);
      }
      for(const u of [-1.03,-.32,.48,1.03]) {
        block('#394956',x+u,y+.72,z+1.010,.36,.43,.054);
        if(u===-.32||u===.48) {
          block('#e5be84',x+u,y+.72,z+1.044,.27,.32,.029,0,true);
          windows.push([x+u,y+.73,z+1.069]);
        }
      }
      for(const u of [-.74,.02,.78]) {
        block('#96a4a4',x+u,y+1.72,z+.64,.43,.37,.055);
        block('#403d3b',x+u,y+1.72,z+.675,.027,.39,.025);
      }
      occupy(x,z,1.66,1.05);
      occupy(x+1.78,z+.48,.72,.86);
    });
    for(let i=0;i<13;i++) {
      const sx=mix(west+.18,east-.15,i/12);
      block('#726a53',sx,y+.24,south-.09,.048,.46,.048);
    }
    for(const h of [.14,.37]) block('#827760',(west+east)/2,y+h,south-.09,east-west-.24,.034,.038);
    for(let i=0;i<8;i++) {
      const sz=south+i*.16;
      const py=mix(y,ground(east-.45,south+1.22)+.08,(i+1)/8);
      block('#a09e8e',east-.48,py-.11,sz,.96,.23,.165);
    }
    occupy((west+east)/2,south-.09,(east-west)/2-.14,.048);
  }

  function buildOrnateFacade() {
    const [x,z]=[-38.78,20.77], y=pad(DETAIL_PLOTS[2],'#a6a092',.05);
    const plaster='#bbbfba',trim='#e3dfd0',ink='#526472';
    fitParcel(x,z,0.62,()=>{
      block(plaster,x,y+.94,z,2.45,1.88,3.75);
      block(ink,x,y+1.88,z,2.51,.10,3.82);
      block(trim,x,y+1.80,z,2.57,.10,3.90);
      block('#777c78',x,y+.20,z,2.54,.35,3.80);
      const face=x+1.24;
      block(trim,face,y+1.67,z,.11,.16,3.72);
      for(const d of [-1.59,-.48,.48,1.59]) block(trim,face+.035,y+.9,z+d,.12,1.68,.14);
      for(const d of [-1.11,1.11]) {
        for(const h of [.66,1.26]) {
          block('#3c5769',face+.07,y+h,z+d,.08,.42,.67);
          block(trim,face+.12,y+h-.23,z+d,.075,.05,.75);
          block('#9daca6',face+.125,y+h,z+d,.028,.38,.041);
        }
      }
      block('#4f615f',face+.055,y+.55,z,.12,.91,.58);
      block(trim,face+.11,y+1.06,z,.11,.13,.76);
      block(trim,face-.04,y+1.92,z,.18,.26,.99);
      const arc=(d)=>y+1.98+.39*Math.sqrt(Math.max(0,1-(d/.59)**2));
      for(let i=0;i<10;i++) {
        const a=-.59+i*.118,b=a+.118;
        block(plaster,face-.052,(y+1.89+arc(a+.059))/2,z+a+.059,.16,arc(a+.059)-y-1.89,.128);
        beam(trim,[face+.03,arc(a),z+a],[face+.03,arc(b),z+b],.069);
      }
      const crest=new THREE.Vector3(1,0,0);
      stamp(round,ink,face+.055,y+2.15,z,.22,.035,.22,0,false,
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),crest));
      occupy(x,z,1.28,1.91);
    });
  }

  function detailMountainRoad() {
    const shore=roads.find(road=>road.kind==='shore');
    const entries=[];
    for(let i=1;i<shore.samples.length;i++) {
      const [x,z]=shore.samples[i];
      if(z< -9.35||z> -3.28||x< -40.65) continue;
      const t=i/(shore.samples.length-1);
      // Positive lateral offset is the lake side on this section of the road.
      const [lx,lz]=crossSection(shore,t,1.15),[hx,hz]=crossSection(shore,t,-1.20);
      const fy=ground(x,z)+.025;
      if(ground(lx,lz)<.28) continue;
      entries.push({lx,lz,hx,hz,fy,hy:Math.max(fy+1.10,ground(hx,hz)+.28)});
    }
    for(let i=0;i<entries.length;i++) {
      const a=entries[i];
      if(i%3===0) {
        block('#969e9e',a.lx,a.fy+.24,a.lz,.09,.54,.09);
        block('#e7d6ae',a.lx,a.fy+.46,a.lz,.095,.065,.095);
      }
      const b=entries[i+1];
      if(!b) continue;
      beam('#a7afb1',[a.lx,a.fy+.42,a.lz],[b.lx,b.fy+.42,b.lz],.095);
      const face=([x,y,z])=>[x+.03,y,z];
      const low0=[a.hx,a.fy,a.hz], low1=[b.hx,b.fy,b.hz];
      const high0=[a.hx-.27,a.hy,a.hz], high1=[b.hx-.27,b.hy,b.hz];
      quad(face(low0),face(high0),face(high1),face(low1),i%3===0?'#8b9290':'#87908e');
      beam('#6c7778',high0,high1,.062);
      for(const h of [.32,.66]) {
        beam('#788280',face(low0.map((v,k)=>mix(v,high0[k],h))),
          face(low1.map((v,k)=>mix(v,high1[k],h))),.025);
      }
    }
    const a=entries[Math.floor(entries.length*.46)];
    if(a) signs.push({x:a.hx+.08,z:a.hz+.08,angle:.32,limit:30});
  }
}
