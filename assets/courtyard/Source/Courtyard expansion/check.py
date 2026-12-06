from playwright.sync_api import sync_playwright
from pathlib import Path
from PIL import Image,ImageChops
import math,sys,time,io

d=Path(__file__).resolve().parent
current=d/'Suzume - courtyard walkthrough.html'
src=current.read_text(encoding='utf-8')
tag=src.rfind('</script>')
hook="""
window.setView=(p,t)=>{
  eye.set(p[0],1.62+floorAt(p[0],p[1]),p[1]);
  const vec=new T.Vector3(t[0],t[1],t[2]).sub(eye).normalize();
  yaw=Math.atan2(-vec.x,-vec.z);pitch=Math.asin(vec.y);reflectionTimer=Infinity;
};
window.overhead=false;
window.courtStats=()=>({
  p:eye.toArray(), yaw, playing, ripples:ringIndex,sprays:strengths.filter(x=>x>0).length,
  audio:audio?.state, muted,lockAge:elapsed-lockedAt,clock:time.value, age:elapsed,
  doorBack:!!scene.getObjectByName('Reverse face - Panel molding'),
  bayCount:ringPath().length-1,
  ringLength:(()=>{const p=ringPath();return p.slice(1).reduce((sum,b,i)=>sum+b.distanceTo(p[i]),0)+52.2;})(),
  wet:wetAt(eye.x,eye.z),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
  a:entryPassages, c:collapseView.center.toArray(), o:collapseView.out.toArray(),t:collapseView.tangent.toArray(),
  spill:!!scene.getObjectByName('Shattered glazing and scattered glass'),
  north:mapPoint(0,19.4), dimensions:[COURT.waterX,COURT.waterZ]
});
window.lookAtArch=(i)=>{
  const {inner,outer}=entryPassages[i];
  window.setView([inner[0],inner[2]],outer);
  return outer;
};
"""
src=src.replace('  camera.updateMatrixWorld();',"""  if(window.overhead){
    camera.position.set(0,149,93);camera.lookAt(0,0,-9);
    scene.fog.density=.00065;
    scene.getObjectByName('Flood bed and outer earth').visible=false;
  }else{
    scene.fog.density=.00385;
    scene.getObjectByName('Flood bed and outer earth').visible=true;
  }
  camera.updateMatrixWorld();""")
tag=src.rfind('</script>')
qa=d/'expansion-qa.html'
qa.write_text(src[:tag]+hook+src[tag:],encoding='utf-8')
with sync_playwright() as p:
    browser=p.chromium.launch(channel='chrome',args=['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11'])
    page=browser.new_page(viewport={'width':1600,'height':900})
    issues=[];remote=[]
    page.on('pageerror',lambda e:issues.append(str(e)))
    page.on('console',lambda m:issues.append(m.text) if m.type=='error' else None)
    page.on('request',lambda req:remote.append(req.url) if req.url.startswith(('http:','https:')) else None)
    page.goto(qa.as_uri());page.wait_for_function("window.courtStats && !document.getElementById('enter').disabled")
    menu=page.get_by_role('button',name='Start at the meadow')
    menu.click()
    page.wait_for_function("courtStats().playing && courtStats().audio==='running'")
    stats=page.evaluate('courtStats()')
    print(stats,flush=True)
    assert not issues,issues
    assert len(stats['a'])==3 and stats['bayCount']>=100 and 439<=stats['ringLength']<=453
    assert stats['dimensions']==[54.6,40.5] and stats['spill'] and not stats['wet']
    page.add_style_tag(content='#reticle,#sound,#help,#hint{visibility:hidden!important}')
    c,o,t=stats['c'],stats['o'],stats['t']
    def pos(across,toward):
        return [c[0]+t[0]*across+o[0]*toward,c[2]+t[2]*across+o[2]*toward]
    def pose(p,target,y,name):
        page.evaluate('args=>setView(args[0],[args[1][0],args[2],args[1][1]])',[p,target,y])
        page.wait_for_timeout(540)
        page.screenshot(path=d/(name+'.png'))
    page.wait_for_timeout(500);page.screenshot(path=d/'Meadow arrival.png')
    pose(pos(2.8,-7.6),pos(-.3,-3.3),.83,'Collapsed arcade')
    pose(pos(1.6,-6.9),pos(0.7,-4.15),.25,'Pipe and glass')
    pose(pos(7,-17),pos(-12,-18),1.13,'Meadow shoreline')
    page.evaluate("window.overhead=true; window.overviewFog=0;")
    page.wait_for_timeout(500);page.screenshot(path=d/'Expanded courtyard overview.png')
    page.evaluate('window.overhead=false')
    pose([0,.77],[0,-9],1.03,'Enlarged lake and door')
    if len(sys.argv)>1:
        page.emulate_media(reduced_motion='reduce')
        page.wait_for_function('courtStats().clock===0')
        page.keyboard.down('w')
        try:
            page.wait_for_function('courtStats().ripples>=3 && courtStats().sprays>0',timeout=18000)
            page.wait_for_function("document.getElementById('hint').textContent===window.CourtyardStrings.t('tryLatchKey','en') && !document.getElementById('hint').hidden",timeout=18000)
        finally:page.keyboard.up('w')
        page.keyboard.press('e')
        page.wait_for_function('courtStats().lockAge<.7')
        assert page.evaluate('courtStats().doorBack')
        page.emulate_media(reduced_motion='no-preference')
        for i in range(3):
            goal=page.evaluate('i=>lookAtArch(i)',i)
            page.keyboard.down('w')
            try:
                page.wait_for_function('p=>{const a=courtStats().p;return Math.hypot(a[0]-p[0],a[2]-p[2])<.64}',arg=goal,timeout=13000)
            finally:page.keyboard.up('w')
            print('Passed through arch',i+1,flush=True)
        page.keyboard.press('Escape')
        page.wait_for_function('!courtStats().playing')
    assert not issues,issues
    assert not remote,remote
    browser.close()

