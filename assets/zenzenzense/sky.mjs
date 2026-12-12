// One painted sky per time of day. The deck is shaded from the slope of a
// billowing noise field. The moving stars, flares and meteors stay independent.
export const TAU=Math.PI*2;
export const clamp=t=>Math.max(0,Math.min(1,t));
export const mix=(a,b,t)=>a+(b-a)*t;
export const smooth=t=>clamp(t)**2*(3-2*clamp(t));
export const rand=i=>(Math.sin(i*147.81+45.82)*49835.731%1+1)%1;
export const colors={
  noon:{sky:['#0857b2','#229bf0','#68cafa','#e0fcff','#fff7d9'],cloud:[255,255,255],shadow:[97,157,205],
    tint:[1,1.03,1.08],fog:[.64,.82,.92],deep:[.035,.46,.68],shine:[.73,.97,1],dusk:0},
  gold:{sky:['#223480','#736acf','#ee86a0','#ffa775','#fff5ba'],cloud:[255,203,141],shadow:[86,70,131],
    tint:[1.04,.76,.76],fog:[1,.68,.53],deep:[.27,.28,.59],shine:[1,.61,.19],dusk:.46},
  blue:{sky:['#060d38','#1c337c','#3563c5','#9788e8','#ffc399'],cloud:[255,172,171],shadow:[45,49,114],
    tint:[.47,.46,.79],fog:[.64,.51,.76],deep:[.08,.15,.47],shine:[1,.48,.49],dusk:.77},
  night:{sky:['#020523','#081852','#123786','#2362aa','#8fdfff'],cloud:[101,165,225],shadow:[14,24,73],
    tint:[.145,.21,.39],fog:[.12,.28,.55],deep:[.025,.09,.26],shine:[.22,.58,1],dusk:1}
};

export function glow(g,x,y,r,color,power=1,stretch=1){
  g.save();g.globalAlpha*=clamp(power);g.translate(x,y);g.scale(1,stretch);
  const f=g.createRadialGradient(0,0,0,0,0,r);
  f.addColorStop(0,color);f.addColorStop(.27,color+'74');f.addColorStop(1,color+'00');
  g.fillStyle=f;g.fillRect(-r,-r,2*r,2*r);g.restore();
}
export function star(g,x,y,r,c){
  g.fillStyle=c;g.beginPath();
  for(let j=0;j<8;j++){
    const a=j*TAU/8,R=j%2?r*.13:r;
    g.lineTo(x+Math.cos(a)*R,y+Math.sin(a)*R*1.45);
  }
  g.fill();
}

function clouds(){
  const w=1152,h=448,field=new Float32Array(w*h);
  let seed=535;
  const table=Float32Array.from({length:65536},()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const f=(x,y)=>table[(x&255)+((y&255)<<8)];
  for(let k=0;k<8;k++){
    const m=2**k/140, strength=.56**k;
    for(let y=0;y<h;y++){
      const Y=y*m*1.8,j=Y|0,b=smooth(Y-j);
      for(let x=0;x<w;x++){
        const X=x*m,i=X|0,a=smooth(X-i);
        field[y*w+x]+=strength*mix(mix(f(i,j),f(i+1,j),a),mix(f(i,j+1),f(i+1,j+1),a),b);
      }
    }
  }
  return pal=>{
    const c=document.createElement('canvas');c.width=w;c.height=h;
    const g=c.getContext('2d'),pic=g.createImageData(w,h),px=pic.data;
    for(let i=0;i<field.length;i++){
      const y=(i/w|0)/h,v=field[i],depth=v+.36*y-1.31;
      const rim=v-field[Math.max(0,i-w*6+4)];
      const lum=clamp(.43+rim*3.6+.58*smooth(1-depth*8)+y*.19);
      for(let j=0;j<3;j++)px[4*i+j]=mix(pal.shadow[j],pal.cloud[j],lum);
      px[4*i+3]=255*smooth(depth*15)*smooth(y*7)*smooth((1-y)*6);
    }
    g.putImageData(pic,0,0);return c;
  };
}

export function createSky(){
  const paint=clouds(),cache=new Map();
  return function sky(g,w,h,frame,horizon){
    const {light:p,time:t,sun,beat}=frame;
    const y=h*Math.max(.15,horizon),u=Math.min(w,h);
    const ramp=g.createLinearGradient(0,y-h*.91,0,y+h*.035);
    p.sky.forEach((c,i)=>ramp.addColorStop([0,.3,.61,.84,1][i],c));
    g.fillStyle=ramp;g.fillRect(0,0,w,h);
    if(!cache.has(p))cache.set(p,paint(p));
    if(p.dusk>.5){
      g.save();g.globalCompositeOperation='lighter';
      for(let i=0;i<1300;i++){
        const x=(rand(i)+t*.0009)%1*w,Y=rand(i+4927)*y;
        const a=rand(i+645)**4, r=.42+a*1.47;
        g.globalAlpha=(.23+.72*a)*(.75+.25*Math.sin(t*3+i));
        if(i%31===0)star(g,x,Y,r*2.4,'#aadfff');
        else {g.fillStyle='#d8eeff';g.fillRect(x,Y,r,r)}
      }
      for(let i=0;i<9;i++)glow(g,w*i/9,y*(.16+i*.05),u*.22,'#2559b9',.2,.59);
      g.restore();
    }
    const cw=Math.max(w*1.56,h*1.6);
    g.save();g.globalAlpha=p===colors.night?.73:.94;
    g.drawImage(cache.get(p),-(cw-w)*(.47+.32*Math.sin(t*.13)+.25*(.5-sun)),y-h*.93,cw,h*.96);
    g.restore();
    const x=w*sun,sy=y-h*(p===colors.noon?.33:p===colors.gold?.118:.068);
    g.save();g.globalCompositeOperation='lighter';
    const warm=p===colors.gold||p===colors.blue;
    glow(g,x,sy,u*.67,warm?'#ff9942':'#67acff',.53);
    glow(g,x,sy,u*.245,warm?'#ffd572':'#d1faff',.9);
    glow(g,x,sy,w*.49,'#ffc08b',.56+beat*.2,.011);
    g.fillStyle='#fff9d9';g.beginPath();g.arc(x,sy,u*.033,0,TAU);g.fill();
    g.restore();
    // Ridges below the far clip plane.
    for(let j=0;j<3;j++){
      g.beginPath();g.moveTo(0,h);
      for(let i=0;i<=256;i++){
        const x=i/256,a=x*22+j*71+t*.041;
        const v=.075+Math.sin(a*.58)*.035+Math.cos(a*1.37)*.021+Math.cos(a*4)*.009+rand(i+j*22)*.008;
        g.lineTo(x*w,y-(v-.026*j)*h);
      }
      g.lineTo(w,h);g.fillStyle='rgb('+p.fog.map((v,k)=>Math.floor(v*(248-25*j)+(k===2?27:0))).join(',')+')';g.fill();
    }
  };
}

// Curved ion and dust tails. The direction is continuous through the split.
export function comet(g,w,h,t,x,y,dx,dy,red,strength){
  const u=Math.min(w,h),s=red?'#ff3967':'#38baff';
  g.save();g.globalCompositeOperation='lighter';g.globalAlpha=clamp(strength);
  g.translate(x*w,y*h);g.rotate(Math.atan2(dy*h,dx*w));
  const len=Math.hypot(dx*w,dy*h);
  const grad=g.createLinearGradient(0,0,len,0);
  grad.addColorStop(0,'#fff5ee');grad.addColorStop(.12,s);grad.addColorStop(1,s+'00');
  for(let j=0;j<4;j++){
    g.strokeStyle=grad;g.globalAlpha=clamp(strength)*[.055,.19,.5,1][j];
    g.lineWidth=u*[.077,.032,.013,.003][j];g.beginPath();
    g.moveTo(0,0);g.quadraticCurveTo(len*.38,u*.015,len,-u*.09);g.stroke();
  }
  for(let i=0;i<250;i++){
    const f=(rand(i)+t*(.23+.09*rand(i+1)))%1;
    const k=f*.35+(1-Math.sqrt(1-f))*.65;
    const Y=u*(.03*k-.12*k*k+(rand(i+4)-.5)*(.024+.17*f));
    g.globalAlpha=(1-f)*clamp(strength);g.fillStyle=i%3?s:'#fcefff';
    g.fillRect(len*(k*.76+.24*k),Y,1+rand(i+8)*u*.022,.45+rand(i+32)*1.6);
  }
  g.globalAlpha=clamp(strength);
  glow(g,0,0,u*.14,s);glow(g,0,0,u*.048,'#ffffff');
  g.rotate(-Math.atan2(dy*h,dx*w));glow(g,0,0,u*.32,s,.99,.022);
  star(g,0,0,u*.029,'#ffffff');g.restore();
}
