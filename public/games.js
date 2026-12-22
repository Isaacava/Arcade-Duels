// Shared deterministic engines: Drift Boss remains native to Arcade Duels;
// Earth Defenders, Karate Kiddo and Neon Waves mirror the Telegram Mini App engines.
(function(root){
'use strict';
const N=3600;
const R=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
const DF=typeof module!=='undefined'?require('./defenders-engine.js'):root.DFEngine;
const Dojo=typeof module!=='undefined'?require('./dojo-engine.js'):root.DojoEngine;
const Wave=typeof module!=='undefined'?require('./wave-engine.js'):root.WaveEngine;
const G={N,MAX_INPUTS:10000};
G.drift={
 maxFrames:N,maxAction:1,minGap:3,
 init(seed){const r=R(seed),CX=[],Y=[];let cx=0,y=0,sl=1,nb=60+r()*80;
  for(let t=0;t<N+200;t++){CX.push(cx);Y.push(y);const v=2+t*.0008;cx+=sl*v;y+=v;if(y>=nb){sl=-sl;nb+=60+r()*80;}}
  return{CX,Y,x:0,d:1,t:0,dead:0,score:0};},
 step(s,c){if(c>=0)s.d=c?-1:1;s.x+=s.d*(2+s.t*.0008);s.t++;if(Math.abs(s.x-s.CX[s.t])>24)s.dead=1;s.score=Math.floor(s.Y[s.t]);}
};
// Earth Defenders uses the original shooter simulation, its source frame events
// are [frame, direction(-1/0/1), fire(1)]. Browser inputs encode direction 0/1/2.
G.defenders={
 maxFrames:DF.MAX_FRAMES,maxAction:2,minGap:0,
 init(seed){const events=[[0,0,1]],engine=new DF(seed,events);return{engine,events,lastDir:0,t:0,dead:false,score:0};},
 step(s,c){if(c>=0){const dir=c-1;if(dir!==s.lastDir){s.events.push([s.t,dir,1]);s.lastDir=dir;}}
  s.engine.step();s.t=s.engine.frame;s.dead=s.engine.over;s.score=s.engine.score;}
};
// Karate Kiddo uses the exact original DojoEngine and tap-side event model.
G.dojo={
 maxFrames:Dojo.MAX_FRAMES,maxAction:1,minGap:5,
 init(seed){const events=[],engine=new Dojo(seed,events);return{engine,events,t:0,dead:false,score:0};},
 step(s,c){if(c>=0)s.events.push([s.t,c]);s.engine.step();s.t=s.engine.frame;s.dead=s.engine.over;s.score=s.engine.score;}
};
// Neon / Space Waves uses the original endless WaveEngine and hold/release mechanics.
G.wave={
 maxFrames:Wave.MAX_FRAMES,maxAction:1,minGap:3,
 init(seed){const events=[],engine=new Wave(seed,events);return{engine,events,t:0,dead:false,score:0};},
 step(s,c){if(c>=0)s.events.push([s.t,c]);s.engine.step();s.t=s.engine.frame;s.dead=s.engine.over;s.score=s.engine.score;}
};
// 2048 is intentionally not simulated in this file: its board and score are
// server-authoritative, using the original Versus 2048 move/spawn rules.
G.run=(game,seed,inputs)=>{
 const def=G[game];
 if(!def||typeof def.init!=='function'||!Array.isArray(inputs)||inputs.length>G.MAX_INPUTS)return 0;
 let last=-1;
 for(const event of inputs){
  if(!Array.isArray(event)||event.length!==2||!Number.isInteger(event[0])||!Number.isInteger(event[1])||
   event[0]<0||event[0]>=def.maxFrames||event[1]<0||event[1]>def.maxAction||event[0]<last||
   (last>=0&&event[0]-last<(def.minGap||0)))return 0;
  last=event[0];
 }
 const s=def.init(seed);let i=0;
 for(let t=0;t<def.maxFrames&&!s.dead;t++){
  let c=-1;
  while(i<inputs.length&&inputs[i][0]===t)c=inputs[i++][1];
  def.step(s,c);
 }
 return Number.isFinite(s.score)?Math.floor(s.score):0;
};
root.G=G;
if(typeof module!=='undefined')module.exports=G;
})(typeof window!=='undefined'?window:globalThis);
