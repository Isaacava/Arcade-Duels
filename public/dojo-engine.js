/* DojoEngine v2 (Karate Kiddo) — browser mirror of src/Game/SoloDojoEngine.php. Keep identical.
 * Pole of blocks, sticks on either side, timer that every punch refills, ice / 2x / 3x blocks,
 * lamp power-ups (time freeze, god mode, extra time, double score). Event: [frame, side 0=L 1=R]. */
(function(root){'use strict';
var MAX_FRAMES=5400,GOD_FRAMES=300,FREEZE_FRAMES=300,DOUBLE_FRAMES=600,GOD_TICK=5;
function DojoEngine(seed,events){
  this.rng=(seed>>>0)||1;this.events=events;this.ei=0;this.frame=0;this.over=false;this.reason='';
  this.score=0;this.punches=0;this.energy=6000;this.side=0;
  this.god=0;this.freeze=0;this.dbl=0;this.godTick=0;
  this.genN=0;this.lastStick=0;this.segs=[];this.fx=[];
  for(var i=0;i<10;i++)this.segs.push(i<3?{t:0,s:0,l:0,h:1}:this.gen());
}
DojoEngine.MAX_FRAMES=MAX_FRAMES;DojoEngine.GOD_FRAMES=GOD_FRAMES;DojoEngine.FREEZE_FRAMES=FREEZE_FRAMES;DojoEngine.DOUBLE_FRAMES=DOUBLE_FRAMES;
DojoEngine.prototype.level=function(){return 1+Math.floor(this.punches/25);};
DojoEngine.prototype.stat=function(){return this.punches;};
DojoEngine.prototype.next=function(){var x=this.rng;x^=(x<<13);x>>>=0;x^=(x>>>17);x^=(x<<5);x>>>=0;this.rng=x;return x;};
/* t: 0 plain, 1 ice, 2 x2, 3 x3 | s: 0 none, 1 stick left, 2 stick right | l: lamp 0 none, 1 freeze, 2 god, 3 extra time, 4 double | h: punches left */
DojoEngine.prototype.gen=function(){
  var n=this.genN++,t=0,s=0,l=0,r=this.next()%100;
  if(n>=12&&r<14)t=1+this.next()%3;
  if(t===0){
    var pr=this.lastStick!==0?35:45;
    if(this.next()%100<pr)s=1+this.next()%2;
  }
  if(t===0&&s===0&&n>=8){if(this.next()%100<7)l=1+this.next()%4;}
  this.lastStick=s!==0?1:0;
  return {t:t,s:s,l:l,h:(t===0?1:(t===3?3:2))};
};
DojoEngine.prototype.doPunch=function(side){
  this.side=side;
  var seg=this.segs[0];
  this.fx.push({k:'punch',side:side});
  seg.h--;
  if(seg.h>0){this.energy=Math.min(10000,this.energy+150);this.fx.push({k:'hit',t:seg.t,side:side});return;}
  this.energy=Math.min(10000,this.energy+300);
  var pts=seg.t===0?10:(seg.t===1?10:(seg.t===2?20:30)),m=this.dbl>0?2:1;
  this.score+=pts*m;this.punches++;
  this.fx.push({k:'break',t:seg.t,side:side,pts:pts*m,l:seg.l});
  if(seg.l===1){this.freeze=FREEZE_FRAMES;this.fx.push({k:'lamp',l:1});}
  else if(seg.l===2){this.god=GOD_FRAMES;this.godTick=0;this.fx.push({k:'lamp',l:2});}
  else if(seg.l===3){this.energy=10000;this.fx.push({k:'lamp',l:3});}
  else if(seg.l===4){this.dbl=DOUBLE_FRAMES;this.fx.push({k:'lamp',l:4});}
  this.segs.shift();this.segs.push(this.gen());
  var nb=this.segs[0];
  if(this.god<=0&&((nb.s===1&&side===0)||(nb.s===2&&side===1))){this.over=true;this.reason='hit';this.fx.push({k:'hurt'});}
};
DojoEngine.prototype.step=function(){
  if(this.over)return;
  var n=this.events.length;
  while(this.ei<n&&this.events[this.ei][0]<=this.frame){
    var sd=this.events[this.ei][1];this.ei++;
    if(this.god>0)continue;
    this.doPunch(sd);
    if(this.over)break;
  }
  if(!this.over&&this.god>0){
    if(this.godTick<=0){
      var s1=this.segs[1],sd2;
      if(s1.s===1)sd2=1;else if(s1.s===2)sd2=0;else sd2=1-this.side;
      this.doPunch(sd2);this.godTick=GOD_TICK;
    }else this.godTick--;
    this.god--;
    if(this.god<=0){var b=this.segs[0];if(b.s===1)this.side=1;else if(b.s===2)this.side=0;this.fx.push({k:'godEnd'});}
  }
  if(!this.over){
    if(this.dbl>0)this.dbl--;
    if(this.god>0){/* no drain during god mode */}
    else if(this.freeze>0)this.freeze--;
    else{
      this.energy-=8+Math.min(50,Math.floor(this.punches/6));
      if(this.energy<=0){this.energy=0;this.over=true;this.reason='time';}
    }
  }
  this.frame++;
  if(!this.over&&this.frame>=MAX_FRAMES){this.over=true;this.reason='done';}
};
root.DojoEngine=DojoEngine;if(typeof module!=='undefined')module.exports=DojoEngine;
})(typeof window!=='undefined'?window:globalThis);
