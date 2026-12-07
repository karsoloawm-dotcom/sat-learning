const captureMode=new URLSearchParams(location.search).get('capture')==='1';
let capturePose=null,captureClock=null;
function applyCapturePose(){
  if(!capturePose)return;
  camera.position.copy(capturePose.position);camera.lookAt(capturePose.target);
}
if(captureMode){
  document.documentElement.classList.add('capturing');
  window.courtyardViews={
    entry:{pos:[4,1.52,15],target:[0,2,-9]},
    hero:{pos:[0,.78,-1.15],target:[0,2.02,-9.04]},
    'door-back':{pos:[.9,1.44,-10.95],target:[-1,1.6,12]},
    overview:{pos:[18,9.2,6],target:[-3,3.5,-11]},
    'ring-arcade':{pos:[16,1.46,-27],target:[21,2.8,-32]},
    'wading-ripple':{pos:[0,1.25,-4.4],target:[0,0,-6.2],ripples:[[0,-6.2,.35],[.18,-5.7,.7]]},
  };
  Object.defineProperty(window,'courtyardRenderStats',{get:()=>renderer.info.render});
  window.courtyardReady=true;
  window.setCourtyardView=(position,target,opts={})=>{
    capturePose={position:new T.Vector3(...position),target:new T.Vector3(...target)};
    eye.copy(capturePose.position);
    camera.fov=reflected.fov=opts.fov||55;
    camera.updateProjectionMatrix();reflected.updateProjectionMatrix();
    for(const event of events)event.z=-100;
    reflectionTimer=Infinity;
  };
  window.setCourtyardClock=seconds=>{captureClock=seconds;if(seconds!==null)elapsed=seconds;reflectionTimer=Infinity;};
  window.triggerCourtyardRipple=(x,z,age=.35)=>{events[ringIndex++%SIZE].set(x,z,elapsed-age);};
}
