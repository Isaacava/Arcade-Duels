/* WaveEngine v3 — ENDLESS (Space/Neon Waves, side-scroller) — browser mirror of src/Game/SoloWaveEngine.php. Keep IDENTICAL.
 * Hold = climb at 45°, release = dive at 45°. Flat floors/ceilings/45° slopes are slid along; vertical walls, spikes,
 * saws and blocks kill. Integer-only. Event: [frame, hold 0|1]. 1 px = 16 u, 1 m = 640 u. Terrain is stored in px. */
(function(root){'use strict';
var U=16,PXM=640,MAX_FRAMES=18000,GEM_PTS=10,R6=96;
var OCT=[[92,38],[38,92],[-38,92],[-92,38],[-92,-38],[-38,-92],[38,-92],[92,-38]];
function td(a,b){return (a/b)|0;}
function WaveEngine(seed,events){
  this.rng=(seed>>>0)||1;this.events=events;this.ei=0;this.frame=0;this.over=false;this.reason='';
  this.score=0;this.dist=0;this.y=270*U-R6;this.hold=0;this.gems=0;this.fx=[];
  this.F=[[-400,270],[-300,270]];this.C=[[-400,70],[-300,70]];this.hz=[];this.bx=-300;this.fy=270;this.cy=70;this.n=0;
  while(this.bx<1200)this.chunk();
}
WaveEngine.U=U;WaveEngine.PXM=PXM;WaveEngine.MAX_FRAMES=MAX_FRAMES;
WaveEngine.prototype.stat=function(){return td(this.dist,PXM);};
WaveEngine.prototype.level=function(){return 1+td(td(this.dist,PXM),25);};
WaveEngine.speed=function(dist){return 51+Math.min(29,td(dist,6000));};
WaveEngine.gapAt=function(n){var g=200-3*Math.max(0,n-3);return g<130?130:g;};
/* vertical position (u) of a (possibly moving) saw at a frame */
WaveEngine.sawY=function(o,frame){if(!o.amp)return o.cy;var per=o.per,p=(frame+o.off)%per,h=td(per,2),t=p<h?p:per-p;return o.cy+td(o.amp*(2*t-h),h);};
WaveEngine.prototype.next=function(){var x=this.rng;x^=(x<<13);x>>>=0;x^=(x>>>17);x^=(x<<5);x>>>=0;this.rng=x;return x;};
/* terrain height (u) of polyline A (points in px) at world x (u) */
WaveEngine.ay=function(A,xu){
  var n=A.length,i=0;while(i<n-2&&A[i+1][0]*U<=xu)i++;
  var p=A[i],q=A[i+1];if(q[0]===p[0])return q[1]*U;
  var dx=q[0]-p[0],t=xu-p[0]*U;if(t<0)t=0;if(t>dx*U)t=dx*U;
  return p[1]*U+td((q[1]-p[1])*t,dx);
};
WaveEngine.prototype.sp=function(x,ax,ay,nx,ny,w,h){
  var tx=-ny,ty=nx,A=[ax*U-tx*w*8,ay*U-ty*w*8],B=[ax*U+tx*w*8,ay*U+ty*w*8],T=[ax*U+nx*h*U,ay*U+ny*h*U];
  var gx=td(A[0]+B[0]+T[0],3),gy=td(A[1]+B[1]+T[1],3),V=[A,B,T],S=[],i;
  for(i=0;i<3;i++)S.push([gx+td((V[i][0]-gx)*23,32),gy+td((V[i][1]-gy)*23,32)]);
  this.hz.push({k:'sp',x0:x,V:V,S:S});
};
WaveEngine.prototype.row=function(x,a0,y,n,d,w,h){for(var j=0;j<n;j++)this.sp(x,x+a0+j*w+td(w,2),y,0,d,w,h);};
WaveEngine.prototype.poly=function(x,P){this.hz.push({k:'pl',x0:x,p:P.map(function(q){return[q[0]*U,q[1]*U];})});};
WaveEngine.prototype.saw=function(x,cx,cy,r,amp,per,off){this.hz.push({k:'sw',x0:x,cx:cx*U,cy:cy*U,r:r*U,amp:(amp||0)*U,per:per||2,off:off||0});};
WaveEngine.prototype.star=function(x,cx,cy){this.hz.push({k:'st',x0:x,cx:cx*U,cy:cy*U,got:0});};
function oct(cx,cy,r){var o=[],i;for(i=0;i<8;i++)o.push([cx+td(OCT[i][0]*r*108,10000),cy+td(OCT[i][1]*r*108,10000)]);return o;}
function rect45(cx,cy,L,T,s){var o=[[-1,-1],[1,-1],[1,1],[-1,1]],i,lx,ly,r=[];
  for(i=0;i<4;i++){lx=o[i][0]*td(L,2);ly=o[i][1]*td(T,2);r.push([cx+td((lx-s*ly)*707,1000),cy+td((s*lx+ly)*707,1000)]);}return r;}
WaveEngine.prototype.chunk=function(){
  var x=this.bx,fy=this.fy,cy=this.cy,gp=fy-cy,d=td(this.n,4),F=this.F,C=this.C,len=560,dy=0,i,a,sg,cx,t,pool,K,hs,sx,gx,gh,pw,mg,tv,sc,amp,per,oy,by,dd;
  function f(p,q){F.push([x+p,fy+q]);}function ce(p,q){C.push([x+p,cy+q]);}
  if(this.n<2){t=-1;}
  else{pool=[1,2,3,4,5,6,7];if(d<2)pool.push(0,0);if(d>=1)pool.push(8);if(d>=2)pool.push(9);if(d>=3)pool.push(10);if(d>=5){pool.push(8,9,10);}
    t=pool[this.next()%pool.length];if(t===7&&gp<170)t=1;}
  if(t===0){len=520;
    if(this.next()%2===0){this.row(x,140,fy,3,-1,26,26);}
    else{this.row(x,60,cy,14,1,16,12);this.row(x,300,fy,9,-1,16,12);}}
  else if(t===1){a=Math.min(80,gp-90);len=100+4*a+180;f(100,0);f(100+a,-a);f(100+2*a,0);f(100+3*a,-a);f(100+4*a,0);this.row(x,100+4*a+30,fy,4,-1,20,20);
    if(this.n>4&&gp-a-44>=40){this.saw(x,x+100+a,fy-a-22,22,0,0,0);this.saw(x,x+100+3*a,fy-a-22,22,0,0,0);}}
  else if(t===2){len=760;f(100,0);f(170,-70);f(270,30);f(370,-70);f(470,30);f(500,0);
    ce(220,0);ce(290,70);ce(390,-30);ce(490,70);ce(560,0);}
  else if(t===3){len=760;f(80,0);f(80,34);f(150,34);f(150,0);oy=cy+115;by=fy-115;
    this.poly(x,oct(x+330,oy,42));this.poly(x,[[x+315,oy],[x+345,oy],[x+345,fy+2],[x+315,fy+2]]);
    this.poly(x,oct(x+560,by,42));this.poly(x,[[x+545,cy-2],[x+575,cy-2],[x+575,by],[x+545,by]]);}
  else if(t===4){len=780;cx=390;dd=gp-266;a=-dd;ce(70,0);ce(70+a,dd);ce(len-70-a,dd);ce(len-70,0);
    this.poly(x,[[x+cx-100,fy-142],[x+cx+100,fy-142],[x+cx+100,fy-110],[x+cx-100,fy-110]]);
    this.poly(x,[[x+cx-30,fy-110],[x+cx+30,fy-110],[x+cx+30,fy],[x+cx-30,fy]]);
    this.row(x,cx-100,fy-142,6,-1,33,34);
    this.sp(x,x+cx-100,fy-126,-1,0,32,16);this.sp(x,x+cx+100,fy-126,1,0,32,16);
    for(i=0;i<3;i++){this.sp(x,x+cx-30,fy-95+i*30,-1,0,30,16);this.sp(x,x+cx+30,fy-95+i*30,1,0,30,16);}}
  else if(t===5){
    sg=this.fy>300?-1:(this.fy<230?1:(this.next()%2===0?1:-1));dy=sg*(70+this.next()%70);a=dy<0?-dy:dy;
    len=60+a+340;f(60,0);f(60+a,dy);ce(60,0);ce(60+a,dy);
    this.row(x,60+a+30,fy+dy,10,-1,16,12);this.row(x,60+a+30,cy+dy,10,1,16,12);}
  else if(t===6){len=640;f(60,0);f(90,30);f(210,30);f(240,0);f(330,0);f(360,30);f(480,30);f(510,0);
    this.saw(x,x+285,fy-24,22,0,0,0);this.row(x,120,fy+30,3,-1,26,24);this.row(x,375,fy+30,3,-1,26,24);
    this.star(x,x+150,fy-90);this.star(x,x+300,fy-140);this.star(x,x+440,fy-90);}
  else if(t===7){len=640;this.poly(x,rect45(x+200,fy-100,130,32,1));this.poly(x,rect45(x+420,fy-105,130,32,-1));
    this.row(x,300,fy,2,-1,28,28);this.row(x,80,fy,6,-1,16,12);}
  else if(t===8){ /* spike gauntlet: alternating floor / ceiling spike groups, the safe band shrinks with depth */
    hs=Math.min(64,td(gp-60,2));K=4+Math.min(4,d-1);sx=2*hs+110;
    for(i=0;i<K;i++){gx=80+i*sx;a=hs-this.next()%10;if(i%2===0)this.row(x,gx,fy,2,-1,a,a);else this.row(x,gx,cy,2,1,a,a);}
    len=80+K*sx+100;}
  else if(t===9){ /* pillars: alternate gap near the ceiling / near the floor */
    gh=46;pw=36;K=4+Math.min(3,d-1);mg=Math.max(12,60-5*d);tv=gp-2*gh;sx=(tv>0?tv:0)+pw+mg+40;
    for(i=0;i<K;i++){gx=x+120+i*sx;
      if(i%2===0)this.poly(x,[[gx,cy+gh],[gx+pw,cy+gh],[gx+pw,fy+60],[gx,fy+60]]);
      else this.poly(x,[[gx,cy-60],[gx+pw,cy-60],[gx+pw,fy-gh],[gx,fy-gh]]);}
    len=120+K*sx+160;}
  else if(t===10){ /* saw field: moving saws alternate high / low */
    K=4+Math.min(4,d-2);amp=td(gp*20,100);per=Math.max(40,84-4*d);sc=td(gp*30,100);
    for(i=0;i<K;i++){this.saw(x,x+150+i*150,(i%2===0)?cy+sc:fy-sc,18,amp,per,(i*17)%per);}
    this.star(x,x+225,td(cy+fy,2));this.star(x,x+525,td(cy+fy,2));
    len=100+K*150+150;}
  f(len,dy);i=fy+dy-WaveEngine.gapAt(this.n+1);C.push([x+len,i]);this.fy=fy+dy;this.cy=i;this.bx=x+len;this.n++;
};
function tri(px,py,a,b,d){
  var d1=(px-b[0])*(a[1]-b[1])-(a[0]-b[0])*(py-b[1]),d2=(px-d[0])*(b[1]-d[1])-(b[0]-d[0])*(py-d[1]),d3=(px-a[0])*(d[1]-a[1])-(d[0]-a[0])*(py-a[1]);
  return !((d1<0||d2<0||d3<0)&&(d1>0||d2>0||d3>0));}
function inPoly(px,py,P){var ins=false,i,j=P.length-1,lhs,rhs;
  for(i=0;i<P.length;i++){
    if((P[i][1]>py)!==(P[j][1]>py)){
      lhs=(px-P[i][0])*(P[j][1]-P[i][1]);rhs=(P[j][0]-P[i][0])*(py-P[i][1]);
      if(P[j][1]>P[i][1]?(lhs<rhs):(lhs>rhs))ins=!ins;}
    j=i;}
  return ins;}
WaveEngine.prototype.step=function(){
  if(this.over)return;
  var n=this.events.length,i,k,o,v,want,xf,bot,top,lim,crashed=false,dx,dy,rr,P;
  while(this.ei<n&&this.events[this.ei][0]<=this.frame){this.hold=this.events[this.ei][1]===1?1:0;this.ei++;}
  v=WaveEngine.speed(this.dist);this.dist+=v;
  want=this.y+(this.hold?-v:v);xf=this.dist+64;
  bot=WaveEngine.ay(this.F,xf)-R6;top=WaveEngine.ay(this.C,xf)+R6;lim=2*v+24;
  if(want>bot){if(want-bot>lim)crashed=true;else want=bot;}
  if(!crashed&&want<top){if(top-want>lim)crashed=true;else want=top;}
  if(!crashed){
    this.y=want;
    P=[[this.dist,this.y],[this.dist+80,this.y],[this.dist-80,this.y-80],[this.dist-80,this.y+80]];
    for(i=0;i<this.hz.length&&!crashed;i++){o=this.hz[i];
      if(Math.abs(o.x0*U-this.dist)>14400)continue;
      if(o.k==='sp'){for(k=0;k<2;k++)if(tri(P[k][0],P[k][1],o.S[0],o.S[1],o.S[2])){crashed=true;break;}}
      else if(o.k==='pl'){for(k=0;k<4;k++)if(inPoly(P[k][0],P[k][1],o.p)){crashed=true;break;}}
      else if(o.k==='sw'){dx=o.cx-this.dist;dy=WaveEngine.sawY(o,this.frame)-this.y;rr=td(o.r*82,100)+64;if(dx*dx+dy*dy<rr*rr)crashed=true;}
      else if(o.k==='st'&&!o.got){dx=o.cx-this.dist;dy=o.cy-this.y;if(dx*dx+dy*dy<288*288){o.got=1;this.gems++;this.fx.push({k:'gem',pts:GEM_PTS});}}
    }
  }
  if(crashed){this.over=true;this.reason='crash';this.fx.push({k:'crash'});}
  while(this.bx<td(this.dist,U)+1200)this.chunk();
  while(this.F.length>3&&this.F[1][0]*U<this.dist-9600)this.F.shift();
  while(this.C.length>3&&this.C[1][0]*U<this.dist-9600)this.C.shift();
  if(this.frame%120===0){var d=this.dist;this.hz=this.hz.filter(function(h){return h.x0*U>d-16000;});}
  this.score=td(this.dist,PXM)+this.gems*GEM_PTS;
  this.frame++;
  if(!this.over&&this.frame>=MAX_FRAMES){this.over=true;this.reason='time';}
};
root.WaveEngine=WaveEngine;if(typeof module!=='undefined')module.exports=WaveEngine;
})(typeof window!=='undefined'?window:globalThis);
