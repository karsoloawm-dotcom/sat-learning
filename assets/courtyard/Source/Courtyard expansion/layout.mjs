const COURT={xScale:1.42,zScale:1.37,cx:0,cz:-9,waterX:54.6,waterZ:40.5,ringScale:1.44};
const expandX=x=>COURT.cx+(x-COURT.cx)*COURT.xScale;
const expandZ=z=>COURT.cz+(z-COURT.cz)*COURT.zScale;
const extraWalls=[];
const entryPassages=[];
const stoneColor=0xb7bb9e;
const dryTint=0x847c57;
const northWing=new T.Group();
northWing.name='Original north wing and canopy ruins';
const oldJoints=[[-21.22,-8.27],[14.91,-18.04]];
const oldChord=v(oldJoints[1][0]-oldJoints[0][0],0,oldJoints[1][1]-oldJoints[0][1]);
const northOpening=Math.asin(oldChord.length()/(2*COURT.waterX*COURT.ringScale));
northWing.rotation.y=Math.atan2(oldChord.z,oldChord.x);
const northAnchor=v(0,0,COURT.cz-COURT.waterZ*COURT.ringScale*Math.cos(northOpening));
const oldMidpoint=v((oldJoints[0][0]+oldJoints[1][0])/2,0,(oldJoints[0][1]+oldJoints[1][1])/2);
northWing.position.copy(northAnchor).sub(oldMidpoint.applyAxisAngle(v(0,1,0),northWing.rotation.y));
scene.add(northWing);
northWing.updateMatrix();
function onNorthWing(x,z){
  const point=v(x,0,z).applyMatrix4(northWing.matrix);
  return [point.x,point.z];
}
function ringPoint(angle){
  return v(Math.sin(angle)*COURT.waterX*COURT.ringScale,0,
    COURT.cz-Math.cos(angle)*COURT.waterZ*COURT.ringScale);
}
const rimAngles=[97,175,260].map(angle=>T.MathUtils.degToRad(angle));
const breachAngle=T.MathUtils.degToRad(62);
// Resample the perimeter by arc length. The rise, window spacing and depth of a bay use their original dimensions.
function ringPath(){
  const dense=[{distance:0,angle:northOpening}];
  let previous=ringPoint(northOpening),distance=0;
  for(let i=1;i<=1500;i++){
    const angle=T.MathUtils.lerp(northOpening,Math.PI*2-northOpening,i/1500);
    const p=ringPoint(angle);distance+=p.distanceTo(previous);previous=p;
    dense.push({distance,angle});
  }
  const count=Math.round(distance/3.73),points=[];
  let j=1;
  for(let i=0;i<=count;i++){
    const target=distance*i/count;
    while(dense[j].distance<target)j++;
    const a=dense[j-1],b=dense[j];
    points.push(ringPoint(T.MathUtils.lerp(a.angle,b.angle,(target-a.distance)/(b.distance-a.distance))));
  }
  return points;
}
function nearestBay(path,angle){
  const target=ringPoint(angle);
  let nearest=0,best=Infinity;
  for(let i=0;i+1<path.length;i++){
    const d=path[i].clone().lerp(path[i+1],.5).distanceToSquared(target);
    if(d<best){nearest=i;best=d;}
  }
  return nearest;
}
let collapseView;

