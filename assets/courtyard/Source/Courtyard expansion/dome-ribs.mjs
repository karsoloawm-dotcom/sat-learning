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
      const radial=.90*Math.cos(phi)+.10*(1-t);
      const curl=Math.pow(T.MathUtils.clamp((t/end-.76)/.24,0,1),2);
      return center.clone().lerp(foot,radial).setY(seatHeight+rise*Math.sin(phi))
        .addScaledVector(across,curl*(index%3-1)*.72);
    }
    const segments=Math.max(3,Math.ceil(end*24));
    const path=Array.from({length:segments+1},(_,i)=>at(end*i/segments));
    const tint=palette[index%palette.length];
    member(path,across,iSection(.32,.56,.045),tint,.35+(index%3)*.13);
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
}
