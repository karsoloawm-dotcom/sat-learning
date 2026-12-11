// Root ivy in the cornices and let its runners branch down the arch reveals.
// All leaves, stems and patches of moss share a single static mesh.
function plantArcadeLedges(){
  const path=ringPath(),rand=gardenRandom(6031),positions=[],colors=[];
  const rootGreen=new T.Color(0x365b28),leafGreen=new T.Color(0x70b339);
  const newLeaf=new T.Color(0xc3dc54),stem=new T.Color(0x596d34);
  const color=new T.Color();
  function triangle(a,b,c,tint,shade){
    positions.push(...a,...b,...c);
    for(const k of shade)colors.push(tint.r*k,tint.g*k,tint.b*k);
  }
  for(let bay=0;bay<path.length-1;bay++){
    const a=path[bay],b=path[bay+1],dx=b.x-a.x,dz=b.z-a.z,width=Math.hypot(dx,dz);
    const tx=dx/width,tz=dz/width;
    function point(u,y,inset){return [a.x+tx*u-tz*inset,y,a.z+tz*u+tx*inset];}
    function leaf(u,y,inset,size,lean){
      const spread=(rand()-.5)*size*1.7;
      const root=point(u,y,inset),end=point(u+spread,y+lean*size,inset+size*.68);
      const mid=u+spread*.46,level=y+lean*size*.42;
      const w=size*(.25+.22*rand());
      const left=point(mid-w,level+.08*size,inset+size*.51);
      const right=point(mid+w,level-.08*size,inset+size*.46);
      color.copy(leafGreen).lerp(rand()>.40?newLeaf:rootGreen,rand()*.90);
      triangle(root,left,end,color,[.45,.90,1.12]);triangle(root,end,right,color,[.45,1.12,.78]);
    }
    const cover=.57+.26*Math.sin(bay*.44)+.15*Math.cos(bay*.91);
    const broken=bay%21===9||bay%21===10;
    for(const y of broken?[3.69]:[3.69,7.02]){
      const extent=width*cover*(y>6?1.35:.92);
      const start=(width-extent)*rand();
      // An undulating moss cushion holds the individual leaves together at a distance.
      const segments=Math.ceil(extent/.17);
      let previous;
      for(let i=0;i<=segments;i++){
        const u=start+extent*i/segments;
        const crown=Math.sin(Math.PI*i/segments)*(.34+.18*Math.sin(3*u+bay));
        const row=[point(u,y-.09,.43),point(u,y+.08+crown,.23),point(u,y+.04,-.24)];
        if(previous)for(let k=0;k<2;k++){
          triangle(previous[k],row[k],row[k+1],rootGreen,[.62,.81,1.08]);
          triangle(previous[k],row[k+1],previous[k+1],leafGreen,[.65,1.02,.83]);
        }
        previous=row;
        for(let j=0;j<8;j++)leaf(u+(rand()-.5)*.27,y+crown*rand(),rand()*.49-.09,
          .20+rand()*.42,.10+rand()*1.18);
      }
      const runners=Math.ceil(extent*(y>6?2.15:1.3));
      for(let r=0;r<runners;r++){
        const origin=start+rand()*extent;
        // Some stems follow the nearest arch jamb; shorter ones curl across the lintel.
        const jamb=origin<width*.5?width*.20:width*.80;
        const length=.40+rand()**1.25*(y>6?2.78:1.98),phase=rand()*6.28;
        const steps=Math.ceil(length/.15);
        let last;
        for(let i=0;i<=steps;i++){
          const t=i/steps,u=origin+(jamb-origin)*t*.78+.10*Math.sin(t*7.+phase);
          const h=y-length*t,face=.44+.09*Math.sin(t*4.+phase);
          const left=point(u-.021,h,face),right=point(u+.021,h,face);
          if(last){triangle(last[0],left,right,stem,[.8,.9,1]);triangle(last[0],right,last[1],stem,[.8,1,.8]);}
          last=[left,right];
          for(const side of [-1,1])leaf(u+side*rand()*.12,h,face,.21+rand()*.29,-.38-rand()*.56);
        }
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const foliage=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  foliage.receiveShadow=true;foliage.name='Sunlit ivy, moss and trailing arch vines';scene.add(foliage);
}
