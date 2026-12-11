/* Pocket City's landmark slot. The church parts follow Historic England 1346952 and exterior photographs;
   school/library use OSM footprints. Heights and small details are illustrative at village scale.
   Each landmark is optional: an offscreen tile does not load its building. */
function paintChurchElevation(g,F){
  const {start,along,n,len:L,z,h}=F,H=h-z,X=Dv(...along,0),Y=Dv(0,0,-1),p=P(...start,h);
  if(UPX>1.2)return;
  g.save();g.transform(...X,...Y,...p);g.beginPath();g.rect(0,0,L,H);g.clip();
  const lit=dot(n,SUN)>.14,dark=lit?'#6a7072':'#62656c',trim=lit?'#eaddbf':'#ccbea9';
  const lancet=(x,y,w,hh)=>{
    g.beginPath();g.moveTo(x,y+hh);g.lineTo(x+w,y+hh);g.lineTo(x+w,y+w*.7);
    g.quadraticCurveTo(x+w*.85,y+w*.2,x+w/2,y);g.quadraticCurveTo(x+w*.15,y+w*.2,x,y+w*.7);g.closePath();
    g.fillStyle=dark;g.fill();g.strokeStyle=trim;g.lineWidth=.18;g.stroke();
    g.beginPath();g.moveTo(x+w/2,y+w*.5);g.lineTo(x+w/2,y+hh);g.lineWidth=.08;g.stroke();
  };
  if(H>13){
    lancet(L/2-1.15,2.8,.85,3.1);lancet(L/2+.3,2.8,.85,3.1);
    lancet(L/2-.45,H-5.5,.9,2.8);
    if(n[1]<-.5){
      g.beginPath();g.arc(L/2,8.7,.85,0,Math.PI*2);g.fillStyle='#65656a';g.fill();g.lineWidth=.13;g.strokeStyle=trim;g.stroke();
      g.beginPath();g.moveTo(L/2,8.1);g.lineTo(L/2,8.7);g.lineTo(L/2+.45,9);g.lineWidth=.09;g.stroke();
    }
    // Pale stone quoins read clearly without drawing individual masonry blocks.
    g.fillStyle=trim;for(const x of [0,L-.22])g.fillRect(x,0,.22,H);
  }else if(H>4){
    const bays=Math.max(1,Math.round(L/4.3));
    for(let i=0;i<bays;i++)lancet((i+.5)*L/bays-.52,H*.25,1.04,Math.min(3,H*.55));
  }
  g.restore();
}
const LANDMARKS = [
  { name: 'St Margaret’s Church', ids: ['w670995796'], build() {
    const b=findBuilding('w670995796');if(!b)return [];
    const ordinaryElevation=paintSingaporeElevation;
    paintSingaporeElevation=function(g,id){const F=facades[id];if(F.st.facade==='laceby-church')paintChurchElevation(g,F);else ordinaryElevation(g,id)};
    const {c,L}=b.obb,ax=b.obb.ax[0]<0?b.obb.ax.map(v=>-v):b.obb.ax,ny=[-ax[1],ax[0]];
    const pt=(s,t,z=0)=>[c[0]+ax[0]*s+ny[0]*t,c[1]+ax[1]*s+ny[1]*t,z];
    const ring=(s,t,l,w)=>ccw([pt(s-l/2,t-w/2),pt(s+l/2,t-w/2),pt(s+l/2,t+w/2),pt(s-l/2,t+w/2)].map(p=>p.slice(0,2)));
    const stone={wall:'#d9cbb0',trim:'#eee3c9',facade:'laceby-church',floor:6,bay:4,bars:false,parapet:0,roofColour:'#827e86'};
    const parts=[];
    const volume=(s,t,l,w,h,pitch,roof=true)=>{
      const fp=ring(s,t,l,w),body=block(fp,0,h,stone);
      const cap=roof?roofOver({c:pt(s,t).slice(0,2),ax,L:l,W:w},h,{...stone,roof:'gabled',pitch,eaves:.16}):()=>'';
      const top=h+(roof?w/2*Math.tan(pitch*Math.PI/180):0);
      parts.push({fp,z1:top,draw:()=>body.draw()+cap()});return fp;
    };
    const west=-L/2+3.2;
    volume(west,0,6.4,6.2,18,0,false);
    volume(-1.1,-1.2,15,7.8,7.6,41);
    volume(-1.1,4.1,15,3.3,5.5,30);
    volume(10.4,-1.3,8.0,6.4,6.4,39);
    volume(-5,-6.1,3.1,2.0,3.4,40);
    // Flat-topped battlements and eight small pinnacles; all volumes are closed on top.
    const tower=ring(west,0,6.4,6.2);
    parts.push({fp:tower,z1:21,draw:()=>{
      let out='';
      for(const t of [-3.05,3.05])for(const s of [-2.8,-.9,.9,2.8])out+=box(...pt(west+s-.33,t-.23,18),...pt(west+s+.33,t+.23,18.9),soft('#e3d5bc'),tone,.4);
      for(const s of [-3.05,0,3.05])for(const t of [-2.9,2.9]){
        const fp=ring(west+s,t,.45,.45);out+=shape(atZ(fp,19.2),'#eee3c9',.3)+peak(fp,19.2,pt(west+s,t,20.8),'#d9cbb0');
      }
      // Dark pointed belfry openings on all four sides, plus the west clock.
      for(const side of [-1,1]){
        if(vis([ny[0]*side,ny[1]*side,0]))for(const s of [-.8,.8])out+=shape([pt(west+s-.38,side*3.12,12.9),pt(west+s+.38,side*3.12,12.9),pt(west+s+.38,side*3.12,15),pt(west+s,side*3.12,15.6),pt(west+s-.38,side*3.12,15)],'#716b72',.3);
        if(vis([ax[0]*side,ax[1]*side,0]))out+=shape([pt(west+side*3.22,-.8,12.9),pt(west+side*3.22,.8,12.9),pt(west+side*3.22,.8,15.1),pt(west+side*3.22,0,15.8),pt(west+side*3.22,-.8,15.1)],'#716b72',.3);
      }
      return out;
    }});
    return obj(b.ring,21,()=>planOrder(parts.map(p=>({...p,svg:p.draw()}))));
  }},
  { name:'Stanford school',ids:['w404269374'],build(){
    const b=findBuilding('w404269374');if(!b)return [];
    const body=block(ccw(b.ring),0,4.4,{facade:'civic',wall:'#c79578',trim:'#e8d6ba',roofColour:'#8b8585',floor:4.4,bay:4,bars:false});
    const roof=roofOver({c:b.obb.c,ax:b.obb.ax,L:21,W:8},4.4,{roof:'gabled',pitch:24,roofColour:'#927c73',eaves:.15});
    return obj(b.ring,6.3,()=>body.draw()+roof());
  }},
  { name:'Stanford Centre & library',ids:['w404269380'],build(){
    const b=findBuilding('w404269380');if(!b)return [];
    const body=block(ccw(b.ring),0,3.7,{facade:'civic',wall:'#d1a184',trim:'#f0e0c3',roofColour:'#a28b7d',floor:3.7,bay:3.8,bars:false});
    const roof=roofOver(b.obb,3.7,{roof:'hipped',pitch:18,roofColour:'#927a6e',eaves:.2});
    return obj(b.ring,6.5,()=>body.draw()+roof());
  }}
];

// A few grounded, static details for the three open-space landmarks. No village-wide animation loop.
function CITY_EXTRA(){
  const parts=[];
  for(const e of SCENE.extras||[]){
    const r=e.ring,a=r[0],u=sub([...r[1],0],[...a,0]),v=sub([...r.at(-1),0],[...a,0]);
    const at=(s,t,z=0)=>[a[0]+u[0]*s+v[0]*t,a[1]+u[1]*s+v[1]*t,z];
    if(e.kind==='soccer')for(const t of [0,1]){
      const p=at(.5,t),dir=norm(u),A=[p[0]-dir[0]*3.66,p[1]-dir[1]*3.66,0],B=[p[0]+dir[0]*3.66,p[1]+dir[1]*3.66,0];
      parts.push({fp:sq(p[0],p[1],4),h:2.44,draw:()=>stick(A,[A[0],A[1],2.44],.065,'#f7f1df')+stick(B,[B[0],B[1],2.44],.065,'#f7f1df')+stick([A[0],A[1],2.44],[B[0],B[1],2.44],.065,'#f7f1df')});
    }
    if(e.kind==='tennis-pair')for(const centre of [.25,.75]){
      const p=at(centre,.5),dir=norm(u),A=[p[0]-dir[0]*6.4,p[1]-dir[1]*6.4,0],B=[p[0]+dir[0]*6.4,p[1]+dir[1]*6.4,0];
      parts.push({fp:sq(p[0],p[1],7),h:1.07,draw:()=>stick(A,[A[0],A[1],1.07],.06,'#6b746b')+stick(B,[B[0],B[1],1.07],.06,'#6b746b')+stick([A[0],A[1],1.07],[B[0],B[1],1.07],.035,'#687568')});
    }
    if(e.kind==='playground'){
      const p=at(.5,.5),fp=rect(p[0],p[1],3,2);
      parts.push({fp,h:2.6,draw:()=>{
        let s='';for(const x of [-1.4,1.4])for(const y of [-.8,.8])s+=stick([p[0]+x,p[1]+y,0],[p[0]+x,p[1],2.4],.08,'#a37c5d');
        s+=stick([p[0]-1.4,p[1],2.4],[p[0]+1.4,p[1],2.4],.08,'#a37c5d');
        for(const x of [-.6,.6])s+=stick([p[0]+x,p[1],2.3],[p[0]+x,p[1],.55],.025,'#716865');
        return s+shape(atZ(rect(p[0],p[1],1.6,.4),.5),'#9f785d',.3);
      }});
    }
  }
  return parts;
}
