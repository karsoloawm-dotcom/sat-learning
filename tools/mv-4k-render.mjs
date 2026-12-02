
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdtemp, writeFile, mkdir, appendFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const qaDir = process.argv[2];
const chromeProfile = await mkdtemp(join(tmpdir(), 'motion-mv-chrome-'));
const route = '/assets/we-will-be-okay/';
const shotList = [0,12.4,22.7,32.6,40.3,47.3,53.734,62.78,72.15,83.42,91.402,95.15,98.9,102.65,106.4,110.15,114.239,117.62,121.372,128.87,139.18,147.62,155.12,162.62,170.12,177.62,185.12,192.62,196.744,202.949,207.637,211.387,218.887,226.387,233.887,241.387,248.887,256.387,263.887,271.387,278.887,286.387,291.082,292.947,295.93,299.852,302.657,303.602,304.649,318.11,325.07,336.104082];

const testHtml = `<!doctype html><meta charset="utf-8"><style>body{margin:0}canvas{display:block;width:1280px;height:720px}</style><canvas></canvas><script type="module">
import {createFilm} from "${route}film.mjs";
const canvas = document.querySelector("canvas");
const film = createFilm(canvas);
const small = document.createElement("canvas");
small.width = 256; small.height = 144;
const ctx = small.getContext("2d",{willReadFrequently:true});
film.resize();
function snap(time) {
  const before = performance.now();
  film.draw(time);
  ctx.drawImage(canvas,0,0,256,144);
  const pixels = ctx.getImageData(0,0,256,144).data;
  return {pixels, elapsed:performance.now()-before};
}
window.capture = (times, hero, measure) => {
  const pictures = [];
  let i = 0;
  for (const time of times) {
    const a = snap(time);
    const url = hero ? canvas.toDataURL("image/jpeg",.94) : small.toDataURL("image/jpeg",.88);
    let movement = null, stable = null, elapsed = a.elapsed;
    if (measure) {
      const b = snap(time+.16), repeat = snap(time);
      let change = 0, repeatChange = 0;
      for (let j=0;j<a.pixels.length;j+=4) {
        change += Math.abs(a.pixels[j]-b.pixels[j])+Math.abs(a.pixels[j+1]-b.pixels[j+1])+Math.abs(a.pixels[j+2]-b.pixels[j+2]);
        repeatChange += Math.abs(a.pixels[j]-repeat.pixels[j])+Math.abs(a.pixels[j+1]-repeat.pixels[j+1])+Math.abs(a.pixels[j+2]-repeat.pixels[j+2]);
      }
      movement = change/(256*144*3); stable = repeatChange/(256*144*3);
      elapsed = (a.elapsed+b.elapsed+repeat.elapsed)/3;
    }
    pictures.push({i:i++,time,url,movement,stable,elapsed});
  }
  return pictures;
};
film.setQuality('4k'); await film.ready; window.film = film; window.render4k = async (config, total) => {
  const supported=await VideoEncoder.isConfigSupported(config);
  if (!supported.supported) throw new Error('4K encoder unsupported');
  if (canvas.width!==3840 || canvas.height!==2160) throw new Error('Unexpected canvas size');
  const models=performance.getEntriesByType('resource').filter(e=>e.transferSize>1000);
  for (const name of ['rooftop','tabata','tokyo','overgrown-rooftop']) {
    if (!models.some(entry=>entry.name.endsWith('/'+name+'-ultra.glb'))) throw new Error('Missing Ultra scene model: '+name);
  }
  let failure, frames=0, packets=[];
  const encoder=new VideoEncoder({
    output(chunk) {
      const bytes=new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      packets.push(bytes);
      frames++;
    },
    error(error) { failure=error; },
  });
  encoder.configure(config);
  async function upload() {
    const body=new Blob(packets,{type:'video/h264'});
    packets=[];
    const result=await fetch('/frames',{method:'POST',body});
    if (!result.ok) throw new Error('Could not save video packet');
  }
  try {
    for (let i=0; i<total; i++) {
      while (encoder.encodeQueueSize>8 && !failure) await new Promise(resolve=>setTimeout(resolve,2));
      if (failure) throw failure;
      const timestamp=Math.round(i*1e6/30);
      film.draw(i/30);
      const frame=new VideoFrame(canvas,{timestamp,duration:Math.round((i+1)*1e6/30)-timestamp});
      encoder.encode(frame,{keyFrame:i%60===0});
      frame.close();
      if ((i+1)%300===0) {
        await encoder.flush();
        await upload();
        console.log('Encoded ' + frames + ' frames (' + (frames/30).toFixed(0) + ' s)');
      }
    }
    await encoder.flush();
    await upload();
    if (frames!==total) throw new Error('Expected '+total+' frames, encoded '+frames);
    return { frames, width:canvas.width, height:canvas.height };
  } finally { encoder.close(); }
};
window.done = true;
</script>`;

const rawPath=join(qaDir,'tokyo-final-4k.h264');
await mkdir(qaDir,{recursive:true});
await writeFile(rawPath,Buffer.alloc(0));
const server = createServer((req, res) => {
  if (req.method==='POST' && req.url==='/frames') {
    const packets=[];
    req.on('data',bytes=>packets.push(bytes));
    req.on('end',async ()=>{
      try {
        await appendFile(rawPath,Buffer.concat(packets));
        res.writeHead(204); res.end();
      } catch(e) { console.error(e); res.writeHead(500); res.end(); }
    });
    return;
  }
  if (req.url === '/') {
    res.writeHead(200, {'Content-Type':'text/html'}); res.end(testHtml); return;
  }
  if (req.url?.startsWith(route) && /^[a-z0-9./-]+\.(mjs|glb)$/i && /^[a-z0-9./-]+$/i.test(req.url.slice(route.length))) {
    res.writeHead(200, {'Content-Type':req.url.endsWith('.glb') ? 'model/gltf-binary' : 'text/javascript'});
    createReadStream(join(process.cwd(), req.url)).pipe(res); return;
  }
  res.writeHead(404); res.end();
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new','--no-sandbox','--enable-unsafe-swiftshader','--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-crash-reporter','--disable-crashpad-for-testing','--disable-extensions','--no-first-run','--remote-debugging-port=9357','--window-size=1280,720','--force-device-scale-factor=1',`--user-data-dir=${chromeProfile}`,`http://127.0.0.1:${server.address().port}/`], {stdio:'ignore'});
let ws;
try {
  let tab;
  for (let k=0;k<90 && !tab;k++) {
    try { tab = (await fetch('http://127.0.0.1:9357/json/list').then(r=>r.json())).find(item=>item.type==='page'); }
    catch {}
    if (!tab) await new Promise(resolve=>setTimeout(resolve,150));
  }
  if (!tab) throw new Error('Chrome CDP unavailable');
  ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ ws.addEventListener('open',resolve,{once:true}); ws.addEventListener('error',reject,{once:true}); });
  let cdpId=0;
  const pending=new Map();
  const errors=[];
  ws.addEventListener('message', event => {
    const data=JSON.parse(event.data);
    if (pending.has(data.id)) { pending.get(data.id)(data); pending.delete(data.id); }
    if (data.method==='Runtime.consoleAPICalled' && data.params.type==='error') errors.push(data.params.args.map(arg=>arg.value).join(' '));
    if (data.method==='Runtime.consoleAPICalled' && data.params.type==='log') console.log(...data.params.args.map(a=>a.value));
    if (data.method==='Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.exception?.description);
  });
  const send=(method,params={})=>new Promise(resolve=>{ const id=++cdpId; pending.set(id,resolve); ws.send(JSON.stringify({id,method,params})); });
  const evaluate=async (expression)=>{
    const {result,error}=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if (error || result.exceptionDetails) throw new Error(error?.message ?? result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  await send('Runtime.enable');
  for (let k=0;k<90;k++) {
    if (await evaluate('window.done === true')) break;
    if (errors.length) throw new Error(errors.join('\n'));
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  const config={codec:'avc1.640033',width:3840,height:2160,bitrate:22000000,bitrateMode:'variable',framerate:30,avc:{format:'annexb'},hardwareAcceleration:'prefer-hardware',latencyMode:'realtime'};
  const result=await evaluate('window.render4k('+JSON.stringify(config)+','+Math.ceil(336.104082*30)+')');
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('Completed full render',result);
} finally { ws?.close(); browser.kill(); server.close(); }







