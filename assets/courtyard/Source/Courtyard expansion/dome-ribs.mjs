// Original rolled-steel members. Axes and roof bearings are in courtyard world space.
function buildDomeRibs(){
  const positions=[],colors=[],uvs=[];
  const palette=[0x79503a,0x694538,0x815742,0x644139].map(rgb=>new T.Color(rgb));
  const cutColor=new T.Color(0x995f40);
  const upAxis=v(0,1,0);
  function vertex(point,color,u,w){
    positions.push(point.x,point.y,point.z);
    colors.push(color.r,color.g,color.b);
    uvs.push(u,w);
  }
  function rectangle(width,depth){
    return [[-width/2,-depth/2],[width/2,-depth/2],[width/2,depth/2],[-width/2,depth/2]];
  }
  function iSection(width,depth,thickness){
    const w=width/2,h=depth/2,t=thickness;
    return [[-w,-h],[w,-h],[w,-h+t],[t/2,-h+t],[t/2,h-t],[w,h-t],
      [w,h],[-w,h],[-w,h-t],[-t/2,h-t],[-t/2,-h+t],[-w,-h+t]];
  }

  // Sweep a closed steel section along the member. The last flange can extend
  // past the snapped web. Flat normals retain the narrow sunlit arrises.
  function member(path,widthAxis,section,tint,tear=0){
    const n=section.length;
    const width=Math.max(...section.map(([x])=>Math.abs(x)));
    const depth=Math.max(...section.map(([,y])=>Math.abs(y)));
    const perimeter=[0], lengths=[0];
    for(let j=0;j<n;j++){
      const [x,y]=section[j], [nx,ny]=section[(j+1)%n];
      perimeter.push(perimeter[j]+Math.hypot(nx-x,ny-y));
    }
    const rows=path.map((p,i)=>{
      if(i) lengths.push(lengths[i-1]+p.distanceTo(path[i-1]));
      const axis=path[Math.min(path.length-1,i+1)].clone().sub(path[Math.max(0,i-1)]).normalize();
      const across=widthAxis.clone().addScaledVector(axis,-widthAxis.dot(axis)).normalize();
      const deep=axis.clone().cross(across);
      return section.map(([x,y])=>{
        const off=i===path.length-1?tear*(.31*x/width+.48*y/depth+.18*(x*y>0?1:-1)):0;
        return p.clone().addScaledVector(across,x).addScaledVector(deep,y).addScaledVector(axis,off);
      });
    });
    for(let i=1;i<rows.length;i++)for(let j=0;j<n;j++){
      const k=(j+1)%n, a=rows[i-1], b=rows[i];
      const u=lengths[i-1],end=lengths[i],w=perimeter[j],edge=perimeter[j+1];
      vertex(a[j],tint,u,w);vertex(a[k],tint,u,edge);vertex(b[k],tint,end,edge);
      vertex(a[j],tint,u,w);vertex(b[k],tint,end,edge);vertex(b[j],tint,end,w);
    }
    const caps=T.ShapeUtils.triangulateShape(section.map(([x,y])=>new T.Vector2(x,y)),[]);
    for(const [a,b,c] of caps){
      for(const j of [c,b,a])vertex(rows[0][j],tint,...section[j]);
      for(const j of [a,b,c])vertex(rows[rows.length-1][j],tear?cutColor:tint,...section[j]);
    }
  }

  // The dome has lost its crown. The long springers survive in clusters,
  // separated by short broken ones with a small lean at the free end.
  const bearings=[
    [-169,.46],[-148,.72],[-128,.64],[-109,.30],[-89,.14],[-70,.52],
    [-50,.85],[-30,.69],[-11,.25],[10,.36],[30,.74],[50,.89],[70,.62],
    [91,.22],[112,.44],[132,.68],[151,.35],[171,.78]
  ];
  const seatHeight=6.9;
  const center=v(COURT.cx,0,COURT.cz);
  const rise=Math.min(COURT.waterX,COURT.waterZ)*COURT.ringScale*.57;
  const ribs=bearings.map(([degrees,end],index)=>{
    const angle=T.MathUtils.degToRad(degrees);
    const foot=ringPoint(angle);
    const outward=foot.clone().sub(center).setY(0).normalize();
    const across=v(-outward.z,0,outward.x);
    function at(t){
      const phi=t*Math.PI*.5;
      const radial=1-t*(.34+.66*t);
      const curl=Math.pow(T.MathUtils.clamp((t/end-.76)/.24,0,1),2);
      return center.clone().lerp(foot,radial).setY(seatHeight+rise*Math.sin(phi))
        .addScaledVector(across,curl*(index%3-1)*.72);
    }
    const segments=Math.max(3,Math.ceil(end*24));
    const path=Array.from({length:segments+1},(_,i)=>at(end*i/segments));
    const tint=palette[index%palette.length];
    const primary=[6,7,10,11,14,17].includes(index);
    member(path,across,primary?iSection(.43,.69,.053):iSection(.30,.50,.040),
      tint,.35+(index%3)*.13);
    // Short bolted shoes and triangular knee braces seat each springer.
    const root=at(0);
    member([root.clone().addScaledVector(upAxis,-.55),root.clone().addScaledVector(upAxis,.10)],
      across,rectangle(.68,.80),tint);
    const braceRoot=root.clone().addScaledVector(outward,-1.02);
    member([braceRoot,at(.048)],across,iSection(.16,.24,.03),tint);
    return {at,end};
  });

  // Surviving purlins sit at roughly level courses. As the ribs shorten,
  // leave open bays and short torn rails without rebuilding a continuous ring.
  const levels=[.08,.175,.275,.38,.49,.605,.72];
  const purlinSection=iSection(.14,.20,.024);
  const purlinColors=[0x765139,0x855e46,0x634636].map(rgb=>new T.Color(rgb));
  for(let i=0;i<ribs.length;i++){
    const first=ribs[i], next=ribs[(i+1)%ribs.length];
    levels.forEach((level,row)=>{
      const firstAttached=level+.034<first.end;
      const nextAttached=level+.034<next.end;
      if(!firstAttached&&!nextAttached)return;
      const a=first.at(level), b=next.at(level);
      const tint=purlinColors[(i+row*2)%purlinColors.length];
      const missingSpan=i===8||(i+row*3)%8===3;
      const fullSpan=firstAttached&&nextAttached&&!missingSpan;
      if(fullSpan){
        const middle=a.clone().lerp(b,.5);
        middle.y-=.043+(i+row)%3*.026;
        member([a,middle,b],upAxis,purlinSection,tint);
        return;
      }
      if((i*3+row)%4===1)return;
      const fromFirst=firstAttached&&(!nextAttached||(i+row)%2===0);
      const root=fromFirst?a:b;
      const reach=.15+((i+row*2)%5)*.043;
      const tip=root.clone().lerp(fromFirst?b:a,reach);
      tip.y+=(i%3-1)*.16;
      member([root,tip],upAxis,purlinSection,tint,.13+(row%3)*.035);
    });
  }

  // The inner springers stand in the plaza. Their lower sweeps frame the
  // approach, while the perimeter ribs carry the surviving outer roof grid.
  const xRadius=ringPoint(Math.PI/2).x-center.x;
  const zRadius=center.z-ringPoint(0).z;
  const innerProfiles=[
    {side:-1,x:.402,z:.154,height:16.6,reach:.79},
    {side:-1,x:.362,z:.421,height:14.4,reach:.87},
    {side:1,x:.338,z:.196,height:17.7,reach:.86},
    {side:1,x:.395,z:.480,height:14.8,reach:.78}
  ];
  const vines=[];
  const innerRibs=innerProfiles.map(({side,x,z,height,reach},i)=>{
    const foot=center.clone().add(v(side*x*xRadius,-.23,-z*zRadius));
    const tint=palette[(i+1)%palette.length];
    const end=.86+(i%2)*.10;
    function at(t){
      const bend=t*t;
      const twist=Math.pow(T.MathUtils.clamp((t/end-.75)/.25,0,1),2);
      return foot.clone().add(v(-side*(reach*x*xRadius*bend+twist*.32),
        height*t,-(1.6*t+5.4*bend)));
    }
    const path=Array.from({length:25},(_,segment)=>at(end*segment/24));
    member(path,v(0,0,1),iSection(.46,.78,.064),tint,.40+i*.045);
    member([foot,foot.clone().add(v(0,.76,0))],v(0,0,1),rectangle(.72,1.02),tint);
    extraWalls.push([[foot.x,foot.z-.35],[foot.x,foot.z+.35],.38]);
    return {at,height,end,foot};
  });

  function crossbar(a,b,tint,broken=false){
    const knee=a.clone().lerp(b,broken?.56:.50);
    knee.y-=broken?.17:.072;
    if(broken)b.y-=.29;
    member([a,knee,b],upAxis,purlinSection,tint,broken?.22:0);
    return knee;
  }
  for(const side of [0,1]){
    const near=innerRibs[side*2],far=innerRibs[side*2+1];
    const sideRib=ribs[side===0?7:10];
    const highSide=ribs[side===0?6:11];
    for(const [row,y] of [3.4,5.6,7.45,9.34,11.22,13.08].entries()){
      const tint=purlinColors[(row+side)%3];
      const a=near.at((y-near.foot.y)/near.height);
      const b=far.at((y-far.foot.y)/far.height);
      const torn=row===4-side || (y-far.foot.y)/far.height>far.end-.02;
      const tip=torn?a.clone().lerp(b,.47+side*.10):b;
      const middle=crossbar(a,tip,tint,torn);
      if(row===1||row===3||row===5)vines.push({anchor:middle,length:.82+row*.15});
      if(row<2||(y-far.foot.y)/far.height>far.end-.02)continue;
      const roofT=2/Math.PI*Math.asin((y-seatHeight)/rise);
      const support=row%3===0?highSide:sideRib;
      if(roofT>support.end-.03)continue;
      const target=support.at(roofT);
      const endsShort=row===4+side;
      crossbar(b,endsShort?b.clone().lerp(target,.34):target,tint,endsShort);
      if(row===2||row===4)vines.push({anchor:b,length:1.48-side*.22});
    }
  }

  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  geometry.computeVertexNormals();
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.76,metalness:.27});
  material.onBeforeCompile=shader=>{
    shader.uniforms.oxideMap={value:wearMap};
    shader.uniforms.steelSun={value:sunDirection};
    shader.uniforms.steelNight=midnight;
    shader.vertexShader='varying vec2 steelUV;\n'+shader.vertexShader.replace(
      '#include <uv_vertex>','#include <uv_vertex>\nsteelUV=uv;');
    shader.fragmentShader='uniform sampler2D oxideMap;varying vec2 steelUV;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      vec3 oxidation=texture2D(oxideMap,steelUV*vec2(.29,.73)).rgb;
      diffuseColor.rgb*=.72+.43*oxidation.g;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.29,.111,.051),
        .42*smoothstep(.48,.76,oxidation.r*.73+oxidation.b*.27));`);
    shader.fragmentShader='uniform vec3 steelSun;uniform float steelNight;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
      vec3 steelNormal=inverseTransformDirection(normal,viewMatrix);
      float grazing=pow(1.-abs(dot(normal,normalize(vViewPosition))),1.6);
      float sunFace=smoothstep(-.15,.8,dot(steelNormal,steelSun));
      outgoingLight+=vec3(1.,.79,.49)*(.12+.91*grazing)*sunFace*(1.-steelNight);
      #include <opaque_fragment>`);
  };
  const frame=new T.Mesh(geometry,material);
  frame.name='Broken steel dome ribs and purlins';
  frame.castShadow=true;frame.receiveShadow=true;
  scene.add(frame);

  const vinePoints=[],vineColors=[];
  const growth=[0x4c6338,0x626e39,0x3d512b,0x77804a].map(rgb=>new T.Color(rgb));
  const stalk=new T.Color(0x4f4b2c);
  function leafTriangle(a,b,c,color){
    for(const point of [a,b,c]){
      vinePoints.push(point.x,point.y,point.z);
      vineColors.push(color.r,color.g,color.b);
    }
  }
  vines.forEach(({anchor,length},i)=>{
    for(let strand=0;strand<2;strand++){
      const sign=(i+strand)%2===0?1:-1;
      const drop=length*(1-strand*.29);
      function hanging(t){
        return anchor.clone().add(v(.13*strand+.13*Math.sin(t*6+i)+t*.16*sign,
          -drop*t,.12*t*Math.cos(t*5+strand)));
      }
      for(let j=0;j<9;j++){
        const t=j/9,a=hanging(t),b=hanging(t+1/9);
        const trim=v(.017*(1-t),0,.006);
        leafTriangle(a,b,b.clone().add(trim),stalk);
        leafTriangle(a,b.clone().add(trim),a.clone().add(trim),stalk);
        const side=(j%2===0?sign:-sign);
        const stem=a.clone().add(v(side*.075,-.041,.029));
        const tip=stem.clone().add(v(side*(.14-.047*t),-.15,.07*Math.sin(i+j)));
        const cross=v(.034,-.036,.037*side);
        const color=growth[(i+j+strand)%growth.length];
        leafTriangle(a,stem.clone().add(cross),tip,color);
        leafTriangle(a,tip,stem.clone().sub(cross),color);
      }
    }
  });
  const foliage=new T.BufferGeometry();
  foliage.setAttribute('position',new T.Float32BufferAttribute(vinePoints,3));
  foliage.setAttribute('color',new T.Float32BufferAttribute(vineColors,3));
  foliage.computeVertexNormals();
  const hanging=new T.Mesh(foliage,new T.MeshStandardMaterial({
    vertexColors:true,side:T.DoubleSide,roughness:.94
  }));
  hanging.name='Hanging vines on the steel dome';
  hanging.castShadow=true;hanging.receiveShadow=true;
  scene.add(hanging);
}
