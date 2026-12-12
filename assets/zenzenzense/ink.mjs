import {clamp,glow,mix,rand,smooth,star,TAU} from './sky.mjs';

function line(g,pts,w,col){
  g.strokeStyle=col;g.lineWidth=w;g.beginPath();
  for(const [x,y] of pts)g.lineTo(x,y);
  g.stroke();
}

// Profile cutouts. Legs alternate a planted foot with a bent recovery leg.
// The two ends of the hair tie lag the head on each stride.
function figure(g,x,y,h,girl,phase,speed,reach,time,dir=girl?-1:1){
  const swing=Math.sin(phase)*speed;
  g.save();g.translate(x,y-Math.abs(swing)*h*.034);g.scale(dir*h/100,h/100);
  g.lineCap='round';g.lineJoin='round';
  const ink='#14152d',edge='#ffe0ba';
  const hip=-49,lean=9*speed;
  for(const s of [-1,1]){
    const a=s*swing*.82+s*.095;
    const bend=speed*(.28+Math.max(0,s*Math.cos(phase))*1.24);
    const k=[s*1.2+23*Math.sin(a),hip+23*Math.cos(a)];
    const f=[k[0]+23*Math.sin(a-bend),k[1]+23*Math.cos(a-bend)];
    line(g,[[0,hip],k],girl?6:8,ink);
    line(g,[k,f],girl?4.5:6,ink);
    line(g,[f,[f[0]+5,f[1]+1]],3.8,ink);
    line(g,[[k[0]+3,k[1]],[f[0]+2.2,f[1]]],.48,edge);
  }
  g.translate(0,hip);g.rotate(.28*speed+.018*Math.sin(time*2));
  g.fillStyle=ink;
  const path=(d,c)=>{g.fillStyle=c;g.fill(new Path2D(d))};
  path('M-8 -27 Q0 -35 8 -27 L7 -11 L9 3 L-10 3 L-7 -13 Z',girl?'#333558':'#202745');
  if(girl){
    path('M-8 -5 L8 -5 L13 14 L7 13 L6 15 L0 14 L-8 16 L-19 14Z',ink);
    for(let i=-2;i<=2;i++)line(g,[[i*2,-1],[i*5-3,13]],.62,'#48415a');
  }else{
    path('M-6 -28 L6 -28 L8 -5 L1 -1Z','#f4e0c0');
    path('M2 -26 L5 -26 L6 -9 L3 -12Z','#a9243d');
    path('M-7 -25 Q-16 -27 -15 -20 L-15 -7 Q-12 -4 -7 -5Z',ink);
  }
  for(const s of [1,-1]){
    const angle=-s*swing*.9+s*.085+reach*.88;
    const ax=15*Math.sin(angle),ay=-26+15*Math.cos(angle);
    const a=angle+.27+speed*1.04+reach*.53;
    const hand=[ax+15*Math.sin(a),ay+15*Math.cos(a)];
    line(g,[[0,-26],[ax,ay],hand],5.8,s<0?'#252945':ink);
    line(g,[hand,[hand[0]+2.9*Math.sin(a),hand[1]+2.9*Math.cos(a)]],3.3,'#edaa8d');
  }
  line(g,[[0,-29],[0,-35]],5,'#cb897e');
  path('M-5 -38 Q-7 -47 2 -48 Q8 -48 7 -41 L8 -39 L7 -38 L6 -34 L1 -33 L-4 -36Z','#f4c2a3');
  line(g,[[4,-40],[5.8,-40]],.8,ink);
  if(girl){
    path('M-8 -32 Q-13 -50 -1 -51 Q8 -52 8 -42 L6 -44 L5 -41 L2 -44 L2 -34 L-2 -38 L-3 -31Z',ink);
    g.beginPath();g.arc(-8,-40,4.2,0,TAU);g.fill();
    for(let i=0;i<2;i++){
      g.beginPath();g.moveTo(-8,-40);
      g.bezierCurveTo(-14,-29,-19-lean,-43,-26-lean*1.6,-37+i*4+Math.sin(time*7+i)*3);
      g.strokeStyle=i?'#ff482e':'#b31c34';g.lineWidth=1.5;g.stroke();
    }
  }else path('M-7 -31 L-10 -39 L-8 -38 L-11 -45 L-8 -44 L-9 -49 L-5 -47 L-4 -52 L0 -50 L4 -53 L6 -50 L10 -49 L8 -47 L9 -43 L6 -45 L5 -42 L2 -46 L1 -39 L-2 -41 L-3 -34Z',ink);
  line(g,[[7,-46],[7.5,-43]],.6,edge);
  g.restore();
}

export function people(g,w,h,cue,town,onLeft){
  const {time:t,count,u,shot}=cue;
  const size=Math.min(w,h),walk=shot==='walk',run=shot==='run';
  if(walk||run||shot==='twilight'){
    const y=h*.79,level=shot==='twilight';
    g.fillStyle='#101632';g.fillRect(0,y,w,h);
    const travel=(level?0:run?.83:.31)*t*size*(onLeft?-1:1);
    if(town||level){
      g.beginPath();
      for(let i=0;i<480;i++){
        const x=((i*w/478+travel)%w+w)%w,high=rand(i)*size*.057;
        g.moveTo(x,y+1);g.lineTo(x+high*.54*Math.sin(t*3+i*.1),y-high);g.lineTo(x+3,y+1);
      }
      g.fill();
    }else{
      for(let j=0;j<3;j++)g.fillRect(0,y-size*(.05+j*.051),w,2);
      const gap=size*.29;
      for(let x=(travel%gap)-gap;x<w;x+=gap)g.fillRect(x,y-size*.155,4,size*.16);
    }
    if(!level){
      for(let j=0;j<48;j++){
        const x=((rand(j+17)*w+travel*(1+rand(j)))%w+w)%w;
        g.fillStyle=town?'#4e647d5e':'#899adc4d';
        g.fillRect(x,y+rand(j+4)*size*.2,size*rand(j+24)*.12,1);
      }
    }
    const gap=level?mix(.29,.068,smooth(u)):.224;
    const H=size*(level?.29:run?.385:.28);
    for(const girl of [false,true]){
      if(!level&&girl!==town)continue;
      figure(g,w*.5+(level?(girl?1:-1):onLeft?-1:1)*w*gap,y,H*(girl?.95:1),girl,count*Math.PI*(walk?.56:1),level?0:run?1:.42,level?smooth(u):0,t,level?undefined:onLeft?1:-1);
    }
  }
  if(shot==='stairs'||shot==='promise'){
    const meet=shot==='promise',f=meet?1:smooth(u);
    const y=h*(meet?.78:.83);
    const gap=size*mix(.33,.108,f),H=size*(meet?.43:.325);
    for(const girl of [false,true])figure(g,w*.5+(girl?1:-1)*gap,y,H*(girl?.94:1),girl,count*1.73,.56*(1-f),meet?smooth(u):0,t);
  }
}

export function carriage(g,w,h,t){
  const u=Math.min(w,h);
  g.fillStyle='#0f1734';
  g.fillRect(0,0,w,h*.065);g.fillRect(0,h*.9,w,h*.1);
  for(const x of [.04,.95]){
    g.fillRect(w*x,0,u*.026,h);
    g.fillStyle='#8794ae';g.fillRect(w*x+u*.026,0,2,h);
    g.fillStyle='#101934';
  }
  for(let j=0;j<6;j++){
    g.save();g.translate(w*(.12+j*.15),h*.06);g.rotate(.075*Math.sin(t*3+j*.19));
    line(g,[[0,0],[0,u*.13]],u*.014,'#37364d');
    line(g,[[0,u*.13],[-.032*u,u*.183],[.032*u,u*.183],[0,u*.13]],u*.011,'#ebe1cb');
    g.restore();
  }
  g.fillStyle='#e8f3ff1c';
  for(const x of [.34,.49]){
    g.beginPath();g.moveTo(w*x,0);g.lineTo(w*(x+.1),0);g.lineTo(w*x-h*.3,h);g.lineTo(w*(x-.1)-h*.3,h);g.fill();
  }
}

export function threads(g,w,h,cue,mouse){
  const {time:t,local,u,hit}=cue;
  const size=Math.min(w,h),cy=h*(.35+mouse.y*.3);
  g.save();g.lineCap='round';
  g.globalCompositeOperation='lighter';
  glow(g,w/2,cy,size*.48,'#a32767',.48);
  g.restore();
  // Over-under ordering alternates at the crossings of the two bundles.
  for(let j=0;j<130;j++){
    const x=(j-1)*w/128;
    const f=p=>Math.sin(p/w*TAU*1.38-t*2+mouse.x);
    const front=Math.cos(x/w*TAU*1.38-t*2+mouse.x)>0?1:-1;
    for(const s of [-front,front]){
      const path=p=>cy+s*size*(.17+.065*Math.cos(local*1.6))*f(p);
      const width=size*(s===front?.068:.044)*(1+hit*.06);
      for(let i=-4;i<=4;i++){
        const point=p=>[p,path(p)+(i/9+.04*Math.sin(p/5+t*4))*width];
        const col=s>0?['#891635','#f5413e','#ff9360']:['#2d338d','#587aea','#acecff'];
        line(g,[point(x),point(x+w/128)],width*.16,col[(i+4)%3]);
      }
    }
  }
  for(let i=0;i<160;i++){
    const k=(rand(i)+u*.6)%1;
    star(g,w*k,h*rand(i+176),size*(.001+.006*rand(i+776)),i%2?'#ffe0a2':'#83edff');
  }
}

export function motes(g,w,h,cue,mouse){
  const {time:t,shot,intensity,hit}=cue, size=Math.min(w,h);
  const petals=shot==='stairs'||shot==='promise',lantern=shot==='lanterns';
  g.save();
  if(!petals)g.globalCompositeOperation='lighter';
  if(['race','dive','chase','rails','run'].includes(shot)){
    const side=shot==='run'||shot==='race';
    for(let i=0;i<58;i++){
      const a=TAU*rand(i+144),f=(rand(i+295)+t*1.85)%1;
      const x=w*(.5+Math.cos(a)*(.37+f*.38)),y=h*(.5+Math.sin(a)*(.36+f*.37));
      g.globalAlpha=(.055+.14*hit)*Math.sin(f*Math.PI);
      line(g,[[x,y],[x+(side?w*.18:(x-w*.5)*.36),y+(side?0:(y-h*.5)*.36)]],.6+rand(i)*1.4,'#ccf2ff');
    }
  }
  for(let i=0;i<(lantern?60:116);i++){
    const z=rand(i+141),speed=.13+z*.28;
    const v=(rand(i+251)+t*speed*(lantern?.27:petals?.46:intensity))%1;
    const x=w*((rand(i+486)+v*.16+Math.sin(t+i)*.012+(mouse.x-.5)*.09*z+1)%1);
    const y=h*(lantern?1-v:v),r=size*(.002+.009*z**4);
    g.globalAlpha=Math.sin(v*Math.PI)*.93;
    if(lantern){
      glow(g,x,y,r*7,'#ff601a',.8);
      g.fillStyle='#ffb645';g.fillRect(x-r,y-r,r*2,r*2.9);
      g.fillStyle='#fff0b8';g.fillRect(x-r*.74,y,r*1.48,r*1.8);
    }else if(petals){
      g.beginPath();g.ellipse(x,y,r*1.8,r*.74,t*3+i,0,TAU);g.fillStyle='#ffd6e4';g.fill();
    }else{
      g.fillStyle=i%3?'#ffe9c4':'#8edaff';g.fillRect(x,y,r*.52,r*(.58+hit*intensity));
    }
  }
  g.restore();
}

export function musubi(g,w,h,t,p,trail,bursts,dt){
  const s=Math.min(w,h),x=p.x*w,y=p.y*h,L=Math.max(4,s*.013);
  if(!trail.length)for(let i=0;i<34;i++)trail.push([x-i*L,y+Math.sin(i*.19)*14]);
  trail[0]=[x,y];
  for(let i=1;i<trail.length;i++){
    const [a,b]=trail[i-1],q=trail[i];
    const dx=q[0]-a,dy=q[1]+dt*(21+16*Math.sin(t*4+i*.22))-b;
    const d=Math.hypot(dx,dy)||1;
    q[0]=a+L*dx/d;q[1]=b+L*dy/d;
  }
  g.save();g.lineJoin=g.lineCap='round';
  for(const [a,b,born] of bursts){
    const age=t-born;
    if(age<0||age>1.35)continue;
    g.globalAlpha=(1-age/1.35)**2;
    g.strokeStyle='#fff1c3';g.lineWidth=1.8;
    g.beginPath();g.arc(a*w,b*h,s*(.01+.23*age),0,TAU);g.stroke();
    for(let i=0;i<29;i++){
      const d=s*(.035+rand(i)*.31)*Math.sqrt(age);
      star(g,a*w+Math.cos(i*23)*d,b*h+Math.sin(i*23)*d+age**2*s*.09,2+rand(i+30)*4,i%2?'#ff6462':'#fff5bf');
    }
  }
  const r=Math.max(3,s*.0056);
  for(let j=3;j>=0;j--){
    g.globalAlpha=1-j*.21;
    const pts=trail.slice(j*8,j*8+9);
    line(g,pts,r*1.3,'#8d1329');line(g,pts,r,'#ff3536');
    g.setLineDash([r*.63,r*1.55]);g.lineDashOffset=-t*14;line(g,pts,r*.39,'#ffce87');g.setLineDash([]);
  }
  glow(g,x,y,r*8,'#ff532a',.59);
  const knot=[];
  for(let i=0;i<=96;i++){
    const a=i*TAU/96;
    knot.push([x+r*3.8*Math.cos(a)*Math.sin(2*a),y+r*3.8*Math.sin(a)*Math.sin(2*a)]);
  }
  line(g,knot,r*1.12,'#9b122b');line(g,knot,r*.66,'#ff6a46');line(g,knot,r*.2,'#ffef9a');
  star(g,x,y,r*1.65,'#fff7d2');g.restore();
}
