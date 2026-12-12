import {colors,clamp,smooth,mix} from './sky.mjs';

// Measured against the 283 s cut. Anchor the grid on the guitar pickup,
// so a slow frame, seek or restart never accumulates an extra beat.
export const beat=60/190;
const bar=n=>1.758+4*n*beat;
const cues=[
  [0,'wish','night'],[bar(0),'dive','night'],[bar(4),'water','blue'],
  [bar(8),'rails','gold'],[bar(10),'passing','noon'],[bar(12),'tower','noon'],
  [bar(14),'gate','noon'],[23.9,'pair','noon'],[bar(22),'window','noon'],
  [bar(26),'walk','noon'],[bar(30),'pair','gold'],[bar(34),'rails','gold'],
  [bar(36),'window','gold'],[bar(38),'passing','gold'],[bar(40),'braid','blue'],
  // Open out from the close-up to the whole crater at the first refrain.
  [bar(44),'orbit','noon'],[bar(48),'path','noon'],[bar(50),'gate','noon'],
  [bar(52),'race','noon'],[bar(54),'tower','noon'],[bar(56),'chase','noon'],
  [bar(58),'run','noon'],[bar(60),'dive','gold'],[bar(62),'race','gold'],
  [bar(64),'orbit','gold'],[bar(68),'rails','gold'],[bar(70),'passing','blue'],
  [bar(72),'tower','blue'],[98.75,'walk','gold'],[bar(82),'window','blue'],
  [bar(85),'braid','night'],[bar(88),'pair','blue'],[bar(92),'gate','blue'],
  [bar(94),'lanterns','blue'],[bar(98),'tower','night'],[bar(102),'window','night'],
  [bar(106),'chase','night'],[bar(108),'race','night'],[bar(110),'passing','night'],
  [bar(112),'orbit','night'],[bar(116),'skyline','night'],[bar(118),'lanterns','night'],
  [bar(122),'rails','night'],[bar(124),'run','blue'],[bar(126),'path','blue'],
  [bar(128),'dive','night'],[bar(132),'race','night'],[bar(134),'skyline','night'],
  [bar(136),'wish','night'],
  // Half-time break. Let the two strands resolve before the search starts.
  [178.7,'braid','night'],[188.39,'twilight','blue'],[198.5,'walk','blue'],
  [bar(160),'tower','gold'],[bar(164),'twilight','gold'],[bar(168),'lanterns','gold'],
  [bar(172),'twilight','blue'],[bar(176),'braid','blue'],
  [229.1,'race','blue'],[231.65,'passing','night'],[234.2,'wish','night'],
  [235.52,'chase','night'],[237.5,'run','night'],[bar(189),'skyline','night'],
  [bar(191),'rails','blue'],[bar(193),'dive','night'],[bar(195),'race','night'],
  [249.34,'split','night'],[254.39,'water','blue'],[256.92,'run','gold'],
  [259.85,'black','night'],[260.08,'stairs','noon'],[269.54,'promise','gold'],
  [274.6,'after','blue'],[283,'end','night']
];

export function score(time){
  const i=Math.max(0,cues.findLastIndex(c=>time>=c[0]));
  const [start,shot,key]=cues[i],end=cues[i+1]?.[0]??284;
  const local=time-start,u=clamp(local/(end-start));
  const count=(time-1.758)/beat,hit=Math.exp(-5*(count-Math.floor(count)));
  const intensity=time<1.758?.18:time<23.9?.81:time<47?.42:time<94?1:
    time<124?.42:time<178.7?.88:time<198.5?.14:time<229.1?.52:time<260?1:.28;
  return {time,i,local,u,shot,light:colors[key],hit,count,intensity,
    paired:['pair','window','walk','race','run'].includes(shot)};
}

// Shots use the shared lake model's map coordinates. The renderer converts
// them to the same metres used by the town walk.
function countryside(cue, mouse) {
  const {shot,u,time,light,hit,intensity}=cue;
  const travel=smooth(u);
  let eye=[-37+17*travel,25-6*u,55-7*u], target=[-4,8,-19], fov=52;
  let aerial=false,followGround=false;
  switch(shot){
    case 'dive':case 'orbit': {
      const angle=mix(.45,-.32,u);
      const radius=shot==='orbit'?mix(81,54,u):mix(101,59,travel);
      eye=[Math.sin(angle)*radius,mix(189,129,travel),Math.cos(angle)*radius];
      target=[-3,1,3];fov=43;aerial=true;
      break;
    }
    case 'gate':
      eye=[-23.8-1.85*travel,13.1+2.1*travel,-36.9-3.4*travel];
      target=[-28.9,21.3,-48.4];fov=54;
      break;
    case 'lanterns':
      eye=[-24.45-travel*.45,23.25-travel*.35,-45.80-travel*.64];
      target=[-29.77,19.70,-50.21];fov=48;
      break;
    case 'path':
      eye=[-41.6+3.6*travel,2.15,41.9-2.6*travel];followGround=true;
      target=[-11,.6,11];fov=52;
      break;
    case 'window':case 'race':case 'rails':case 'chase':case 'passing':
      eye=[-30+14*travel,11+u*2,38-12*u];
      target=[15,10,-19];fov=55;
      break;
    case 'water':
      eye=[-7+6*travel,4.5-u*2,31-10*u];target=[-24,9,-26];fov=51;
      break;
    case 'wish':case 'split':case 'after':case 'twilight':
      eye=[-32+8*u,33-2*u,57-4*u];
      target=[-3,shot==='split'?53:40,-21];fov=56;
      break;
    case 'walk':case 'run':
      eye=[-36+21*u,18-u*3,49-u*9];
      target=[-3,9,-26];fov=56;
      break;
  }
  const span=Math.hypot(eye[0]-target[0],eye[2]-target[2]);
  target[0]+=(mouse.x-.5)*span*.083;
  target[1]-=(mouse.y-.5)*span*.13;
  fov+=.85*Math.sin(time*1.5)-hit*intensity*1.5;
  const sun=mix(.71,.53,travel)+(mouse.x-.5)*.065;
  const reflect=light!==colors.night&&['water','path','window'].includes(shot);
  return {name:'town',aerial,followGround,reflect,eye,target,fov,sun,light,time,beat:hit};
}

// Set and camera are independent. A user can pull the opposite set into
// the shot, even between the choreographed split-screen passages.
export function camera(cue,town,mouse){
  const {time:t,u,intensity,light,local}=cue;
  let shot=cue.shot;
  if(town&&shot!=='stairs'&&shot!=='promise')return countryside(cue,mouse);
  if(rural(shot)&&!cue.paired&&shot!=='stairs'&&shot!=='promise')shot='pair';
  const v=smooth(u);
  let name='metro';
  let eye,target,fov=54;
  let trainZ=74-local*23,otherZ=-112+local*26;
  switch(shot){
    case 'tower':
      eye=[18-30*v,54+u*20,54-90*u];target=[42,50,-84];fov=51;break;
    case 'rails':
      eye=[0,7.5,-102*u+69];target=[-.1,8.3,-102*u+32];
      trainZ=-129-8*u;otherZ=-80+86*u;fov=73;break;
    case 'chase':
      trainZ=-20-95*u;otherZ=-128+130*u;
      eye=[-3+4*u,16-6*u,trainZ+111];target=[-1.95,7,trainZ+67];fov=65;break;
    case 'passing':case 'race':
      eye=[10,8.7+u*3,9-u*23];target=[0,7,1-u*23];
      trainZ=34-u*147;otherZ=-44+u*143;fov=64;break;
    case 'window':
      eye=[1,8,90-u*154];target=[-34,19,32-u*154];
      trainZ=-135;otherZ=166;fov=61;break;
    case 'stairs':case 'promise':
      name='steps';
      eye=[.25-v*.5,2+v*3.25,2-v*8];target=[0,7.7,-17];fov=51-6*v;
      if(shot==='promise'){eye=[.6-u,5.5+.6*u,-7.8-u*2];target=[0,7.88,-17];fov=44}
      break;
    default:
      eye=[-22+u*23,64+u*5,98-u*59];target=[cue.paired?2:35,57,-84];
      if(shot==='skyline')target[1]=92;
  }
  const d=Math.hypot(eye[0]-target[0],eye[2]-target[2]);
  target[0]+=(mouse.x-.5)*d*.095;
  target[1]-=(mouse.y-.5)*d*.081;
  fov+=.9*Math.sin(t*1.5)-cue.hit*intensity*1.65;
  const sun=mix(.71,.53,v)+(mouse.x-.5)*.065;
  return {name,eye,target,fov,trainZ,otherZ,sun,light,time:t,beat:cue.hit};
}

export const rural=shot=>!['tower','chase','rails','skyline','passing'].includes(shot);
