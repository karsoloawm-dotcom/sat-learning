// One batch of leaf fans rooting in mortar and spilling over the surviving cornices.
function plantArcadeLedges(){
  const path=ringPath(),rand=gardenRandom(6031),positions=[],colors=[];
  const shade=new T.Color(),base=new T.Color(0x437b37),tip=new T.Color(0xb1c855);
  for(let i=0;i<path.length-1;i++){
    const a=path[i],b=path[i+1],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
    const population=.5+.31*Math.sin(i*.53)+.19*Math.cos(i*1.7);
    const broken=i%21===9||i%21===10;
    for(let patch=0;patch<Math.floor(population*8);patch++){
      const t=rand(),upper=!broken && rand()>.26,y=upper?7.02:3.69;
      const drop=rand()>.5?rand()*.9:0,length=.47+rand()*.99;
      for(let leaf=0;leaf<85;leaf++){
        const u=t+(rand()-.5)*length/len, hang=rand()**1.7*drop;
        const edge=.29+hang*.25+(rand()-.5)*.21;
        const x=a.x+dx*u-dz/len*edge,z=a.z+dz*u+dx/len*edge;
        const h=y-hang+rand()*.34,az=rand()*Math.PI*2;
        const w=.04+rand()*.09,r=.12+rand()*.24;
        const ex=x+Math.cos(az)*r,ez=z+Math.sin(az)*r,ey=h+.07+rand()*.20-hang*.23;
        const mx=(x+ex)*.5,mz=(z+ez)*.5,my=(h+ey)*.5+.045;
        const wx=Math.sin(az)*w,wz=-Math.cos(az)*w;
        positions.push(x,h,z,mx+wx,my,mz+wz,ex,ey,ez, x,h,z,ex,ey,ez,mx-wx,my,mz-wz);
        shade.copy(base).lerp(tip,rand()*.78);
        for(const k of [.55,.85,1,.55,1,.82])colors.push(shade.r*k,shade.g*k,shade.b*k);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
  const foliage=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  foliage.receiveShadow=true;foliage.name='Sunlit roof and balcony growth';scene.add(foliage);
}
