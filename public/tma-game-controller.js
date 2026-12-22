/* Exact Telegram Mini App game screens/controllers adapted to Arcade Duels match replays.
 * Keep the original game engines, renderer, markup and CSS; only matchmaking/settlement is owned by Arcade Duels. */
(function(){
'use strict';
const qs=s=>document.querySelector(s);
const setTxt=(id,v)=>{const e=typeof id==='string'?document.getElementById(id):id;if(e)e.textContent=String(v??'');};
const haptic=kind=>{try{if(navigator.vibrate)navigator.vibrate(kind==='success'?18:kind==='error'?35:10);}catch(e){}};
let currentMatch=null,assetsPromise=null,submitting=false,landscapeLocked=false;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function tmaShow(page){
  const root=qs('#tma-game-root');if(!root)return;
  root.hidden=false;
  root.querySelectorAll('.page').forEach(p=>p.style.display=p.id===page?'block':'none');
  document.body.style.overflow='hidden';
}
function tmaHide(){
  const root=qs('#tma-game-root');if(root)root.hidden=true;
  document.body.style.overflow='';
  const main=qs('main.a');if(main)main.hidden=false;
  landscape(false);
}
async function inflatePack(url){
  const response=await fetch(url,{cache:'force-cache'});
  if(!response.ok)throw new Error('Unable to load original game assets: '+url);
  const packed=(await response.text()).trim();
  const bytes=Uint8Array.from(atob(packed),c=>c.charCodeAt(0));
  if(!('DecompressionStream' in window))throw new Error('This browser does not support the original game asset format.');
  return await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}
let stylePromise=null;
async function loadTmaStyles(){
  if(stylePromise)return stylePromise;
  stylePromise=inflatePack('/telegram-game-css.pack').then(css=>{
    if(!document.getElementById('telegram-game-source-css')){
      const style=document.createElement('style');style.id='telegram-game-source-css';style.textContent=css;document.head.appendChild(style);
    }
    return true;
  });
  try{return await stylePromise;}catch(e){stylePromise=null;throw e;}
}
window.loadTmaStyles=loadTmaStyles;
function injectScript(source){
  return new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.textContent=source;
    s.onload=resolve;s.onerror=reject;
    document.head.appendChild(s);resolve();
  });
}
async function loadTmaAssets(){
  if(assetsPromise)return assetsPromise;
  assetsPromise=(async()=>{
    const root=qs('#tma-game-root');if(!root)throw new Error('Game overlay is missing.');
    const [,markup]=await Promise.all([
      loadTmaStyles(),
      inflatePack('/telegram-game-pages.pack')
    ]);
    const layout=document.createElement('style');layout.id='telegram-game-source-layout';
    layout.textContent='#tma-game-root{position:fixed;inset:0;z-index:30;max-width:560px;margin:0 auto;display:flex;flex-direction:column;padding-top:env(safe-area-inset-top,0px);background:var(--bg);color:var(--txt);overflow:hidden;overflow:clip;font-family:Inter,system-ui,sans-serif}#tma-game-root .page{display:none;flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:14px 14px 24px;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;scrollbar-width:none}#tma-game-root .page::-webkit-scrollbar{display:none}#tma-game-root .df-stage,#tma-game-root #sg-play{margin-left:auto;margin-right:auto}#tma-game-root .vs-board{touch-action:none;user-select:none}';
    document.head.appendChild(layout);
    root.innerHTML=markup;
    const [soloRenderer,defendersRenderer]=await Promise.all([
      inflatePack('/solo-render.pack'),
      inflatePack('/defenders-render.pack')
    ]);
    await injectScript(defendersRenderer);
    await injectScript(soloRenderer);
    return true;
  })();
  try{return await assetsPromise;}catch(e){assetsPromise=null;throw e;}
}
function tmaMatchStats(m,leftId,maxId,goalId){
  setTxt(leftId,'2/2');
  setTxt(maxId,(+m.stake).toFixed(2)+' SOL');
  setTxt(goalId,(+m.stake*1.8).toFixed(3)+' SOL');
}
async function submitReplay(inputs){
  if(submitting)return;
  submitting=true;
  try{
    await api({action:'submit',code:currentMatch.code,wallet:me58(),inputs,signature:await sign('submit')});
  }catch(e){toast(e.message||'Could not submit your score.');}
  submitting=false;
  tmaHide();
  await refresh();
}
async function beginGame(m){
  currentMatch=m;
  if(m.game==='drift')return play(m);
  try{
    await loadTmaAssets();
    const main=qs('main.a');if(main)main.hidden=true;
    if(m.game==='defenders')return startEarthDefenders(m);
    if(m.game==='dojo')return startKarateKiddo(m);
    if(m.game==='wave')return startSpaceWaves(m);
    if(m.game==='2048')return startVersus2048(m);
    throw new Error('This game is not available.');
  }catch(e){tmaHide();toast(e.message||'Could not load the selected game.');}
}
window.beginGame=beginGame;
window.exitTmaGame=()=>{stopEarthDefenders();stopSoloGame();stopVersus2048();tmaHide();refresh();};

/* ─────────────────── Earth Defenders: original source engine + renderer ─────────────────── */
const DF={
 cfg:null,token:null,seed:0,eng:null,events:null,raf:0,last:0,acc:0,lastDir:0,tx:null,keyDir:0,
 parts:[],stars:[],shake:0,running:false,paused:false,adHold:false,rt:0,finished:null,adH:null,match:null
};
window.DF=DF;
function dfShow(v){['lobby','play'].forEach(k=>{const el=qs('#df-'+k);if(el)el.style.display=k===v?'block':'none';});}
async function startEarthDefenders(m){
  stopEarthDefenders();DF.match=m;DF.seed=Number(m.seed);DF.eng=null;DF.events=null;
  tmaShow('page-defenders');dfShow('lobby');
  tmaMatchStats(m,'df-left','df-max','df-goal');
  setTxt('df-msg','Same seeded asteroid field for both players. Protect Earth and score as high as you can.');
  const off=qs('#df-off');if(off)off.style.display='none';
  const btn=qs('#df-play-btn');if(btn){btn.disabled=false;btn.textContent='Start Earth Defenders';}
}
function dfFit(){
  const pg=qs('#page-defenders'),st=qs('#df-stage'),cv=qs('#df-cv');if(!pg||!st||!cv)return;
  const availW=pg.clientWidth-28,availH=window.innerHeight-40;
  const w=Math.max(200,Math.min(availW,availH*0.5625));
  st.style.width=w+'px';st.style.height=(w/0.5625)+'px';
  const dpr=Math.min(2,window.devicePixelRatio||1);cv.width=Math.round(w*dpr);cv.height=Math.round(w/0.5625*dpr);
}
function dfBegin(){
  DF.events=[[0,0,1]];DF.lastDir=0;DF.tx=null;DF.keyDir=0;DF.parts=[];DF.shake=0;DF.acc=0;DF.finished=null;
  DF.eng=new DFEngine(DF.seed,DF.events);
  DF.stars=[];for(let i=0;i<60;i++)DF.stars.push({x:Math.random()*360,y:Math.random()*640,s:Math.random()*1.6+.4,v:Math.random()*.5+.15});
  DF.paused=false;DF.adHold=false;dfShow('play');dfFit();
  const cv=qs('#df-cv');
  cv.onpointerdown=cv.onpointermove=e=>{const r=cv.getBoundingClientRect();DF.tx=(e.clientX-r.left)/r.width*DFEngine.W;e.preventDefault();};
  cv.onpointerup=cv.onpointercancel=cv.onpointerleave=()=>{DF.tx=null;};
  window.addEventListener('keydown',dfKey);window.addEventListener('keyup',dfKey);
  window.addEventListener('resize',dfFit);document.addEventListener('visibilitychange',dfVis);
  const ov=qs('#df-ov');if(ov)ov.style.display='none';
  DF.running=true;DF.last=performance.now();DF.raf=requestAnimationFrame(dfLoop);haptic('success');
}
function dfStartGame(){if(!DF.match)return;DF.seed=Number(DF.match.seed);dfBegin();}
window.dfStartGame=dfStartGame;
function dfKey(e){
  const dn=e.type==='keydown',k=e.key;
  if(k==='ArrowLeft'||k==='a'||k==='A'){DF.keyDir=dn?-1:(DF.keyDir===-1?0:DF.keyDir);e.preventDefault();}
  else if(k==='ArrowRight'||k==='d'||k==='D'){DF.keyDir=dn?1:(DF.keyDir===1?0:DF.keyDir);e.preventDefault();}
}
function dfStop(){
  DF.running=false;if(DF.raf)cancelAnimationFrame(DF.raf);DF.raf=0;
  if(DF.rt){clearInterval(DF.rt);DF.rt=0;}
  DF.paused=false;DF.adHold=false;
  window.removeEventListener('keydown',dfKey);window.removeEventListener('keyup',dfKey);
  window.removeEventListener('resize',dfFit);document.removeEventListener('visibilitychange',dfVis);
  const cv=qs('#df-cv');if(cv)cv.onpointerdown=cv.onpointermove=cv.onpointerup=cv.onpointercancel=cv.onpointerleave=null;
}
function stopEarthDefenders(){dfStop();}
function dfVis(){if(document.hidden)dfPause('hidden');}
function dfPause(reason){
  if(!DF.running||DF.paused)return;
  DF.paused=true;DF.tx=null;DF.keyDir=0;
  const ov=qs('#df-ov'),btn=qs('#df-resume');
  setTxt('df-ov-ico','⏸');setTxt('df-ov-t','Paused');
  setTxt('df-ov-s',reason==='hidden'?'Paused while you were away.':'Take a breather.');
  if(btn){btn.disabled=false;btn.textContent='▶ Resume';}
  if(ov)ov.style.display='flex';
}
function dfResume(){
  if(!DF.paused||DF.rt)return;
  haptic('light');const btn=qs('#df-resume');let n=3;
  if(btn){btn.disabled=true;btn.textContent='Starting in '+n+'…';}
  DF.rt=setInterval(()=>{n--;if(n>0){if(btn)btn.textContent='Starting in '+n+'…';return;}
    clearInterval(DF.rt);DF.rt=0;const ov=qs('#df-ov');if(ov)ov.style.display='none';DF.paused=false;DF.last=performance.now();DF.acc=0;
  },1000);
}
window.dfPause=dfPause;window.dfResume=dfResume;
function dfLoop(now){
  if(!DF.running)return;
  const e=DF.eng;
  if(DF.paused){DF.last=now;DF.raf=requestAnimationFrame(dfLoop);return;}
  DF.acc+=Math.min(100,now-DF.last);DF.last=now;let n=0;
  while(DF.acc>=1000/60&&n<5&&!e.over){
    DF.acc-=1000/60;n++;
    let dir=DF.keyDir;
    if(!dir&&DF.tx!=null){const dx=DF.tx-e.px;dir=Math.abs(dx)<600?0:(dx>0?1:-1);}
    if(dir!==DF.lastDir){DF.events.push([e.frame,dir,1]);DF.lastDir=dir;}
    e.step();dfFx(e);
  }
  dfDraw(e);dfHud(e);
  if(e.over){dfStop();dfSubmit();return;}
  DF.raf=requestAnimationFrame(dfLoop);
}
async function dfSubmit(){
  const inputs=DF.events.slice(1).map(ev=>[ev[0],ev[1]+1]);
  await submitReplay(inputs);
}

/* ─────────────────── Karate Kiddo + Neon Waves: original Solo Engine/UI/renderer ─────────────────── */
const SG={
 key:null,seed:0,eng:null,events:null,raf:0,last:0,acc:0,running:false,paused:false,rt:0,endT:0,
 parts:[],pops:[],deb:[],petals:[],banner:null,shake:0,flash:0,tx:null,keyDir:0,lastDir:0,
 tapQ:[],lastTap:-99,anim:0,drop:0,poleSh:0,kx:95,kxT:95,bpos:null,bg:{},
 hold:0,keyHold:0,wtrail:[],wcol:null,wcamY:null,wdie:null,cv2:null,rot:false,match:null
};
window.SG=SG;
const SG_GAMES={
 dojo:{
  title:'Karate Kiddo',icon:'🥋',
  desc:'Punch the pole, dodge the sticks and grab the lamps before the timer runs out.',
  how:'👆 Tap the <b>left</b> or <b>right</b> side of the screen to punch from that side.<br>⚠️ Never stand on the side where a stick is about to drop.<br>⏱ Every punch adds time — slow down and the timer runs out.<br>🧊 <b>Ice</b> = 2 punches · <b>2x</b> = 2 punches, 20 pts · <b>3x</b> = 3 punches, 30 pts.<br>🪔 Break a lamp for <b>Time Freeze</b>, <b>God Mode</b> (auto-punch), <b>Extra Time</b> or <b>Double Score</b>.',
  statl:'punches',barIco:'⏱',labels:['SCORE','LEVEL','POWER'],
  Engine:()=>DojoEngine,
  init(){const R=window.SGR;if(!R)throw new Error('Original Karate Kiddo renderer is not loaded');SG.tapQ=[];SG.lastTap=-99;SG.anim=0;SG.drop=0;SG.poleSh=0;SG.kx=SG.kxT=R.PX-R.PW/2-50;},
  hud(e){const p=e.god>0?'GOD '+Math.ceil(e.god/60)+'s':(e.freeze>0?'FREEZE '+Math.ceil(e.freeze/60)+'s':(e.dbl>0?'x2 '+Math.ceil(e.dbl/60)+'s':'–'));return[String(e.score),String(e.level()),p];},
  bar(e){return e.energy/100;},barColor(v){return v>50?'var(--grn)':(v>25?'var(--ora)':'var(--red)');},
  before(e){if(SG.tapQ.length&&e.frame-SG.lastTap>=5){const side=SG.tapQ.shift();SG.events.push([e.frame,side]);SG.lastTap=e.frame;}},
  pointer(side){if(SG.tapQ.length<3)SG.tapQ.push(side);},
  fx(e){const R=window.SGR;if(R&&R.fxDojo)R.fxDojo(e);},draw(cv,e){const R=window.SGR;if(!R||!R.drawDojo)throw new Error('Original Karate Kiddo renderer is not loaded');R.drawDojo(cv,e);}
 },
 wave:{
  title:'Neon Waves',icon:'🌊',
  desc:'Endless landscape runner. Hold to climb, release to dive — the tunnel gets faster, narrower and meaner the further you go.',
  how:'📱 Plays in <b>landscape</b> — we rotate it for you.<br>👆 <b>Hold</b> the screen (or Space / ↑) to <b>climb</b> at 45°, <b>release</b> to <b>dive</b>.<br>🧱 Flat floors and 45° slopes are safe — you slide along them. Walls, spikes, saws and blocks end the run (one life).<br>♾️ <b>Endless</b>: speed rises, the tunnel narrows and new traps appear — spike gauntlets, pillars, moving saws.<br>⭐ White stars give <b>+10</b>; every metre is <b>+1</b>.<br>🎨 The colour changes every 15 m.',
  statl:'metres',barIco:'🏁',labels:['SCORE','LEVEL','STARS'],
  Engine:()=>WaveEngine,
  init(){SG.hold=0;SG.keyHold=0;SG.lastDir=0;SG.lastTap=-99;SG.wtrail=[];SG.wcol=null;SG.wcamY=null;SG.wdie=null;SG.bpos=null;},
  hud(e){return[String(e.score),String(e.level()),String(e.gems)];},
  bar(e){return Math.min(100,(WaveEngine.speed(e.dist)-51)/29*100);},
  barColor(){return '#7dfbe8';},
  before(e){const hold=(SG.hold||SG.keyHold)?1:0;if(hold!==SG.lastDir&&e.frame-SG.lastTap>=3){SG.events.push([e.frame,hold]);SG.lastDir=hold;SG.lastTap=e.frame;}},
  fx(e){const R=window.SGR;if(R&&R.fxWave)R.fxWave(e);},draw(cv,e){const R=window.SGR;if(!R||!R.drawWave)throw new Error('Original Neon Waves renderer is not loaded');R.drawWave(cv,e);}
 }
};
function sgShow(v){['lobby','play'].forEach(k=>{const el=qs('#sg-'+k);if(el)el.style.display=k===v?'block':'none';});}
function landscape(on){
  try{
    if(on&&!landscapeLocked){landscapeLocked=true;const o=screen&&screen.orientation;if(o&&o.lock)o.lock('landscape').catch(()=>{});}
    else if(!on&&landscapeLocked){landscapeLocked=false;const o=screen&&screen.orientation;if(o&&o.unlock)o.unlock();}
  }catch(e){}
}
function sgFit(){
  const pg=qs('#page-solo'),st=qs('#sg-stage'),cv=qs('#sg-cv'),pl=qs('#sg-play');if(!pg||!st||!cv)return;
  const availW=pg.clientWidth-28,availH=window.innerHeight-38,dpr=Math.min(2,window.devicePixelRatio||1);
  st.classList.toggle('wv',SG.key==='wave');
  if(SG.key==='wave'){
    const land=window.innerWidth>window.innerHeight,LW=land?availW:availH,LH=land?availH:availW;
    const w=Math.max(260,Math.min(LW,LH*2.2222)),h=w/2.2222;
    st.style.width=w+'px';st.style.height=h+'px';
    if(land){if(pl)pl.style.cssText='display:block';st.style.position='';st.style.left='';st.style.top='';st.style.margin='';st.style.transform='';}
    else{if(pl)pl.style.cssText='display:block;position:relative;width:'+h+'px;height:'+w+'px;margin:0 auto';
      st.style.position='absolute';st.style.left='50%';st.style.top='50%';st.style.margin='0';st.style.transform='translate(-50%,-50%) rotate(90deg)';}
    SG.rot=!land;cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);return;
  }
  if(pl)pl.style.cssText='display:block';st.style.position='';st.style.left='';st.style.top='';st.style.margin='';st.style.transform='';SG.rot=false;
  const w=Math.max(200,Math.min(availW,availH*.5625));
  st.style.width=w+'px';st.style.height=(w/.5625)+'px';cv.width=Math.round(w*dpr);cv.height=Math.round(w/.5625*dpr);
}
function sgLand(on){landscape(on);}
function sgPause(reason){
  if(!SG.running||SG.paused)return;
  SG.paused=true;SG.tx=null;SG.keyDir=0;SG.tapQ=[];SG.hold=0;SG.keyHold=0;
  if(reason==='ready'){setTxt('sg-ov-ico','🚀');setTxt('sg-ov-t','Ready?');setTxt('sg-ov-s','Hold to climb · release to dive');}
  else{setTxt('sg-ov-ico','⏸');setTxt('sg-ov-t','Paused');setTxt('sg-ov-s',reason==='hidden'?'Paused while you were away.':'Take a breather.');}
  const btn=qs('#sg-resume'),ov=qs('#sg-ov');if(btn){btn.disabled=false;btn.style.display='';btn.textContent=reason==='ready'?'▶ Start':'▶ Resume';}
  const q=qs('#sg-ov .gx-quit');if(q)q.style.display='';
  if(ov)ov.style.display='flex';
}
function sgResume(){
  if(!SG.paused||SG.rt)return;haptic('light');const btn=qs('#sg-resume');let n=3;
  if(btn){btn.disabled=true;btn.textContent='Starting in '+n+'…';}
  SG.rt=setInterval(()=>{n--;if(n>0){if(btn)btn.textContent='Starting in '+n+'…';return;}
    clearInterval(SG.rt);SG.rt=0;const ov=qs('#sg-ov');if(ov)ov.style.display='none';SG.paused=false;SG.last=performance.now();SG.acc=0;
  },1000);
}
function sgKey(e){
  const k=e.key,dn=e.type==='keydown';
  if(SG.key==='dojo'){if(!dn||e.repeat)return;if(k==='ArrowLeft'||k==='a'||k==='A')SG_GAMES.dojo.pointer(0);else if(k==='ArrowRight'||k==='d'||k==='D')SG_GAMES.dojo.pointer(1);}
  else if(SG.key==='wave'){if(k===' '||k==='w'||k==='W'||k==='ArrowUp'||k==='ArrowRight'||k==='d'||k==='D'){e.preventDefault();SG.keyHold=dn?1:0;}}
}
function stopSoloGame(){
  SG.running=false;if(SG.raf)cancelAnimationFrame(SG.raf);SG.raf=0;
  if(SG.rt){clearInterval(SG.rt);SG.rt=0;}
  SG.paused=false;landscape(false);
  window.removeEventListener('keydown',sgKey);window.removeEventListener('keyup',sgKey);
  window.removeEventListener('resize',sgFit);window.removeEventListener('orientationchange',sgFit);document.removeEventListener('visibilitychange',sgVis);
  const cv=qs('#sg-cv');if(cv)cv.onpointerdown=cv.onpointerup=cv.onpointercancel=cv.onpointerleave=cv.oncontextmenu=null;
  SG.cv2=null;
}
function sgVis(){if(document.hidden)sgPause('hidden');}
function startKarateKiddo(m){SG.key='dojo';SG.match=m;startSoloLobby(m);}
function startSpaceWaves(m){SG.key='wave';SG.match=m;startSoloLobby(m);}
function startSoloLobby(m){
  tmaShow('page-solo');sgShow('lobby');
  const g=SG_GAMES[SG.key];
  setTxt('sg-ico',g.icon);setTxt('sg-title',g.title);setTxt('sg-desc',g.desc);setTxt('sg-r-statl',g.statl);
  const how=qs('#sg-how');if(how)how.innerHTML=g.how.split('<br>').map(line=>{const m=line.match(/^(\S+)\s+([\s\S]*)$/);return '<div class="gx-step"><span class="gi">'+(m?m[1]:'•')+'</span><p>'+(m?m[2]:line)+'</p></div>';}).join('');
  const banner=qs('#sg-banner');if(banner)banner.dataset.g=SG.key;
  tmaMatchStats(m,'sg-left','sg-max','sg-goal');setTxt('sg-msg','Same seeded course for both players. Your score is verified before settlement.');
  const off=qs('#sg-off');if(off)off.style.display='none';
  const btn=qs('#sg-play-btn');if(btn){btn.disabled=false;btn.textContent='Start '+g.title;}
}
function sgStartGame(){if(!SG.match||!SG_GAMES[SG.key])return;sgBegin();}
window.sgStartGame=sgStartGame;
function sgBegin(){
  const g=SG_GAMES[SG.key];
  SG.events=[];SG.parts=[];SG.pops=[];SG.deb=[];SG.banner=null;SG.shake=0;SG.flash=0;SG.acc=0;SG.finished=null;
  SG.paused=false;SG.tx=null;SG.keyDir=0;SG.lastDir=0;SG.endT=0;SG.tapQ=[];SG.hold=0;SG.keyHold=0;
  SG.eng=new (g.Engine())(Number(SG.match.seed),SG.events);SG.petals=[];
  for(let i=0;i<22;i++)SG.petals.push({x:Math.random()*360,y:Math.random()*640,v:.5+Math.random()*.8,s:2+Math.random()*2});
  g.init();setTxt('sg-l1',g.labels[0]);setTxt('sg-l2',g.labels[1]);setTxt('sg-l3',g.labels[2]);setTxt('sg-bico',g.barIco);
  sgShow('play');sgLand(SG.key==='wave');sgFit();
  const cv=qs('#sg-cv');
  if(SG.key==='dojo')cv.onpointerdown=e=>{e.preventDefault();g.pointer((e.clientX-cv.getBoundingClientRect().left)/cv.getBoundingClientRect().width<.5?0:1);};
  else{
    cv.onpointerdown=e=>{e.preventDefault();SG.hold=1;try{cv.setPointerCapture(e.pointerId);}catch(x){}};
    cv.onpointerup=cv.onpointercancel=cv.onpointerleave=()=>{SG.hold=0;};cv.oncontextmenu=e=>e.preventDefault();cv.style.touchAction='none';
  }
  window.addEventListener('keydown',sgKey);window.addEventListener('keyup',sgKey);window.addEventListener('resize',sgFit);
  window.addEventListener('orientationchange',sgFit);document.addEventListener('visibilitychange',sgVis);
  const ov=qs('#sg-ov');if(ov)ov.style.display='none';
  SG.running=true;SG.last=performance.now();SG.raf=requestAnimationFrame(sgLoop);haptic('success');
  if(SG.key==='wave'){g.draw(cv,SG.eng);sgPause('ready');}
}
function sgLoop(now){
  if(!SG.running)return;
  const e=SG.eng,g=SG_GAMES[SG.key];
  if(SG.paused){SG.last=now;SG.raf=requestAnimationFrame(sgLoop);return;}
  SG.acc+=Math.min(100,now-SG.last);SG.last=now;let n=0;
  while(SG.acc>=1000/60&&n<5&&!e.over){SG.acc-=1000/60;n++;g.before(e);e.step();if(g.fx)g.fx(e);}
  const cv=qs('#sg-cv');g.draw(cv,e);
  const hud=g.hud(e);setTxt('sg-h1',hud[0]);setTxt('sg-h2',hud[1]);setTxt('sg-h3',hud[2]);
  const bar=qs('#sg-bar'),v=Math.max(0,Math.min(100,g.bar(e)));if(bar){bar.style.width=v+'%';bar.style.background=g.barColor(v);}
  setTxt('sg-barv',String(Math.round(v)));
  if(e.over){if(!SG.endT)SG.endT=34;if(--SG.endT<=0){sgStopForSubmit();submitReplay(SG.events);return;}}
  SG.raf=requestAnimationFrame(sgLoop);
}
function sgStopForSubmit(){SG.running=false;if(SG.raf)cancelAnimationFrame(SG.raf);SG.raf=0;stopSoloGame();}
function sgQuitRun(){if(!SG.eng)return;SG.eng.over=true;SG.eng.reason='done';sgStopForSubmit();submitReplay(SG.events);}
window.sgQuitRun=sgQuitRun;window.sgPause=sgPause;window.sgResume=sgResume;

/* ─────────────────── Versus 2048: original tile board, server referee ─────────────────── */
const VS={att:null,inflight:false,queued:null,endAt:0,raf:0,timer:null,match:null,done:false};
function vsRender(){
  const a=VS.att;if(!a)return;
  const board=qs('#vs-board');if(!board)return;
  board.innerHTML=a.board.map(v=>'<div class="vs-c'+(v?' t'+(v>2048?'big':v):'')+'">'+(v||'')+'</div>').join('');
  setTxt('vs-score',a.score);
  VS.endAt=performance.now()+a.time_left_ms;vsTickDraw();
}
function vsTickDraw(){
  if(!VS.att)return;
  const ms=Math.max(0,VS.endAt-performance.now()),left=Math.ceil(ms/1000);
  setTxt('vs-time',Math.floor(left/60)+':'+String(left%60).padStart(2,'0'));
  const lim=Math.max(1,Number(VS.att.time_limit||120))*1000,bar=qs('#vs-tbar'),box=qs('#vs-tbox');
  if(bar)bar.style.width=Math.min(100,ms/lim*100)+'%';
  if(box)box.classList.toggle('warn',left<=10&&left>0);
  return left;
}
function vsStartTick(){if(VS.timer)clearInterval(VS.timer);VS.timer=setInterval(()=>{if(vsTickDraw()<=0)vsEnd(true);},250);}
function vsStopTick(){if(VS.timer)clearInterval(VS.timer);VS.timer=null;}
async function startVersus2048(m){
  VS.match=m;VS.done=false;VS.att=null;VS.inflight=false;VS.queued=null;
  tmaShow('page-versus');
  const page=qs('#page-versus');if(page){page.querySelectorAll('.vx-lobby,#vs-lobby').forEach(e=>e.style.display='none');}
  const play=qs('#vs-play');if(play)play.style.display='block';
  setTxt('vs-opp','⚔️ 1v1 · '+short(m.players.find(p=>p.wallet!==me58())?.wallet||'Opponent'));
  setTxt('vs-prize2',(m.stake*1.8).toFixed(3)+' SOL');
  try{
    const r=await api({action:'2048-start',code:m.code,wallet:me58(),signature:await sign('2048-start')});
    VS.att=r.attempt;vsRender();vsStartTick();wire2048();
  }catch(e){toast(e.message);tmaHide();await refresh();}
}
function wire2048(){
  const board=qs('#vs-board');if(!board)return;
  let sx=0,sy=0;
  board.onpointerdown=e=>{sx=e.clientX;sy=e.clientY;try{board.setPointerCapture(e.pointerId);}catch(x){}};
  board.onpointerup=e=>{
    const dx=e.clientX-sx,dy=e.clientY-sy;
    if(Math.max(Math.abs(dx),Math.abs(dy))<24)return;
    vsMove(Math.abs(dx)>Math.abs(dy)?(dx<0?'L':'R'):(dy<0?'U':'D'));
  };
  window.addEventListener('keydown',vsKeys);
}
function vsKeys(e){
  const map={ArrowUp:'U',ArrowDown:'D',ArrowLeft:'L',ArrowRight:'R'};
  if(map[e.key]&&qs('#tma-game-root')&&!qs('#tma-game-root').hidden){e.preventDefault();vsMove(map[e.key]);}
}
async function vsMove(dir){
  if(VS.done||!VS.att||VS.att.status!=='playing')return;
  if(VS.inflight){VS.queued=dir;return;}
  VS.inflight=true;
  try{
    const seq=Number(VS.att.moves||0);
    const action='2048-move:'+seq+':'+dir;
    const {signature}=await prov().signMessage(new TextEncoder().encode('duel:'+VS.match.code+':'+action),'utf8');
    const encoded=btoa(String.fromCharCode(...signature));
    const r=await api({action:'2048-move',code:VS.match.code,wallet:me58(),dir,seq,signature:encoded});
    if(r.attempt){VS.att=r.attempt;vsRender();}
    if(r.finished||VS.att.status==='finished'){vsFinishScreen();return;}
    if(r.valid)haptic('light');
  }catch(e){if(!/too fast/i.test(e.message))toast(e.message);}
  finally{VS.inflight=false;if(VS.queued&&!VS.done){const q=VS.queued;VS.queued=null;vsMove(q);}}
}
window.vsMove=vsMove;
async function vsEnd(fromTimer=false){
  if(VS.done||!VS.att)return;
  if(!fromTimer&&!confirm('End your run now? Your current score will be locked in.'))return;
  VS.done=true;vsStopTick();window.removeEventListener('keydown',vsKeys);
  try{const r=await api({action:'2048-finish',code:VS.match.code,wallet:me58(),reason:fromTimer?'time':'manual',signature:await sign('2048-finish')});}
  catch(e){toast(e.message);}
  vsFinishScreen();
}
window.vsEnd=vsEnd;
function vsFinishScreen(){
  VS.done=true;vsStopTick();window.removeEventListener('keydown',vsKeys);
  tmaHide();refresh();
}
function stopVersus2048(){VS.done=true;vsStopTick();window.removeEventListener('keydown',vsKeys);const b=qs('#vs-board');if(b)b.onpointerdown=b.onpointerup=null;}
})();
