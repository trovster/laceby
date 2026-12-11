/* Continuous village ground: the upstream square plinth is inappropriate for a panning atlas.
   All drawing primitives, colours, roof/wall painters and foliage still come from Pocket City.
   No per-frame traffic is constructed. Tiles are drawn on demand and then reused. */
function sportsGround(e){
  const r=e.ring,kind=e.kind,green=SEASON.grass||PAL.grass;
  let out=surface([r],kind==='square'?'#d9cdb8':kind==='bowls'?mix(green,'#6d9b67',.35):kind==='tennis-pair'?'#b8c4a6':kind==='pitch'?'#c4b7a5':kind==='playground'?'#d8c0a0':mix(green,'#8fb86d',.18));
  if(kind==='square')return out;
  if(kind==='playground')return out;
  const a=r[0],u=sub([...r[1],0],[...a,0]),v=sub([...r.at(-1),0],[...a,0]);
  const p=(s,t,z=.04)=>[a[0]+u[0]*s+v[0]*t,a[1]+u[1]*s+v[1]*t,z];
  const mark=(ps,w=.2)=>'<path d="'+pd(ps,false)+'" fill="none" stroke="#f8f0dc" style="stroke-width:'+w+'"/>';
  if(kind==='soccer'){
    const W=Math.hypot(u[0],u[1]),L=Math.hypot(v[0],v[1]);
    out+=mark([p(0,0),p(1,0),p(1,1),p(0,1),p(0,0)],.12);
    out+=mark([p(0,.5),p(1,.5)],.12);
    for(const t of [0,1])for(const [w,d] of [[40.32,16.5],[18.32,5.5]]){
      const a=.5-w/(W*2),b=.5+w/(W*2),z=t===0?d/L:1-d/L;
      out+=mark([p(a,t),p(a,z),p(b,z),p(b,t)],.12);
    }
    const c=p(.5,.5),circle=polygon(c[0],c[1],9.15,24);out+=mark([...atZ(circle,.04),[...circle[0],.04]],.12);
  }
  if(kind==='tennis-pair'){
    const W=Math.hypot(u[0],u[1]),L=Math.hypot(v[0],v[1]);
    for(const centre of [.25,.75]){
      const a=centre-10.97/W/2,b=centre+10.97/W/2,s=centre-8.23/W/2,t=centre+8.23/W/2,lo=.5-23.77/L/2,hi=.5+23.77/L/2;
      out+=mark([p(a,lo),p(b,lo),p(b,hi),p(a,hi),p(a,lo)],.10);
      for(const x of [s,t])out+=mark([p(x,lo),p(x,hi)],.10);
      for(const y of [.5-6.4/L,.5+6.4/L])out+=mark([p(s,y),p(t,y)],.10);
      out+=mark([p(centre,.5-6.4/L),p(centre,.5+6.4/L)],.10);
    }
  }
  if(kind==='bowls')out+=mark([...atZ(r,.04),[...r[0],.04]],.16);
  return out;
}
cityGround=function(){
  let out=shape(atZ(BASE_CORNERS,0),GROUND,0);
  for(const b of SCENE.buildings){
    if(b.type==='school'||b.type==='church'||b.area>300)continue;
    const o=b.obb,ax=o.ax,n=[-ax[1],ax[0]],L=o.L/2+2,W=o.W/2+2.8;
    const ring=[[-L,-W],[L,-W],[L,W],[-L,W]].map(([s,t])=>[o.c[0]+ax[0]*s+n[0]*t,o.c[1]+ax[1]*s+n[1]*t]);
    out+=surface([ring],mix(GRASS,GROUND,.64));
  }
  for(const l of SCENE.lawns)out+=surface(l.r,GRASS);
  for(const w of SCENE.water)out+=surface(w,WATER);
  for(const p of SCENE.walk)out+=surface(p,WALK);
  for(const p of SCENE.paths)out+=surface(p,PAVE);
  for(const p of SCENE.roads)out+=surface(p,ROAD);
  for(const e of SCENE.extras||[])out+=sportsGround(e);
  let shadow='';for(const m of models)shadow+=castShadow([...atZ(m.fp,0),...atZ(m.fp,Math.min(m.h,24))]);
  return out+'<g opacity=".20">'+shadow+'</g>';
};
// Stable, broad leaf sprays: village-scale low detail, independent of the contents of each tile.
thinCrowns=function(){CROWNS_READY=true;for(const tr of TREES){
  const all=makeSprays(tr),n=9,k=Math.sqrt(all.length/n)*.97;
  tr.sprays=Array.from({length:n},(_,i)=>all[Math.floor(i*all.length/n)]).map(s=>({...s,r:s.r*k,ry:s.ry*k}));
}};
function renderTileFrame(m){
  // painter.renderFrame normally adds a shadow under its display plinth. Render directly on continuous ground.
  FIG_W=m.width;FIG_H=m.height;paintTime=0;pictureBook=false;washEnabled=true;
  setSeason(m.season);setCam(m.camera.yaw,m.camera.pitch);RC=[0,0];RCZ=0;OX=OY=0;
  const ppm=m.resolution,width=Math.round(m.width*m.dpr),height=Math.round(m.height*m.dpr);
  const vbW=m.width/ppm,vbH=m.height/ppm,center=P(m.camera.x,m.camera.y,0);
  OX=vbW/2-center[0];OY=vbH/2-center[1];VIEW_BOX=[vbW,vbH];
  INK_K=.60/ppm;UPX=1/ppm;WOBBLE=0;paintScale=ppm*m.dpr;pathPrecision=100;
  frameCanvas=makeSurface(width,height);const g=frameCanvas.getContext('2d');
  g.setTransform(paintScale,0,0,paintScale,0,0);g.lineCap=g.lineJoin='round';
  _clipN=0;stamps.clear();paintOps(g,compileInk(scene(0)));
  return {bitmap:frameCanvas.transferToImageBitmap()};
}
