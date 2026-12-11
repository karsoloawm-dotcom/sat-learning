// Aerial lighting drops out in districts, leaving the moonlit basin visible.
export function districtPower(progress) {
  return [.12,.24,.40,.58].map(start=>{
    const t=Math.max(0,Math.min(1,(progress-start)/.24));
    return 1-t*t*(3-2*t);
  });
}

export function addPowerZones(THREE,geometry,points) {
  const zones=new Float32Array(points.length*4);
  for(let i=0;i<points.length;i++) {
    const [x,,z]=points[i];
    const district=x>9?0:z>21?1:z<-19?2:3;
    zones[i*4+district]=1;
  }
  geometry.setAttribute('aPowerZone',new THREE.BufferAttribute(zones,4));
}
