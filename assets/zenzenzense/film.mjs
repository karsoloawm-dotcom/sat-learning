import {createPlaces} from './places.mjs';
import {camera,rural,score} from './score.mjs';
import {clamp,rand,smooth,createSky,comet} from './sky.mjs';
import {carriage,people,motes,musubi,threads} from './ink.mjs';

// Retain a moving landscape, the duet and the interactive seam without WebGL.
function paper(g,w,h,frame,town,sky){
  sky(.65);
  const t=frame.time;
  if(town){
    const grad=g.createLinearGradient(0,h*.65,0,h);
    grad.addColorStop(0,frame.light.sky[3]);grad.addColorStop(1,frame.light.sky[1]);
    g.fillStyle=grad;g.fillRect(0,h*.65,w,h);
    for(let i=0;i<260;i++){
      g.fillStyle='#f1ddfc60';g.fillRect(w*rand(i)+8*Math.sin(t+i),h*(.65+.35*rand(i+440)),w*.028,1);
    }
  }
  for(let j=0;j<2;j++)for(let i=0;i<70;i++){
    const x=((i/70-t*(.012+j*.018))%1+1)%1*w;
    const r=rand(i+j*92),y=h*(.68+j*.04-r*(town?.115:.43));
    g.fillStyle=j?'#202948':'#4d6082';
    g.fillRect(x,y,w/60,town?h*.1:h-y);
    for(let k=0;k<4;k++){
      g.fillStyle='#ffdf96';g.fillRect(x+w*.004,y+h*(.01+k*.016),w*.006,2);
    }
  }
  if(town)return;
  g.fillStyle='#151730';g.fillRect(0,h*.84,w,9);
  for(let i=0;i<8;i++){
    const x=w*(2-(t*.23)%3-i*.185);
    g.fillStyle='#e4dbcd';g.fillRect(x,h*.73,w*.18,h*.11);
    g.fillStyle='#df4842';g.fillRect(x,h*.809,w*.18,h*.014);
    for(let j=0;j<5;j++){g.fillStyle='#252942';g.fillRect(x+w*(.007+.035*j),h*.743,w*.024,h*.052)}
  }
}

export function createFilm(canvas){
  const g=canvas.getContext('2d',{alpha:false}),sky=createSky();
  let places,w,h,dpr,last=0,handle=0,drag=false,swap=false,manual=null,hasPointer=false;
  const pointer={x:.77,y:.71},focus={x:.5,y:.5},trail=[],bursts=[];
  try{places=createPlaces()}catch(e){console.warn('Using illustrated scenery',e)}
  const fallback=()=>{places?.dispose();places=null};
  canvas.addEventListener('pointerdown',down);
  canvas.addEventListener('pointermove',move);
  canvas.addEventListener('lostpointercapture',release);
  function move(e){
    hasPointer=true;
    pointer.x=clamp(e.clientX/w);pointer.y=clamp(e.clientY/h);
    if(drag)manual=clamp(pointer.x+(pointer.y-.5)*.26);
  }
  function down(e){
    if(!e.isPrimary)return;
    canvas.setPointerCapture(e.pointerId);drag=true;move(e);
    bursts.push([pointer.x,pointer.y,last]);
    if(bursts.length>12)bursts.shift();
  }
  function release(){drag=false;manual=null}
  function resize(){
    w=innerWidth;h=innerHeight;
    dpr=Math.min(devicePixelRatio||1.0,2,Math.sqrt(2500000/(w*h)));
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    g.setTransform(dpr,0,0,dpr,0,0);
    const ratio=Math.min(dpr,Math.sqrt(1600000/(w*h)));
    places?.resize(Math.round(w*ratio),Math.round(h*ratio));
    trail.length=0;
  }
  resize();
  let airborne;
  function landscape(town,cue,onLeft){
    const frame=camera(cue,town,focus),{shot,time:t,u}=cue;
    if(frame.aerial)airborne=true;
    const drawSky=y=>{
      sky(g,w,h,frame,y);
      if(shot==='wish'||shot==='split'||shot==='skyline'||shot==='after'){
        const split=shot==='split',a=split?smooth((t-249.75)/2.8):0;
        const x=.48-.26*u+(focus.x-.5)*.13, py=.16+.225*u+(focus.y-.5)*.14;
        const power=shot==='after'?1-u:.94;
        comet(g,w,h,t,x,py,1,-.51,false,power);
        if(split)comet(g,w,h,t,x+.32*a,py+.13*a,.75,-.76,true,clamp(a*8));
      }
    };
    if(shot==='braid'){
      sky(g,w,h,frame,1.3);threads(g,w,h,cue,focus);return;
    }
    let rendered=false;
    if(places){
      try{rendered=places.paint(g,w,h,frame,drawSky)}
      catch(e){console.warn('Switching to paper scenery',e);fallback()}
    }
    if(!rendered)paper(g,w,h,frame,town,drawSky);
    if(shot==='window'&&!town)carriage(g,w,h,t);
    people(g,w,h,cue,town,onLeft);
  }
  function draw(t,dt){
    const cue=score(t),{local,shot,intensity,paired}=cue;
    last=t;
    const ease=1-Math.exp(-11*dt);
    for(const key of ['x','y'])focus[key]+=ease*(pointer[key]-focus[key]);
    const home=rural(shot);
    const automatic=paired?.5+.065*Math.sin(t*1.7):home?1.16:-.16;
    if(t<.05)handle=automatic;
    handle+=((manual??automatic)-handle)*(drag?.64:ease);
    g.save();
    g.fillStyle='#04051a';g.fillRect(0,0,w,h);
    airborne=false;
    if(shot!=='black'){
      if(handle>-.131){
        g.save();
        if(handle<1.13){
          g.beginPath();g.moveTo(0,0);g.lineTo(w*(handle+.13),0);
          g.lineTo(w*(handle-.13),h);g.lineTo(0,h);g.clip();
        }
        landscape(!swap,cue,true);g.restore();
      }
      if(handle<1.13){
        g.save();
        if(handle>-.13){
          g.beginPath();g.moveTo(w,0);g.lineTo(w*(handle+.13),0);
          g.lineTo(w*(handle-.13),h);g.lineTo(w,h);g.clip();
        }
        landscape(swap,cue,false);g.restore();
      }
      if(handle>-.13&&handle<1.13){
        g.save();g.lineWidth=Math.max(2,Math.min(w,h)*.004);
        g.shadowColor='#ff312b';g.shadowBlur=11;g.strokeStyle='#fa3932';
        g.beginPath();g.moveTo(w*(handle+.13),0);g.lineTo(w*(handle-.13),h);g.stroke();
        g.strokeStyle='#ffdea1';g.lineWidth=1;g.stroke();g.restore();
      }
      if(!airborne)motes(g,w,h,cue,focus);
      const dim=g.createRadialGradient(w*.5,h*.48,Math.min(w,h)*.24,w*.5,h*.48,Math.hypot(w,h)*.55);
      dim.addColorStop(0,'#08092700');dim.addColorStop(1,airborne?'#090e2226':'#09072978');g.fillStyle=dim;g.fillRect(0,0,w,h);
      if(t>1.7){
        const flash=(shot==='orbit'||shot==='stairs'||shot==='split')?.48:.14*intensity;
        g.globalAlpha=flash*Math.exp(-local*9);
        g.fillStyle='#fff6e4';g.fillRect(0,0,w,h);
        g.globalAlpha=1;
      }
      if(t>276){
        g.fillStyle='rgba(3,5,20,'+smooth((t-276)/6.6)+')';g.fillRect(0,0,w,h);
      }
    }
    if(!hasPointer){
      pointer.x=.72+Math.sin(t*.83)*.14;pointer.y=.67+Math.cos(t*1.1)*.095;
    }
    musubi(g,w,h,t,pointer,trail,bursts,dt);
    g.restore();
  }
  return {
    ready:places?.ready,draw,resize,flip(){swap=!swap},
    reset(){last=0;handle=1.16;swap=false;release();bursts.length=trail.length=0},
    dispose(){
      fallback();
      canvas.removeEventListener('pointerdown',down);
      canvas.removeEventListener('pointermove',move);
      canvas.removeEventListener('lostpointercapture',release);
    }
  };
}
