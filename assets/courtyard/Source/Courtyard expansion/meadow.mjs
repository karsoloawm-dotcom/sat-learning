function buildMeadow() {
  const random = gardenRandom(27431);
  const gateAngles = [-100, 97, 175].map(degrees => degrees*Math.PI/180);
  const shore = 1.017, turfOuter = 1.60;
  const tau = Math.PI * 2;
  const saturate = value => Math.max(0, Math.min(1, value));
  const grassAt = (x,z) => Math.atan2(x/COURT.waterX, -(z-COURT.cz)/COURT.waterZ);
  const turfAt = (x,z) => Math.sin(.43*x+.67*z) + .61*Math.sin(1.3*x-.83*z) + .26*Math.cos(3.1*x+1.8*z);
  function pathWidth(x,z,angle) {
    const offset = .36*Math.sin(z*.23+x*.18) + .20*Math.sin(z*.89-x*.63);
    return Math.min(...gateAngles.map(gate => Math.abs(Math.atan2(Math.sin(angle-gate), Math.cos(angle-gate)))*46+offset));
  }
  const turfPositions = [], turfUV = [], turfIndex = [];
  const edges = [shore,1.055,1.105,1.18,1.27,1.35,1.42,1.50,turfOuter], sectors = 224;
  for (let j=0; j<edges.length; j++) {
    for (let i=0;i<=sectors;i++) {
      const a=i*tau/sectors, scale=edges[j];
      const x=COURT.waterX*scale*Math.sin(a), z=COURT.cz-COURT.waterZ*scale*Math.cos(a);
      turfPositions.push(x,.176,z);turfUV.push(x*.29,z*.29);
      const k=j*(sectors+1)+i;
      if(j<edges.length-1 && i<sectors) turfIndex.push(k,k+1,k+sectors+1,k+1,k+sectors+2,k+sectors+1);
    }
  }
  const substrate = new T.BufferGeometry();
  substrate.setAttribute('position',new T.Float32BufferAttribute(turfPositions,3));
  substrate.setAttribute('uv',new T.Float32BufferAttribute(turfUV,2));
  substrate.setIndex(turfIndex);
  substrate.computeVertexNormals();
  const earth = new T.MeshLambertMaterial();
  earth.onBeforeCompile = shader => {
    shader.uniforms.grainMap = {value:wearMap};
    shader.uniforms.turfBasin = {value:new T.Vector3(COURT.waterX,COURT.cz,COURT.waterZ)};
    shader.vertexShader = 'varying vec2 turfXZ;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nturfXZ=position.xz;');
    shader.fragmentShader = `varying vec2 turfXZ;uniform vec3 turfBasin; uniform sampler2D grainMap;
      float terrainHash(vec2 a){return fract(sin(dot(a,vec2(114.7,217.9)))*46218.33);}
      float terrainNoise(vec2 a){
        vec2 i=floor(a),f=fract(a);f=f*f*(3.-2.*f);
        return mix(mix(terrainHash(i),terrainHash(i+vec2(1.,0.)),f.x),
           mix(terrainHash(i+vec2(0.,1.)),terrainHash(i+1.),f.x),f.y);
      }
`+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      vec2 q = turfXZ-vec2(0.,turfBasin.y);
      vec2 u = q/turfBasin.xz;
      float angle = atan(u.x,-u.y);
      float path = abs(atan(sin(angle+1.74533),cos(angle+1.74533)));
      path = min(path,abs(atan(sin(angle-1.69297),cos(angle-1.69297))));
      path = min(path,abs(atan(sin(angle-3.05433),cos(angle-3.05433))));
      path = path*46.+.36*sin(turfXZ.y*.23+turfXZ.x*.18)+.20*sin(turfXZ.y*.89-turfXZ.x*.63);
      float fleck = sin(.43*q.x+.67*turfXZ.y)+.61*sin(1.3*q.x-.83*turfXZ.y)+.26*cos(3.1*q.x+1.8*turfXZ.y);
      float fieldTone=terrainNoise(q*.105+terrainNoise(q*.21)*1.4);
      float small=terrainNoise(q*.81);
      vec2 warped=q+vec2(fieldTone,small)*.43;
      float grain=texture2D(grainMap,warped*.67).g;
      float speck=texture2D(grainMap,mat2(.79,.61,-.61,.79)*warped*2.41).b;
      vec3 grass=mix(vec3(.065,.115,.034),vec3(.22,.26,.071),fieldTone);
      vec3 moss=mix(vec3(.069,.111,.046),vec3(.161,.205,.079),small);
      vec3 soil=mix(vec3(.103,.077,.049),vec3(.23,.183,.105),grain);
      float track=1.-smoothstep(.47,1.36,path+.48*(small-.5));
      float breach=(1.-smoothstep(.03,.12,abs(angle-1.0821)))*smoothstep(1.33,1.41,length(u));
      vec3 turf=mix(grass,moss,smoothstep(.23,.69,fieldTone+.22*fleck));
      diffuseColor.rgb=mix(turf,soil,max(track*.94,breach*.69))*(.76+.24*grain+.28*speck);
      `);
  };
  const ground = new T.Mesh(substrate,earth);
  ground.name = 'Meadow turf and worn paths';
  ground.receiveShadow = true;
  scene.add(ground);

  function clumpGeometry(stems) {
    const points=[], colors=[], faces=[];
    const root = new T.Color(0x536a31), middle = new T.Color(0x90a64b);
    const tips = [0xc4cd62,0x9eb159,0xbeb66e,0xadbc56,0xc0c975].map(color => new T.Color(color));
    for (let j=0;j<stems;j++) {
      const a = (j+random()*.86)*tau/stems, dx=Math.cos(a), dz=Math.sin(a);
      const reach = Math.sqrt(random())*.25;
      const x=reach*dx, z=reach*dz;
      const h=.12+random()*.21, bend=.04+random()*.18, w=.009+random()*.013;
      const k=points.length/3;
      points.push(x-dz*w,0,z+dx*w, x+dz*w,0,z-dx*w,
        x+dx*bend*.36-dz*w*.7,h*.61,z+dz*bend*.36+dx*w*.7,
        x+dx*bend*.48,h*.66,z+dz*bend*.48,
        x+dx*bend*.36+dz*w*.7,h*.61,z+dz*bend*.36-dx*w*.7,
        x+dx*bend,h,z+dz*bend);
      for (const c of [root,root,middle,middle,middle,tips[j%tips.length]]) colors.push(c.r,c.g,c.b);
      faces.push(k,k+1,k+3, k,k+3,k+2, k+1,k+4,k+3, k+2,k+3,k+5, k+3,k+4,k+5);
    }
    // Short leaf tips emerge between the larger blades, covering the close foreground evenly.
    for(let j=0;j<(stems===9?9:3);j++) {
      const a=random()*tau, r=.07+random()*.21, dx=Math.cos(a),dz=Math.sin(a);
      const x=dx*r,z=dz*r,w=.007+random()*.013,h=.034+random()*.082;
      const k=points.length/3;
      points.push(x-dz*w,0,z+dx*w, x+dz*w,0,z-dx*w, x+.042*dx,h,z+.042*dz);
      colors.push(middle.r,middle.g,middle.b, middle.r,middle.g,middle.b, tips[1].r,tips[1].g,tips[1].b);
      faces.push(k,k+1,k+2);
    }
    const geom = new T.BufferGeometry();
    geom.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geom.setIndex(faces);
    geom.computeVertexNormals();
    return geom;
  }
  const lush = clumpGeometry(9), sparse = clumpGeometry(4);
  const straw = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  straw.onBeforeCompile = shader => {
    shader.uniforms.grassTime = time;
    shader.vertexShader = 'uniform float grassTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec2 root = (modelMatrix*instanceMatrix[3]).xz;
      float bend = pow(clamp(position.y*3.8,0.,1.),1.7);
      float breeze = sin(.42*root.x+.30*root.y-grassTime*2.28)
                   + .39*sin(1.3*root.x-1.12*root.y+grassTime*2.72);
      transformed.xz += vec2(.073,.028)*bend*breeze;
    `);
  };
  const sectionCount = 44, temp = new T.Object3D(), color = new T.Color();
  function plantBelt(inner,outer,density,shade) {
    for(let sector=0;sector<sectionCount;sector++) {
      const angle = (sector+.5)*tau/sectionCount;
      const mid = (inner+outer)*.5;
      const originX=COURT.waterX*mid*Math.sin(angle),originZ=COURT.cz-COURT.waterZ*mid*Math.cos(angle);
      const places = [];
      const count = Math.ceil(Math.PI*COURT.waterX*COURT.waterZ*(outer*outer-inner*inner)*density/sectionCount);
      for (let i=0;i<count;i++) {
        const a=(sector+random())*tau/sectionCount;
        const radius=Math.sqrt(inner*inner+random()*(outer*outer-inner*inner));
        const x=COURT.waterX*radius*Math.sin(a), z=COURT.cz-COURT.waterZ*radius*Math.cos(a);
        const distance=pathWidth(x,z,grassAt(x,z));
        const variation=turfAt(x,z);
        if (distance<.62 && random()>.025) continue;
        if (distance<1.18 && random()<(1.18-distance)) continue;
        if (random()<.055+.14*saturate(-variation)) continue;
        const scale=.7+random()*.48;
        const disturbed = radius>1.355 && Math.abs(a-1.0821)<.087;
        if(disturbed && random()<.46)continue;
        const height=(disturbed?.54:1)*(.63+random()*.54)*(.89+.38*saturate(variation))*(distance>1.18 ? 1 : .51);
        places.push({x:x-originX,z:z-originZ,scale,height,turn:random()*tau,variant:random()});
      }
      if(!places.length)continue;
      const lod = new T.LOD();
      lod.name='Wind-bent meadow blades';
      lod.position.set(originX,.174,originZ);
      function patch(geometry) {
        const mesh=new T.InstancedMesh(geometry,straw,places.length);
        for (let i=0;i<places.length;i++) {
          const p=places[i];
          temp.position.set(p.x,0,p.z);
          temp.rotation.set(0,p.turn,0);
          temp.scale.set(p.scale,p.height,p.scale);
          temp.updateMatrix();
          mesh.setMatrixAt(i,temp.matrix);
          color.setRGB(shade*(.79+.29*p.variant),shade*(.89+.19*p.variant),shade*(.72+.34*p.variant));
          mesh.setColorAt(i,color);
        }
        mesh.receiveShadow=true;
        mesh.computeBoundingSphere();
        return mesh;
      }
      lod.addLevel(patch(lush),0);
      lod.addLevel(patch(sparse),19,.12);
      lod.addLevel(new T.Object3D(),41,.12);
      scene.add(lod);
    }
  }
  // One instanced spray, with a slender stem and four irregular five-petal florets.
  const bloomPoints=[],bloomColors=[];
  function triangle(a,b,c,tint){
    bloomPoints.push(...a,...b,...c);
    const tone=new T.Color(tint);
    for(let i=0;i<3;i++)bloomColors.push(tone.r,tone.g,tone.b);
  }
  triangle([-.008,0,0],[.008,0,0],[.025,.31,.016],0x64752c);
  triangle([.013,.17,.007],[.087,.247,.026],[.021,.185,.018],0x759641);
  for(let f=0;f<4;f++){
    const a=f*2.4,x=.023+.023*Math.cos(a),z=.017+.023*Math.sin(a),y=.31-.009*f;
    for(let i=0;i<5;i++){
      const phi=i*tau/5,dx=Math.cos(phi),dz=Math.sin(phi);
      triangle([x,y-.007,z],[x+.023*dx-.011*dz,y+.004,z+.023*dz+.011*dx],
        [x+.023*dx+.011*dz,y+.007,z+.023*dz-.011*dx],0xfff4c6);
    }
  }
  const spray=new T.BufferGeometry();
  spray.setAttribute('position',new T.Float32BufferAttribute(bloomPoints,3));
  spray.setAttribute('color',new T.Float32BufferAttribute(bloomColors,3));spray.computeVertexNormals();
  const patches=[];
  for(let patch=0;patch<390;patch++){
    const a=random()*tau,r=1.06+.36*random();
    const x=COURT.waterX*r*Math.sin(a),z=COURT.cz-COURT.waterZ*r*Math.cos(a);
    for(let j=0;j<8+patch%13;j++){
      const px=x+(random()-.5)*3.4,pz=z+(random()-.5)*2.3;
      if(pathWidth(px,pz,grassAt(px,pz))<1.15)continue;
      temp.position.set(px,.176,pz);temp.rotation.set(0,random()*tau,0);
      temp.scale.setScalar(.72+random()*.72);temp.updateMatrix();patches.push(temp.matrix.clone());
    }
  }
  const flowers=new T.InstancedMesh(spray,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),patches.length);
  patches.forEach((matrix,i)=>flowers.setMatrixAt(i,matrix));
  flowers.name='Wildflower patches';flowers.receiveShadow=true;scene.add(flowers);
  plantBelt(1.021,1.155,8.9,1);
  plantBelt(1.155,1.28,8.1,1);
  plantBelt(1.28,1.445,7.4,.98);
  plantBelt(1.49,1.58,4.0,.94);
}


