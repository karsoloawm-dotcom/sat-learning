// Dimensions are in the shared basin's authoring coordinates, including navigation.
function lessonBoard(THREE,root,owned,x,y,z,lesson) {
  const canvas=document.createElement('canvas');
  canvas.width=1024; canvas.height=236;
  const g=canvas.getContext('2d');
  g.fillStyle='#294a42'; g.fillRect(0,0,1024,236);
  let seed=83;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(let i=0;i<9000;i++) {
    g.fillStyle=random()<.48?'#edf4d817':'#0c322222';
    g.fillRect(random()*1024,random()*236,1+random()*4,1);
  }
  function line(points,color='#eeeacb',width=2) {
    g.beginPath(); g.strokeStyle=color; g.lineWidth=width;
    points.forEach(([a,b],i)=>i?g.lineTo(a,b):g.moveTo(a,b)); g.stroke();
  }
  function write(words,a,b,size,color='#eeeacb') {
    g.fillStyle=color; g.font='italic '+size+'px Georgia, "Yu Mincho", serif'; g.fillText(words,a,b);
  }
  const lessons=[
    ['国語   Japanese literature','かたわれ時   Kataware-doki','When does day become night?','Twilight over Itomori'],
    ['理科   Astronomy','ティアマト彗星   Comet Tiamat','Sketch the comet and its two trails.','Oct. 4   •   Observation log'],
    ['郷土研究   Local studies','組紐   Kumihimo','Trace a cord through one full repeat.','Miyamizu   •   Weaving study']
  ];
  const [subject,title,prompt,caption]=lessons[lesson];
  write(subject,32,42,26,'#f2d796'); write(title,32,107,43);
  line([[32,121],[490,119]],'#d5c894'); write(prompt,32,172,26); write(caption,603,203,23,'#f0c5ab');
  if(lesson===0) {
    line([[590,145],[649,99],[680,115],[735,73],[799,111],[852,86],[962,146]],'#a2cdd0',3);
    line([[590,152],[962,152]]);
    g.beginPath();g.arc(819,132,19,Math.PI,Math.PI*2);g.strokeStyle='#ffd093';g.stroke();
  } else if(lesson===1) {
    for(const [i,color] of ['#b4e8ec','#e9b7ca'].entries()) {
      line([[625,145+i*13],[712,111+i*14],[826,64+i*8],[957,38+i*2]],color,4-i);
    }
    for(const [a,b] of [[625,145],[625,158]]) {g.beginPath();g.arc(a,b,5,0,2*Math.PI);g.fillStyle='#f6e9bf';g.fill();}
  } else {
    ['#eda896','#e5c982','#afcfce'].forEach((c,j)=>{
      const points=Array.from({length:110},(_,i)=>[601+i*3.15,101+Math.sin(i*.11+j*2.094)*33]);
      line(points,c,5);
    });
  }
  paintedPanel(THREE,root,owned,canvas,x,y,z,.69,.365);
}

function paintedPanel(THREE,root,owned,canvas,x,y,z,width,height) {
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  const mat=new THREE.MeshBasicMaterial({map:texture});
  const geo=new THREE.PlaneGeometry(width,height);
  const face=new THREE.Mesh(geo,mat);
  face.position.set(x,y,z); root.add(face); owned.push(texture,mat,geo);
  return face;
}

export function schoolAnnex({THREE,root,owned,block,solid,base}) {
  const wall='#e0d8be', timber='#8f6748', steel='#627375';
  const front=31.36, back=29.94, width=1.18, left=34.81;
  for(let room=0;room<3;room++) {
    const x=left+(room+.5)*width;
    const box=(c,dx,h,z,w,ht,d)=>block(c,x+dx,base+h,z,w,ht,d);
    const partition=(dx,z,w,d)=>solid(wall,x+dx,base+.445,z,w,.89,d);
    partition(0,back,width,.028);
    partition(-width/2,(back+front)/2,.03,front-back);
    if(room===2) partition(width/2,(back+front)/2,.03,front-back);
    // An open sliding-door bay leads directly from the covered gallery to the central aisle.
    for(const side of [-1,1]) {
      const dx=side*.366;
      solid(wall,x+dx,base+.105,front,.444,.21,.03);
      box(steel,dx,.425,front,.444,.025,.04);
      for(const off of [-.20,0,.20]) box(steel,dx+off,.32,front,.012,.22,.022);
      box(wall,dx,.70,front,.444,.46,.036);
    }
    box(wall,0,.699,front,.29,.442,.036);
    box(timber,0,.47,front,.32,.032,.043);
    for(const side of [-1,1]) box(timber,side*.142,.237,front,.02,.474,.042);
    box('#b99369',0,.008,30.65,width-.03,.016,1.39);
    for(let board=0;board<14;board++) box('#957352',0,.017,29.99+board*.097,width-.03,.003,.004);
    box('#ced5cb',0,.89,30.70,width+.01,.07,1.64);
    box('#b5b39d',0,.94,31.43,width+.01,.065,.50);
    box('#e2d5ae',0,.853,30.72,.43,.018,.052);
    box(timber,0,.37,back+.032,.73,.405,.035);
    lessonBoard(THREE,root,owned,x,base+.37,back+.052,room);
    box('#bc996f',0,.166,back+.060,.73,.022,.047);
    box('#ece6d5',-.14,.183,back+.067,.047,.009,.010);
    box('#6b625e',.19,.187,back+.062,.056,.018,.028);
    // The timetable plate is readable from the gallery before choosing a room.
    const plate=document.createElement('canvas');
    plate.width=384; plate.height=96;
    const g=plate.getContext('2d');
    g.fillStyle='#384f50'; g.fillRect(0,0,384,96);
    g.strokeStyle='#d2bd82'; g.lineWidth=4; g.strokeRect(6,6,372,84);
    g.fillStyle='#faf1cf'; g.font='bold 35px Georgia, serif';
    g.textAlign='center'; g.fillText(['1-A   Literature','1-B   Astronomy','1-C   Local Studies'][room],192,60);
    paintedPanel(THREE,root,owned,plate,x,base+.564,front+.030,.39,.15);
    // A lectern, lesson book and pinned papers frame the teaching wall.
    solid('#977047',x-.36,base+.16,30.13,.22,.28,.092);
    box('#d2aa78',-.36,.307,30.13,.25,.023,.12);
    box('#d2cbb5',-.34,.324,30.14,.085,.009,.052);
    box('#9b7853',.459,.395,back+.038,.165,.30,.028);
    box('#e3dcc5',.443,.416,back+.056,.085,.19,.01);
    box('#d1b79c',.492,.356,back+.063,.053,.13,.01);
    for(const dx of [-.575,.575]) {
      box('#b19e80',dx,.091,30.66,.019,.155,1.35);
      box(timber,dx,.174,30.66,.024,.014,1.35);
    }
    for(const z of [30.32,30.97]) {
      box(steel,0,.827,z,.37,.028,.049);
      box('#f6e6b9',0,.809,z,.34,.01,.038);
    }
    for(const side of [-1,1]) for(let row=0;row<3;row++) {
      const dx=side*.287,z=30.38+row*.29;
      solid('#b18a61',x+dx,base+.147,z,.17,.022,.082);
      for(const offset of [-.068,.068]) {
        box(steel,dx+offset,.078,z,.012,.136,.054);
        box(steel,dx+offset,.05,z+.102,.012,.091,.036);
      }
      box('#ab7d52',dx,.087,z+.10,.116,.016,.068);
      box('#ac8058',dx,.14,z+.129,.116,.088,.014);
      if((room+row+(side===1?1:0))%3===0) box('#d1c6a5',dx,.161,z,.065,.006,.044);
    }
    box('#e0dbca',0,1.49,30.56,width,1.12,1.65);
    box('#70848a',0,2.09,30.58,width+.012,.09,1.79);
    for(let i=0;i<3;i++) {
      const dx=(i-1)*.31;
      box('#647e89',dx,1.50,31.40,.28,.47,.032);
      box('#c4c5b2',dx,1.50,31.42,.014,.47,.012);
    }
    box('#869389',-.58,.44,31.62,.035,.88,.035);
  }
}

export function shrineCourt({THREE,root,owned,block,beam,stamp,roof,quad,solid,lamps,base}) {
  const red='#954e36', wood='#7f583d', brass='#b39861', dark='#435352';
  const box=(color,x,h,z,w,ht,d)=>block(color,x,base+h,z,w,ht,d);
  // A braided shimenawa sags between the front pillars; alternating folds form the shide.
  const strand=(t,i)=>[-33.66+4.52*t,base+1.51-.36*Math.sin(Math.PI*t)+.029*Math.cos(t*58+i),-52.64+.028*Math.sin(t*58+i)];
  for(let i=0;i<3;i++) for(let j=0;j<42;j++) {
    const phase=i*Math.PI*2/3;
    beam(['#ad8a50','#dcc18a','#c4a269'][i],strand(j/42,phase),strand((j+1)/42,phase),.044);
  }
  for(let i=0;i<9;i++) {
    const [x,y,z]=strand((i+1)/10,0);
    if(i%2) {
      const folds=[[0,0],[.064,-.07],[.028,-.09],[.106,-.17],[.067,-.19],[.14,-.27]];
      for(let j=1;j<folds.length;j++) {
        const [ax,ay]=folds[j-1],[bx,by]=folds[j];
        beam('#fff3de',[x+ax,y+ay,z],[x+bx,y+by,z+.008*j],.045);
      }
    } else stamp(roof,'#c3a36a',x,y-.11,z,.105,.22,.098);
  }
  // Each side has a shallow upward sweep at the eave and rises into the ridge.
  const edgeHeight=t=>base+2.23+1.18*(1-t)**1.35+.12*t**7;
  const end=t=>3.01+.37*t;
  const ridgeX=-31.4, ridgeZ=-54.05, reach=2.58;
  const roofPoint=(x,t,side)=>[ridgeX+x,edgeHeight(t),ridgeZ+side*t*reach];
  for(const side of [-1,1]) {
    for(let i=0;i<10;i++) {
      const t=i/10,u=(i+1)/10;
      const points=[roofPoint(-end(t),t,side),roofPoint(end(t),t,side),
        roofPoint(end(u),u,side),roofPoint(-end(u),u,side)];
      if(side===1) points.reverse();
      quad(...points,i%3===0?'#5f6e69':'#52645f');
      const underside=points.map(([x,y,z])=>[x,y-.085,z]).reverse();
      quad(...underside,i%3===0?'#776451':'#685b4b');
      for(let rib=-12;rib<=12;rib++) {
        const x=rib*.25;
        beam('#64766f',roofPoint(x,t,side),roofPoint(x,u,side),.026);
      }
      for(const sign of [-1,1]) {
        beam(dark,roofPoint(sign*end(t),t,side),roofPoint(sign*end(u),u,side),.10);
      }
    }
    const eave=edgeHeight(1)-base;
    box('#554438',ridgeX,eave-.09,ridgeZ+side*reach,6.76,.16,.14);
    box('#91816a',ridgeX,eave-.16,ridgeZ+side*(reach-.045),6.64,.045,.11);
  }
  box(dark,ridgeX,3.45,ridgeZ,6.20,.19,.30);
  for(const x of [-34.44,-28.36]) {
    for(const side of [-1,1]) beam(wood,[x,base+3.29,ridgeZ-side*.21],[x,base+3.69,ridgeZ+side*.28],.075);
    for(const side of [-1,1]) {
      for(let i=0;i<10;i++) {
        const u=i/10,t=(i+1)/10;
        const b=[x,edgeHeight(u)-.07,ridgeZ+side*u*reach];
        const c=[x,edgeHeight(t)-.07,ridgeZ+side*t*reach];
        // Timber infill closes the gable behind the curved fascia.
        const edge=[[x,base+2.21,b[2]],b,c,[x,base+2.21,c[2]]];
        quad(...((x<ridgeX)===(side===1)?edge.reverse():edge),'#826449');
      }
    }
  }
  for(const x of [-33.7,-31.4,-29.1]) {
    box(brass,x,2.03,-52.73,.25,.07,.23);
    for(const side of [-1,1]) beam(red,[x,base+1.83,-52.76],[x+side*.34,base+2.15,-52.76],.076);
  }
  for(const x of [-32.63,-30.17]) {
    box('#ebe0c6',x,1.30,-55.34,1.86,1.24,.038);
    for(let i=0;i<9;i++) box(wood,x-.89+i*.221,1.30,-55.307,.028,1.26,.037);
    for(const h of [.89,1.29,1.69]) box(wood,x,h,-55.305,1.88,.035,.035);
  }
  // Indigo split curtains hang behind the bell. Each panel carries a knotted-cord crest.
  const cloth=document.createElement('canvas');
  cloth.width=256; cloth.height=384;
  const ink=cloth.getContext('2d');
  ink.fillStyle='#514267'; ink.fillRect(0,0,256,384);
  for(let i=0;i<256;i+=4) {
    ink.fillStyle='rgba(242,225,198,'+(.035+.025*Math.cos(i*.09))+')';
    ink.fillRect(i,0,2,384);
  }
  ink.strokeStyle='#ede0bc'; ink.lineWidth=5;
  ink.beginPath(); ink.arc(128,155,67,0,2*Math.PI); ink.stroke();
  for(let i=0;i<3;i++) {
    ink.save(); ink.translate(128,155); ink.rotate(i*2*Math.PI/3);
    ink.beginPath(); ink.ellipse(0,-15,18,31,0,0,2*Math.PI); ink.stroke(); ink.restore();
  }
  ink.fillStyle='#ccaf82'; ink.fillRect(0,351,256,4); ink.fillRect(0,360,256,2);
  // One material serves all four pieces, with a narrow gap between the hems.
  const curtain=paintedPanel(THREE,root,owned,cloth,-31.94,base+1.22,-55.25,.35,.96);
  for(let i=1;i<4;i++) {
    const copy=curtain.clone(); copy.position.x+=i*.36; root.add(copy);
  }
  box(wood,-31.4,1.74,-55.26,1.62,.066,.08);
  for(let i=0;i<22;i++) box('#986f4e',-33.95+i*.24,.287,-54,.012,.009,3.17);
  for(const x of [-31.94,-30.86]) {
    box('#9d734c',x,.55,-54.22,.26,.16,.19);
    box('#daceac',x,.71,-54.22,.14,.16,.12);
  }
  solid(wood,-31.4,base+.48,-53.11,.77,.40,.37);
  for(let i=0;i<11;i++) box('#bf9967',-31.75+i*.07,.70,-53.11,.034,.037,.39);
  beam('#bd8455',[-31.4,base+1.22,-52.69],[-31.4,base+.64,-52.69],.029);
  box(brass,-31.4,1.26,-52.69,.10,.097,.10);
  // Temizuya purification pavilion on the west terrace.
  const cx=-35.62,cz=-53.36;
  for(const dx of [-.77,.77]) for(const dz of [-.58,.58])
    solid(wood,cx+dx,base+.65,cz+dz,.092,1.30,.092);
  stamp(roof,dark,cx,base+1.30,cz,2.10,.56,1.80);
  solid('#7a8580',cx,base+.22,cz,.99,.44,.55);
  box('#8fbab8',cx,.45,cz,.82,.018,.39);
  for(const side of [-1,1]) {
    box('#acb1a2',cx,.49,cz+side*.25,1,.095,.061);
    box('#acb1a2',cx+side*.46,.49,cz,.07,.095,.48);
  }
  for(const dx of [-.21,.04,.25]) {
    box('#c09f6e',cx+dx,.55,cz,.024,.022,.40);
    box('#d5b980',cx+dx,.57,cz-.19,.085,.047,.085);
  }
  // Ema prayer plaques and stone lanterns flank the approach.
  for(const dx of [-.67,.67]) solid(wood,-27.44+dx,base+.52,-53.25,.08,1.04,.09);
  stamp(roof,dark,-27.44,base+1.02,-53.25,1.62,.24,.55);
  for(let row=0;row<2;row++) {
    box(wood,-27.44,.78-row*.29,-53.25,1.35,.04,.05);
    for(let i=0;i<7;i++) {
      const x=-27.99+i*.18,y=.65-row*.29-(i%3)*.015;
      box(brass,x,y+.087,-53.20,.012,.11,.013);
      box(i%2?'#c08e59':'#d7ad78',x,y,-53.20,.135,.115,.029);
      box(red,x-.018,y,-53.179,.023,.052,.008);
    }
  }
  for(const x of [-33.5,-28.85]) {
    const z=-51.98;
    solid('#929587',x,base+.18,z,.38,.36,.38);
    box('#8f9081',x,.49,z,.18,.42,.18);
    box('#acaa95',x,.72,z,.36,.08,.36);
    box('#e3c078',x,.88,z,.25,.27,.25);
    for(const dx of [-.13,.13]) for(const dz of [-.13,.13]) box(dark,x+dx,.88,z+dz,.04,.30,.04);
    stamp(roof,dark,x,base+1.04,z,.50,.22,.51);
    lamps.push([x,base+.89,z+.14]);
  }
}
