/* DFEngine — browser copy of the deterministic Earth Defenders simulation.
   MUST stay identical to src/Game/DefendersEngine.php (the server replays every run). */
(function(root){
'use strict';
var W=36000,H=64000,PLAYER_Y=56000,GROUND=60000,MAX_FRAMES=7200,WAVE_FRAMES=900;
var TYPES=[[12,1,10,5,180,12],[20,3,30,10,130,10],[24,3,50,10,150,10],[30,6,70,15,90,8]];

function DFEngine(seed,events){
  this.rng=(seed>>>0)||1;
  this.events=events;this.ei=0;
  this.frame=0;this.over=false;this.score=0;this.kills=0;this.combo=0;this.earth=100;
  this.px=18000;this.dir=0;this.fire=0;this.cd=0;this.rapid=0;this.spread=0;this.shield=0;this.spawnT=30;
  this.rocks=[];this.bullets=[];this.drops=[];
  this.fx=[]; /* render-only events (kills, hits) — never read by the simulation */
}
DFEngine.W=W;DFEngine.H=H;DFEngine.PLAYER_Y=PLAYER_Y;DFEngine.GROUND=GROUND;
DFEngine.MAX_FRAMES=MAX_FRAMES;DFEngine.WAVE_FRAMES=WAVE_FRAMES;

DFEngine.prototype.wave=function(){return 1+Math.floor(this.frame/WAVE_FRAMES);};
DFEngine.prototype.next=function(){
  var x=this.rng;
  x^=(x<<13);x>>>=0;
  x^=(x>>>17);
  x^=(x<<5);x>>>=0;
  this.rng=x;return x;
};
DFEngine.prototype.spawnRock=function(wave){
  var types=[0];
  if(wave>=2)types.push(1);
  if(wave>=3)types.push(2);
  if(wave>=4)types.push(3);
  var t=types[this.next()%types.length];
  var d=TYPES[t],r=d[0];
  var minX=(r+5)*100,maxX=W-(r+5)*100;
  var x=minX+this.next()%(maxX-minX+1);
  var vx=this.next()%201-100;
  var vy=Math.min(600,d[4]+d[5]*wave);
  this.rocks.push({t:t,x:x,y:-r*100,vx:vx,vy:vy,r:r,hp:d[1],mhp:d[1],pts:d[2],dmg:d[3]});
};
DFEngine.prototype.spawnBoss=function(wave){
  var vx=(this.next()%2===0)?60:-60;
  var hp=30+8*wave;
  this.rocks.push({t:4,x:18000,y:-4800,vx:vx,vy:35,r:48,hp:hp,mhp:hp,pts:500+50*wave,dmg:40});
};
DFEngine.prototype.killRock=function(rock,nuke,newRocks){
  this.score+=Math.floor(rock.pts*(10+this.combo)/10);
  this.combo=Math.min(this.combo+1,20);
  this.kills++;
  this.fx.push({k:'boom',x:rock.x,y:rock.y,r:rock.r});
  if(nuke)return;
  if(rock.t===2){
    var vy=Math.min(600,180+12*this.wave());
    [-150,150].forEach(function(vx){
      newRocks.push({t:0,x:rock.x,y:rock.y,vx:vx,vy:vy,r:12,hp:1,mhp:1,pts:10,dmg:5});
    });
  }
  if(rock.t===4){
    this.drops.push({k:this.next()%4,x:rock.x,y:rock.y});
  }else if(this.next()%10===0){
    this.drops.push({k:this.next()%4,x:rock.x,y:rock.y});
  }
};
DFEngine.prototype.hitEarth=function(dmg){
  this.fx.push({k:'earth'});
  if(this.shield>0){this.shield=0;return;}
  this.earth-=dmg;this.combo=0;
};
DFEngine.prototype.step=function(){
  if(this.over)return;
  var i,j,n=this.events.length;
  /* 1 inputs */
  while(this.ei<n&&this.events[this.ei][0]<=this.frame){
    this.dir=this.events[this.ei][1];this.fire=this.events[this.ei][2];this.ei++;
  }
  /* 2 waves */
  var wave=this.wave();
  if(this.frame>0&&this.frame%WAVE_FRAMES===0){
    this.score+=50*wave;
    if(wave%5===0)this.spawnBoss(wave);
  }
  /* 3 player */
  this.px+=this.dir*500;
  if(this.px<2000)this.px=2000;
  if(this.px>34000)this.px=34000;
  /* 4 fire */
  if(this.cd>0)this.cd--;
  if(this.fire===1&&this.cd===0){
    var by=PLAYER_Y-2000;
    if(this.spread>0){
      this.bullets.push({x:this.px,y:by,vx:0,vy:-1100,d:false});
      this.bullets.push({x:this.px,y:by,vx:-150,vy:-1090,d:false});
      this.bullets.push({x:this.px,y:by,vx:150,vy:-1090,d:false});
    }else{
      this.bullets.push({x:this.px,y:by,vx:0,vy:-1100,d:false});
    }
    this.cd=this.rapid>0?7:14;
  }
  /* 5 timers */
  if(this.rapid>0)this.rapid--;
  if(this.spread>0)this.spread--;
  /* 6 spawn */
  this.spawnT--;
  if(this.spawnT<=0){
    this.spawnRock(wave);
    this.spawnT=Math.max(20,80-4*wave);
  }
  /* 7 bullets */
  var nb=[];
  for(i=0;i<this.bullets.length;i++){
    var b=this.bullets[i];
    b.x+=b.vx;b.y+=b.vy;
    if(b.y>-2000&&b.x>-2000&&b.x<W+2000)nb.push(b);
  }
  this.bullets=nb;
  /* 8 rocks */
  for(i=0;i<this.rocks.length;i++){
    var r=this.rocks[i];
    r.x+=r.vx;r.y+=r.vy;
    if(r.x-r.r*100<0){r.x=r.r*100;r.vx=-r.vx;}
    if(r.x+r.r*100>W){r.x=W-r.r*100;r.vx=-r.vx;}
  }
  /* 9 bullets vs rocks */
  var newRocks=[];
  for(i=0;i<this.bullets.length;i++){
    var bb=this.bullets[i];
    for(j=0;j<this.rocks.length;j++){
      var rr=this.rocks[j];
      if(rr.hp<=0)continue;
      var dx=bb.x-rr.x,dy=bb.y-rr.y,lim=rr.r*100+300;
      if(dx*dx+dy*dy<=lim*lim){
        bb.d=true;rr.hp--;
        this.fx.push({k:'hit',x:bb.x,y:bb.y});
        if(rr.hp<=0)this.killRock(rr,false,newRocks);
        break;
      }
    }
  }
  this.bullets=this.bullets.filter(function(q){return !q.d;});
  this.rocks=this.rocks.filter(function(q){return q.hp>0;});
  for(i=0;i<newRocks.length;i++)this.rocks.push(newRocks[i]);
  /* 10 rocks vs ground / ship */
  var keep=[];
  for(i=0;i<this.rocks.length;i++){
    var q=this.rocks[i];
    if(q.y+q.r*100>=GROUND){this.hitEarth(q.dmg);continue;}
    var ddx=this.px-q.x,ddy=PLAYER_Y-q.y,l2=q.r*100+1500;
    if(ddx*ddx+ddy*ddy<=l2*l2){this.hitEarth(10);continue;}
    keep.push(q);
  }
  this.rocks=keep;
  /* 11 drops */
  var kd=[];
  for(i=0;i<this.drops.length;i++){
    var d=this.drops[i];
    d.y+=250;
    if(Math.abs(this.px-d.x)<=3000&&Math.abs(PLAYER_Y-d.y)<=3000){
      this.fx.push({k:'pick',t:d.k});
      if(d.k===0)this.rapid=600;
      else if(d.k===1)this.spread=600;
      else if(d.k===2)this.shield=1;
      else{
        var dummy=[];
        for(j=0;j<this.rocks.length;j++){
          var nr=this.rocks[j];
          if(nr.t===4){nr.hp-=10;if(nr.hp<=0)this.killRock(nr,true,dummy);}
          else{nr.hp=0;this.killRock(nr,true,dummy);}
        }
        this.rocks=this.rocks.filter(function(z){return z.hp>0;});
        this.fx.push({k:'nuke'});
      }
      continue;
    }
    if(d.y<=H)kd.push(d);
  }
  this.drops=kd;
  /* 12 end */
  this.frame++;
  if(this.earth<=0){this.earth=0;this.over=true;}
  if(this.frame>=MAX_FRAMES)this.over=true;
};
root.DFEngine=DFEngine;
if(typeof module!=='undefined')module.exports=DFEngine;
})(typeof window!=='undefined'?window:globalThis);
