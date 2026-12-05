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
  // The close texture is laid underneath the 3D blades, so changes in detail never expose bare ground.
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = textureCanvas.height = 512;
  const context = textureCanvas.getContext('2d');
  context.fillStyle = '#798c45';
  context.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 19500; i++) {
    const x = random()*512, y = random()*512;
    const w = 1.2+random()*6, h = 1+random()*4.5;
    const light = Math.floor(30+random()*31+9*Math.sin(x*Math.PI*2/512+y*Math.PI*8/512));
    context.fillStyle = 'rgba('+Math.floor(light*1.20+31)+','+(light+70)+','+Math.floor(light*.76+18)+',.69)';
    for (let j = x>504?-1:0; j<=0; j++)for(let k=y>504?-1:0;k<=0;k++) {
      context.fillRect(x+j*512,y+k*512,w,h);
    }
  }
  const texture = new T.CanvasTexture(textureCanvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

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
  const earth = new T.MeshStandardMaterial({map:texture,roughness:.97});
  earth.onBeforeCompile = shader => {
    shader.uniforms.turfBasin = {value:new T.Vector3(COURT.waterX,COURT.cz,COURT.waterZ)};
    shader.vertexShader = 'varying vec2 turfXZ;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nturfXZ=position.xz;');
    shader.fragmentShader = `varying vec2 turfXZ;uniform vec3 turfBasin;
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
      float field = .66+.35*terrainNoise(q*.23)+.19*terrainNoise(q*.073)+.09*terrainNoise(q*.88);
      diffuseColor.rgb *= vec3(.84+fleck*.05,.94+fleck*.08,.87+fleck*.11)*field;
      float track = 1.-smoothstep(.58,1.25,path+.18*fleck);
      vec3 dryDust=mix(vec3(.16,.146,.080),vec3(.29,.264,.144),diffuseColor.g*3.);
            float collapse = (1.-smoothstep(.050,.118,abs(angle-1.0821))) * smoothstep(1.33,1.41,length(u));
      diffuseColor.rgb=mix(diffuseColor.rgb,dryDust,max(track*.81,collapse*.60));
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
  plantBelt(1.021,1.155,8.9,1);
  plantBelt(1.155,1.28,8.1,1);
  plantBelt(1.28,1.445,7.4,.98);
  plantBelt(1.49,1.58,4.0,.94);
}


