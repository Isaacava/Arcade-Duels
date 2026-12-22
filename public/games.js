// Deterministic 60 Hz simulations shared by browser and server.
// Every game accepts timestamped input events; the server replays them to verify scores.
(function(root){
'use strict';
const MAX_INPUTS=1500,DRIFT_FRAMES=3600;
const mulberry=seed=>()=>{let s=seed|0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
const rngFor=seed=>{let x=(seed>>>0)||1;return()=>{x^=x<<13;x>>>=0;x^=x>>>17;x^=x<<5;x>>>=0;return x>>>0;};};
const G={N:DRIFT_FRAMES,MAX_INPUTS};
const driftRandom=seed=>()=>{let s=seed|0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
G.drift={maxFrames:DRIFT_FRAMES,maxAction:1,
 init(seed){const r=driftRandom(seed),CX=[],Y=[];let cx=0,y=0,side=1,bend=60+r()*80;for(let t=0;t<DRIFT_FRAMES+2;t++){CX.push(cx);Y.push(y);const v=2+t*.0008;cx+=side*v;y+=v;if(y>=bend){side=-side;bend+=60+r()*80;}}return{CX,Y,x:0,d:1,t:0,dead:false,score:0};},
 step(s,c){if(c>=0)s.d=c?-1:1;s.x+=s.d*(2+s.t*.0008);s.t++;if(Math.abs(s.x-s.CX[s.t])>24)s.dead=true;s.score=Math.floor(s.Y[s.t]);}
};
// Earth Defenders: steer the ship and fire at seeded waves of incoming asteroids.
// Actions: 0 idle, 1 left, 2 right, 3 fire, 4 left+fire, 5 right+fire.
G.defenders={maxFrames:7200,maxAction:5,
 init(seed){return{rng:rngFor(seed),t:0,dead:false,score:0,earth:100,px:180,dir:0,fire:0,cool:0,spawn:25,rocks:[],bullets:[],wave:1};},
 step(s,c){if(c>=0){const map=[[0,0],[-1,0],[1,0],[0,1],[-1,1],[1,1]][c];s.dir=map[0];s.fire=map[1];}
  s.px=Math.max(14,Math.min(376,s.px+s.dir*3.2));if(s.cool>0)s.cool--;if(s.fire&&s.cool===0){s.bullets.push({x:s.px,y:690});s.cool=9;}
  if(--s.spawn<=0){const z=s.rng();s.rocks.push({x:20+z%350,y:-20,r:10+(s.rng()%8),hp:1+(s.wave>2&&s.rng()%4===0?1:0),vy:1.8+(s.rng()%100)/45,pts:10+(s.wave-1)*5});s.spawn=Math.max(15,52-s.wave*3);}
  for(const b of s.bullets)b.y-=10;s.bullets=s.bullets.filter(b=>b.y>-15);
  for(const a of s.rocks)a.y+=a.vy;
  for(const b of s.bullets)for(const a of s.rocks)if(a.hp>0&&Math.abs(a.x-b.x)<a.r+4&&Math.abs(a.y-b.y)<a.r+8){a.hp--;b.y=-50;if(a.hp<=0)s.score+=a.pts;break;}
  s.rocks=s.rocks.filter(a=>{if(a.hp<=0)return false;if(a.y>730){s.earth-=Math.max(5,a.r|0);return false;}if(Math.abs(a.x-s.px)<a.r+10&&a.y>675){s.earth-=10;return false;}return true;});
  s.wave=1+Math.floor(s.t/900);s.t++;if(s.earth<=0||s.t>=s.maxFrames)s.dead=true;
 }
};
// Karate Kiddo: hit the block from its safe side; avoid the stick on the opposite side.
G.dojo={maxFrames:5400,maxAction:1,
 init(seed){const r=rngFor(seed);let n=0,last=0;const next=()=>{const roll=r()%100;let stick=0;if(n>=5&&roll<(last?32:43))stick=1+r()%2;last=stick?1:0;const type=n>=12&&r()%100<15?1+r()%3:0;n++;return{stick,type,hits:type===3?3:type===0?1:2};};const segs=[];for(let i=0;i<10;i++)segs.push(i<3?{stick:0,type:0,hits:1}:next());return{rng:r,next,t:0,dead:false,score:0,punches:0,energy:6000,side:0,segs,dbl:0};},
 step(s,c){if(c>=0&&!s.dead){s.side=c;const q=s.segs[0];if((q.stick===1&&c===0)||(q.stick===2&&c===1)){s.dead=true;}else{q.hits--;if(q.hits<=0){const mult=q.type===2?2:q.type===3?3:1;s.score+=10*mult*(s.dbl>0?2:1);s.punches++;if(q.type===1)s.energy=Math.min(10000,s.energy+1800);if(q.type===2)s.dbl=600;if(q.type===3)s.energy=10000;s.segs.shift();s.segs.push(s.next());}else s.score+=2;}}
  if(s.dbl>0)s.dbl--;s.energy-=1;s.t++;if(s.energy<=0||s.t>=s.maxFrames)s.dead=true;
 }
};
// Neon Waves: hold to climb and release to dive through a seeded corridor.
G.wave={maxFrames:10800,maxAction:1,
 init(seed){const r=rngFor(seed),centres=[];let centre=150,target=150,remain=0;for(let i=0;i<10802;i++){if(remain<=0){remain=24+r()%32;target=Math.max(82,Math.min(220,centre+(r()%121)-60));}centre+=(target-centre)/remain;remain--;centres.push(centre);}return{centres,t:0,y:150,hold:0,dead:false,score:0};},
 step(s,c){if(c>=0)s.hold=c;s.y+=s.hold?-2.9:2.9;const width=Math.max(70,132-s.t*.004),centre=s.centres[s.t];if(Math.abs(s.y-centre)>width/2)s.dead=true;s.t++;s.score=s.t;}
};
// 2048 duel: same seeded opening board and deterministic tile spawns for both players.
const B={
 spawn(board,next){const empty=[];for(let i=0;i<16;i++)if(!board[i])empty.push(i);if(empty.length)board[empty[next()%empty.length]]=next()%10===0?4:2;return board;},
 slide(board,dir){const out=board.slice();let gain=0;for(let line=0;line<4;line++){const idx=[];for(let j=0;j<4;j++)idx.push(dir===0?line*4+j:dir===1?line*4+3-j:dir===2?j*4+line:(3-j)*4+line);const vals=idx.map(i=>board[i]).filter(Boolean),merged=[];for(let j=0;j<vals.length;j++){if(j+1<vals.length&&vals[j]===vals[j+1]){const v=vals[j]*2;merged.push(v);gain+=v;j++;}else merged.push(vals[j]);}while(merged.length<4)merged.push(0);idx.forEach((i,j)=>out[i]=merged[j]);}return{board:out,gain,changed:out.some((v,i)=>v!==board[i])};},
 hasMoves(b){if(b.some(v=>!v))return true;for(let r=0;r<4;r++)for(let c=0;c<4;c++){const v=b[r*4+c];if((c<3&&b[r*4+c+1]===v)||(r<3&&b[(r+1)*4+c]===v))return true;}return false;}
};
G['2048']={maxFrames:3600,maxAction:3,
 init(seed){const next=rngFor(seed),board=Array(16).fill(0);B.spawn(board,next);B.spawn(board,next);return{next,board,t:0,dead:false,score:0,moves:0,maxTile:Math.max(...board)};},
 step(s,c){if(c>=0){const moved=B.slide(s.board,c);if(moved.changed){s.board=B.spawn(moved.board,s.next);s.score+=moved.gain;s.moves++;s.maxTile=Math.max(...s.board);if(!B.hasMoves(s.board))s.dead=true;}}s.t++;if(s.t>=3600)s.dead=true;}
};
const bounds={drift:1,defenders:5,dojo:1,wave:1,'2048':3};
G.run=(game,seed,inputs)=>{const def=G[game];if(!def||!Array.isArray(inputs)||inputs.length>MAX_INPUTS)return 0;let last=-9;for(const e of inputs){if(!Array.isArray(e)||e.length!==2||!Number.isInteger(e[0])||!Number.isInteger(e[1])||e[0]<0||e[0]>=def.maxFrames||e[1]<0||e[1]>bounds[game]||e[0]-last<3)return 0;last=e[0];}const s=def.init(seed);let i=0;for(let t=0;t<def.maxFrames&&!s.dead;t++){let c=-1;if(i<inputs.length&&inputs[i][0]===t)c=inputs[i++][1];def.step(s,c);}return Number.isFinite(s.score)?Math.floor(s.score):0;};
root.G=G;if(typeof module!=='undefined')module.exports=G;
})(typeof window!=='undefined'?window:globalThis);
