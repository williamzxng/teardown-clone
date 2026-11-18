import * as THREE from 'three';
import { buildWorksYard } from './yard';
import { VoxelWorld, type MaterialKind } from './voxel';
import { WaterTank } from './water';
import { BreakableProps, type Setting } from './props';
import type { PropKind } from './prop-models';
import { furnishTown } from './interiors';
import { buildSignalStation, labelAndSetStation } from './signal-station';

type Hue = number;
type Opening = [from: number, to: number, bottom: number, top: number];
type Box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: Hue, material?: MaterialKind) => void;

const palette = {
  cream: 0xe7d5a6, pale: 0xf4e7be, concrete: 0xa9a696, slate: 0x465555,
  frame: 0x365452, glass: 0x72a8a9, iron: 0x414b48, rust: 0x945d40,
  teal: 0x448c82, darkTeal: 0x2e655f, red: 0xae4f37, honey: 0xc99a55,
};

function noise(x: number, z: number) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

export function buildTown(world: VoxelWorld, scene: THREE.Scene, legacyRestore=false) {
  const decoration = new THREE.Group();
  decoration.name = 'Waiver Bay details';
  scene.add(decoration);
  const decals: { mesh: THREE.Object3D; anchor: THREE.Vector3 }[] = [];
  const textures: THREE.Texture[] = [];
  const settings:Setting[]=[];
  const place=(x:number,base:number,z:number,yaw:number,...items:PropKind[])=>settings.push({x,base,z,yaw,items});
  const group = (name: string): Box => (a,b,c,d,e,f,color,material = 'wood') =>
    world.box(a,b,c,d,e,f,color,material,name);

  function lettering(text: string, x: number, y: number, z: number, width: number, height: number,
    ink: string, anchor: [number,number,number], yaw = 0, face = 'bold 96px Arial', angle = 0) {
    const sheet = document.createElement('canvas');
    sheet.width = Math.max(160, Math.round(width * 160));
    sheet.height = Math.max(80, Math.round(height * 160));
    const ctx = sheet.getContext('2d')!;
    ctx.fillStyle = ink;
    ctx.font = face;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'center';
    const metrics = ctx.measureText(text);
    const ascender = metrics.actualBoundingBoxAscent || 70;
    const descender = metrics.actualBoundingBoxDescent || 14;
    ctx.translate(sheet.width / 2, sheet.height / 2);
    ctx.scale(sheet.width * .98 / Math.max(1,metrics.width),sheet.height * .94 / (ascender + descender));
    ctx.fillText(text,0,(ascender - descender) / 2);
    const tex = new THREE.CanvasTexture(sheet);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    textures.push(tex);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width,height), new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
    mesh.position.set(x,y,z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = yaw;
    mesh.rotation.z = angle;
    decoration.add(mesh);
    decals.push({mesh,anchor:new THREE.Vector3(...anchor)});
  }

  // The road surface, its worn paint, and distant scenery form the static ground.
  const groundVertices: number[] = [], groundColors: number[] = [];
  function ground(x0:number,z0:number,x1:number,z1:number,color:Hue,level=.008) {
    const tint = new THREE.Color(color);
    for (const [x,z] of [[x0,z0],[x0,z1],[x1,z1],[x0,z0],[x1,z1],[x1,z0]]) {
      groundVertices.push(x,level,z); groundColors.push(tint.r,tint.g,tint.b);
    }
  }
  ground(-4,-41,4,36,0x65696a);
  ground(-32,.25,33,7.25,0x686b69,.012);
  for (let z=-39;z<34;z+=4.5) {
    if(z<-.8 || z>8) {
      ground(-.2,z,-.09,z+2.25,0xc1aa67,.02);
      ground(.09,z,.20,z+2.25,0xc7b16b,.02);
    }
  }
  for(let x=-31;x<32;x+=4.5) if(x< -7 || x>5) ground(x,3.56,x+2.25,3.70,0xc2aa68,.023);
  for(let x=-3.55;x<3.6;x+=.94) ground(x,-1.8,x+.48,-.5,0xc8c6aa,.021);
  for(let x=-3.55;x<3.6;x+=.94) ground(x,8.05,x+.48,9.35,0xb9baa4,.021);
  for(let j=0;j<7;j++) ground(-6.3,.65+j*.91,-5.0,.99+j*.91,0xbcbfa9,.023);
  ground(.4,-2.38,3.75,-2.17,0xcac6ad,.021);
  ground(-3.75,9.75,-.4,9.94,0xcac6ad,.021);
  for(let i=0;i<700;i++) {
    const x=noise(i,2)*64-32, z=noise(i,7)*75-40;
    if ((Math.abs(x)<3.95 || (z>.29 && z<7.22)) && Math.abs(x)>.42) {
      const size=.025+noise(i,3)*.11;
      ground(x,z,x+size*1.6,z+size, i%4 ? 0x717475 : 0x515859,.025);
    }
  }
  function pavement(x0:number,z0:number,x1:number,z1:number,id:string) {
    const p=group(id);
    const slabs=[0xa7a89a,0xabaa9c,0xa7a69a,0xadaea0];
    for(let x=x0;x<x1;x+=1.5) for(let z=z0;z<z1;z+=1.5) {
      p(x,0,z,Math.min(x1,x+1.5),.25,Math.min(z1,z+1.5),slabs[Math.floor(noise(x,z)*4)],'stone');
    }
  }
  pavement(-18,-30,-4,0,'west-paving');
  pavement(4,-29,17,0,'east-paving');
  // A dropped curb aligns the parking turnout with the intersection, leaving the travel lane clear.
  pavement(-26,7.5,-7.5,9.0,'southwest-paving');
  ground(-7.5,7.25,-4,16.35,0x92948a,.014);
  ground(-7.39,9.1,-7.27,16.20,0xd7c68c,.023);
  ground(-7.27,16.07,-4.25,16.20,0xd7c68c,.023);
  for(let j=0;j<3;j++)ground(-4.40,10+j*2.10,-4.28,11.15+j*2.10,0xd7c68c,.023);
  ground(-16.75,8.75,-13.5,12.0,0xb6a98d,.014);
  for(let j=0;j<4;j++)ground(-16.70,9.05+j*.75,-13.55,9.08+j*.75,0x938c7b,.022);
  pavement(4,7.5,23,9.0,'southeast-paving');
  buildWorksYard(world,ground);
  lettering('WORKS YARD',9.75,3.51,18.506,4.08,.44,'#efe2bb',[9.75,3.51,18.38]);
  const streetGeometry = new THREE.BufferGeometry();
  streetGeometry.setAttribute('position',new THREE.Float32BufferAttribute(groundVertices,3));
  streetGeometry.setAttribute('color',new THREE.Float32BufferAttribute(groundColors,3));
  streetGeometry.computeVertexNormals();
  const street = new THREE.Mesh(streetGeometry,new THREE.MeshLambertMaterial({vertexColors:true}));
  street.receiveShadow = true;
  decoration.add(street);

  // A row of masonry or boards surrounds true openings. Glass and trim occupy their own voxels.
  function panel(b:Box,axis:'x'|'z', fixed:number, left:number,right:number, low:number, high:number,
    openings:Opening[], colors:Hue[], material:MaterialKind) {
    const stonework=material==='brick';
    for(let y=low;y<high;y+=.25) {
      let position=left;
      const put=(start:number,end:number,idx:number)=>{
        if(end<=start) return;
        const col=colors[idx];
        if(axis==='x') b(start,y,fixed,end,y+.25,fixed+.25,col,material);
        else b(fixed,y,start,fixed+.25,y+.25,end,col,material);
      };
      const spans=openings.filter(o=>y>=o[2] && y<o[3]).sort((a,b)=>a[0]-b[0]);
      const row=(start:number,end:number)=>{
        if(!stonework) {put(start,end,Math.floor(noise(y,fixed)*colors.length));return;}
        for(let at=start;at<end;) {
          const next=Math.min(end,at+((Math.round(y*4)%2 && at===start) ? .5 : .75));
          put(at,next,Math.floor(noise(at+fixed,y)*colors.length)); at=next;
        }
      };
      for(const o of spans) {row(position,o[0]); position=o[1];}
      row(position,right);
    }
  }
  function windowX(b:Box,l:number,r:number,base:number,top:number,z:number,frame=palette.frame) {
    b(l,base,z,r,base+.25,z+.5,palette.cream,'stone');
    b(l,top-.25,z,r,top,z+.25,frame,'wood');
    b(l,base+.25,z,l+.25,top,z+.25,frame,'wood');
    b(r-.25,base+.25,z,r,top,z+.25,frame,'wood');
    b(l+.25,base+.25,z,r-.25,top-.25,z+.25,palette.glass,'glass');
    const mid=Math.round((l+r)*2)/4;
    b(mid,base+.25,z,mid+.25,top,z+.25,frame,'wood');
    if(top-base>1.75) b(l,top-.75,z,r,top-.5,z+.25,frame,'wood');
  }
  function windowZ(b:Box,l:number,r:number,base:number,top:number,x:number) {
    b(x,base,l,x+.25,top,r,palette.glass,'glass');
    b(x,base,l,x+.5,base+.25,r,palette.cream,'stone');
    b(x,top-.25,l,x+.25,top,r,palette.frame,'wood');
    b(x,base,l,x+.25,top,l+.25,palette.frame,'wood');
    b(x,base,r-.25,x+.25,top,r,palette.frame,'wood');
    const mid=Math.round((l+r)*2)/4;
    b(x,base,mid,x+.25,top,mid+.25,palette.frame,'wood');
  }
  function ac(b:Box,x:number,y:number,z:number) {
    b(x,y,z,x+1.5,y+1,z+1.0,0xb7b6a5,'metal');
    b(x+.25,y+.25,z+1,x+1.25,y+.75,z+1.25,0x667370,'metal');
    for(let i=0;i<2;i++) b(x+.25+i*.5,y+.25,z+1,x+.5+i*.5,y+.75,z+1.25,0x899792,'metal');
    b(x,y+.75,z,x+1.5,y+1,z+1.25,0xd1cdb6,'metal');
  }
  function roofVent(b:Box,x:number,y:number,z:number) {
    b(x,y,z,x+2.25,y+.25,z+1.5,0x736f61,'metal');
    b(x,y+.25,z,x+2.25,y+1.5,z+1.25,0xa7ada0,'metal');
    b(x+.25,y+.5,z+1.25,x+2,y+1.25,z+1.5,0x586564,'metal');
    for(let i=0;i<3;i++) b(x+.5+i*.5,y+.5,z+1.5,x+.75+i*.5,y+1.25,z+1.75,0x87938b,'metal');
    b(x,y+1.5,z,x+2.25,y+1.75,z+1.5,0xbac1ae,'metal');
    b(x+1.5,y+1.75,z+.25,x+2,y+2.25,z+.75,0x7e8b83,'metal');
    b(x+1.25,y+2.25,z,x+2.25,y+2.5,z+1,0xa9b4a7,'metal');
  }
  function table(b:Box,x:number,z:number,w:number,d:number,height:number,topColor:Hue) {
    for(const px of [x,x+w-.25]) for(const pz of [z,z+d-.25]) b(px,.25,pz,px+.25,height,pz+.25,palette.iron,'metal');
    b(x,height,z,x+w,height+.25,z+d,topColor,'wood');
  }
  function shelves(b:Box,x:number,z:number,stocked=true) {
    b(x,.25,z,x+.25,2.5,z+.75,palette.iron,'metal'); b(x+2.25,.25,z,x+2.5,2.5,z+.75,palette.iron,'metal');
    for(let i=0;i<3;i++) {
      b(x,.5+i*.75,z,x+2.5,.75+i*.75,z+.75,0x847653,'wood');
      if(stocked)for(let j=0;j<3;j++) if(i!==1 || j!==1) b(x+.25+j*.5,.75+i*.75,z+.25,x+.5+j*.5,1.25+i*.75,z+.75,[0xb4a787,0x9a694b,0x6f8277][(i+j)%3],'wood');
    }
  }

  // Build the slabs around the real opening so a player and debris can pass through it.
  function openSlab(b:Box,x0:number,x1:number,z0:number,z1:number,y:number,top:number,
    left:number,right:number,back:number,front:number,color:Hue,material:MaterialKind) {
    b(x0,y,z0,left,top,z1,color,material);
    b(right,y,z0,x1,top,z1,color,material);
    b(left,y,z0,right,top,back,color,material);
    b(left,y,front,right,top,z1,color,material);
  }

  // Two half-metre tread runs meet on a full-width landing at the north end.
  function switchback(b:Box,left:number,front:number,width:number,stepsPerRun:number,tread:Hue) {
    const half=width/2,landingFront=front-.5*stepsPerRun,landingY=.25+.25*stepsPerRun;
    for(let i=0;i<stepsPerRun;i++) {
      const north=front-(i+1)*.5,top=.5+i*.25;
      b(left,Math.max(.25,top-.5),north,left+half,top,north+.5,tread,'wood');
      const south=landingFront+i*.5,returnTop=landingY+.25+i*.25;
      b(left+half,returnTop-.5,south,left+width,returnTop,south+.5,tread,'wood');
    }
    b(left,landingY-.25,landingFront-1.25,left+width,landingY,landingFront,tread,'wood');
    for(const x of [left,left+width-.25]) b(x,.25,landingFront-1.25,x+.25,landingY,landingFront-1,0x77694e,'wood');
  }
  const onFloor=(b:Box,level:number):Box=>(x,y,z,ex,ey,ez,tint,mat)=>
    b(x,y+level-.25,z,ex,ey+level-.25,ez,tint,mat);

  // Permit Office. The bell sits directly behind the blank wall bearing the small job placard.
  const office=group('permit-office');
  const brick=[0xa8523e,0xa95540,0xb65d45,0xa7513e,0xb25943,0xb45c45];
  const frontOpen:Opening[]=[[-14.75,-13,.25,3],[-12.5,-9.75,1,3]];
  panel(office,'x',-3.25,-16,-4.5,.25,4.75,frontOpen,brick,'brick');
  panel(office,'x',-13,-16,-4.5,.25,4.75,[],brick,'brick');
  panel(office,'z',-16,-13,-3,.25,4.75,[],brick,'brick');
  const eastWindows:Opening[]=[[-11.75,-9.25,1,3],[-7.75,-5.25,1,3]];
  panel(office,'z',-4.75,-13,-3,.25,4.75,eastWindows,brick,'brick');
  for(const win of eastWindows) windowZ(office,...win,-4.75);
  windowX(office,-12.5,-9.75,1,3,-3.25);
  office(-15,.25,-3.25,-14.75,3.25,-2.75,palette.cream,'stone');
  office(-13,.25,-3.25,-12.75,3.25,-2.75,palette.cream,'stone');
  office(-15,3,-3.25,-12.75,3.25,-2.75,palette.cream,'stone');
  office(-14.75,2.5,-3.25,-13,3,-3,palette.glass,'glass');
  office(-14.75,2.5,-3.25,-13,2.75,-3,0x344d4b,'wood');
  openSlab(office,-16,-4.5,-13,-3,4.5,4.75,-15.5,-12.5,-12.5,-6.75,0x72746c,'stone');
  switchback(office,-15.5,-6.75,3,9,0xa78861);
  office(-16,4.75,-13,-4.5,5,-12.75,palette.cream,'stone');
  office(-16,4.75,-13,-15.75,5,-3,palette.cream,'stone');
  office(-4.75,4.75,-13,-4.5,5,-3,palette.cream,'stone');
  office(-16,4.75,-3.5,-4.5,5,-3,0xa94c37,'brick');
  office(-16.25,5,-3.5,-4.25,5.25,-2.75,palette.cream,'stone');
  office(-14.75,5.25,-3.5,-5.75,5.5,-3,brick[0],'brick');
  office(-14,5.5,-3.5,-6.5,5.75,-3,palette.cream,'stone');
  office(-16,3.25,-3.25,-4.5,3.5,-2.75,palette.cream,'stone');
  office(-15.5,3.5,-3.25,-5,4.75,-2.75,0x405653,'wood');
  office(-15.25,3.75,-2.75,-5.25,4.5,-2.5,0xe1ca99,'wood');
  lettering('PERMIT OFFICE',-10.25,4.13,-2.493,8.98,.50,'#28453e',[-10.3,4.1,-2.58],0,'900 96px Georgia');
  office(-8.5,1.75,-3.25,-6.5,2.5,-2.75,0xe3b866,'wood');
  lettering('FUTURE',-7.50,2.28,-2.743,1.46,.21,'#3e3b31',[-7.4,2.28,-2.83]);
  lettering('WINDOW',-7.50,1.98,-2.743,1.68,.23,'#3e3b31',[-7.4,1.98,-2.83]);
  office(-15.75,.25,-3.25,-15.5,3.25,-2.75,0xc48a65,'brick');
  office(-5,.25,-3.25,-4.75,3.25,-2.75,0xbf8160,'brick');
  for(let i=0;i<4;i++) office(-4.5,1+i*.5,-4,-4.25,1.25+i*.5,-3.25,0xb26b51,'brick');
  // The municipal records room is set back behind the original stepped parapet.
  const upperBrick=[0xac6650,0xb36750,0xa9604c];
  const recordsFront:Opening[]=[[-14.75,-12.75,5.5,7.25],[-12.25,-10.25,5.5,7.25],[-9.75,-8.25,4.75,7.0]];
  const recordsSide:Opening[]=[[-11.5,-9.5,5.5,7.25],[-8.75,-6.75,5.5,7.25]];
  panel(office,'x',-5.25,-16,-6.5,4.75,7.75,recordsFront,upperBrick,'brick');
  panel(office,'x',-13,-16,-6.5,5,7.75,[],upperBrick,'brick');
  panel(office,'z',-16,-13,-5,5,7.75,[],upperBrick,'brick');
  panel(office,'z',-6.75,-13,-5,4.75,7.75,recordsSide,upperBrick,'brick');
  for(const w of recordsFront.slice(0,2))windowX(office,...w,-5.25);
  for(const w of recordsSide)windowZ(office,...w,-6.75);
  office(-16.25,7.5,-13.25,-6.25,7.75,-4.75,palette.cream,'stone');
  office(-16,7.75,-13,-6.5,8,-5,0x72746c,'stone');
  // Access from the records-room terrace to the roof via a steel stair on the east wall.
  for(let i=0;i<13;i++) {
    const z=-5.0-i*.5,top=5+i*.25;
    office(-6.5,top-.5,z-.5,-4.75,top,z,i%3===0?0x888f81:0x7c877e,'metal');
  }
  office(-6.75,7.75,-12.75,-4.75,8,-11.5,0x929a88,'metal');
  const records=onFloor(office,4.75);
  shelves(records,-10.75,-12.5,false);
  table(records,-10.5,-8.75,2,1,1,0x9c7953);
  place(-9.94,5.75,-8.27,.24,'blue-book','green-book','red-book');
  place(-9.03,5.75,-8.18,-.55,'mug');
  records(-7.75,.25,-11.75,-7.0,1.75,-10.75,0x668077,'metal');
  ac(office,-12.25,8,-11.5);roofVent(office,-9.5,8,-9.25);
  office(-15.25,8,-9.25,-14.25,9.0,-8.25,brick[0],'brick');
  office(-15.5,9,-9.5,-14,9.25,-8,0xb5ae93,'stone');
  const furnishings=group('permit-furniture');
  furnishings(-9.25,.25,-6.5,-6,1,-5.25,0xa46e44,'wood');
  furnishings(-9.5,1,-6.75,-5.75,1.25,-5,0xd4aa70,'wood');
  furnishings(-5.75,.25,-10.5,-5,2.25,-9,0x677568,'metal');
  for (let i=0;i<3;i++) furnishings(-5.75,.5+i*.5,-9.0,-5.25,.75+i*.5,-8.75,palette.cream,'metal');
  shelves(furnishings,-10.75,-12.5,false); table(furnishings,-12.25,-9.25,2,1,1,0xa88455);
  furnishings(-12,1.25,-9,-11.25,1.75,-8.5,0x455653,'metal');
  for(const level of [0,4.5]){
    place(-10.16,.75+level,-12.13,.03,'red-book','blue-book','green-book');
    place(-9.27,.75+level,-12.08,-.17,'green-book','blue-book');
    place(-9.88,1.5+level,-12.1,.12,'blue-book','red-book','red-book','green-book');
    place(-8.99,1.5+level,-12.14,-.03,'green-book');
    place(-9.35,2.25+level,-12.1,.04,'red-book','blue-book','green-book');
  }
  place(-8.83,1.25,-5.70,-.22,'red-book','blue-book');
  place(-6.32,1.25,-5.64,.65,'mug');
  place(-10.77,1.25,-8.74,.26,'green-book');

  // Tideway Diner. Sunny enamel facade and candy-striped canvas over a real bank of windows.
  const diner=group('tideway-diner');
  const teal=[0x569b8d,0x539789,0x5b9e91,0x61a297];
  const dinerOpen:Opening[]=[[7.25,10,1,2.75],[10.5,12,0.25,2.75],[12.5,15,1,2.75]];
  panel(diner,'x',-4.25,6.5,15.75,.25,3.75,dinerOpen,teal,'wood');
  panel(diner,'x',-12.75,6.5,15.75,.25,3.75,[],teal,'wood');
  const dinerside:Opening[]=[[-11.5,-8.75,1,2.75],[-8.25,-5.5,1,2.75]];
  panel(diner,'z',6.5,-12.75,-4,.25,3.75,dinerside,teal,'wood');
  panel(diner,'z',15.5,-12.75,-4,.25,3.75,[],teal,'wood');
  windowX(diner,7.25,10,1,2.75,-4.25,palette.pale); windowX(diner,12.5,15,1,2.75,-4.25,palette.pale);
  for(const win of dinerside) windowZ(diner,...win,6.5);
  diner(10.25,.25,-4.25,10.5,2.75,-3.75,0xb75539,'wood');
  diner(12,.25,-4.25,12.25,2.75,-3.75,0xb75539,'wood');
  openSlab(diner,6.25,16,-13,-3.75,3.5,3.75,7,10,-11,-5.75,0xe8d7a8,'metal');
  openSlab(diner,6.25,16,-13,-3.75,3.75,4,7,10,-11,-5.75,palette.darkTeal,'metal');
  openSlab(diner,6.5,15.75,-12.75,-4,4,4.25,7,10,-11,-5.75,0x8c9a8d,'metal');
  switchback(diner,7,-5.75,3,8,0xb7a17b);
  for(let i=0;i<17;i++) {
    const x=6.75+i*.5, stripe=i%2 ? palette.pale : 0xb75540;
    diner(x,3.25,-4,x+.5,3.5,-3.5,stripe,'wood');
    diner(x,3,-3.75,x+.5,3.25,-3,stripe,'wood');
    diner(x,2.75,-3.25,x+.5,3,-2.75,stripe,'wood');
  }
  diner(8.5,4,-4,8.75,4.75,-3.75,palette.iron,'metal');
  diner(13.75,4,-4,14,4.75,-3.75,palette.iron,'metal');
  diner(8.25,4.5,-4,14.25,5.75,-3.5,palette.darkTeal,'metal');
  lettering('Tideway',11.25,5.11,-3.49,4.95,.77,'#fcdfac',[11.25,5.11,-3.65],0,'italic bold 96px Georgia');
  // Upstairs, the proprietor's lunchroom opens onto the strip above the awning.
  const seafoam=[0x8db0a0,0x95b4a0,0x8fac9a];
  const loungeFront:Opening[]=[[8.5,10.25,4.25,6.5],[10.75,13,5,6.75],[13.25,15.25,5,6.75]];
  const loungeSide:Opening[]=[[-11.75,-9.5,5,6.75],[-8.75,-6.25,5,6.75]];
  panel(diner,'x',-5,6.5,15.75,4.25,7.25,loungeFront,seafoam,'wood');
  panel(diner,'x',-12.75,6.5,15.75,4.25,7.25,[],seafoam,'wood');
  panel(diner,'z',6.5,-12.75,-4.75,4.25,7.25,loungeSide,seafoam,'wood');
  panel(diner,'z',15.5,-12.75,-4.75,4.25,7.25,[],seafoam,'wood');
  for(const w of loungeFront.slice(1))windowX(diner,...w,-5,palette.pale);
  for(const w of loungeSide)windowZ(diner,...w,6.5);
  diner(6.25,7,-13,16,7.25,-4.5,palette.cream,'metal');
  diner(6.25,7.25,-13,16,7.5,-4.5,palette.darkTeal,'metal');
  diner(6.5,7.5,-12.75,15.75,7.75,-4.75,0x8c9a8d,'metal');
  const lounge=onFloor(diner,4.25);
  lounge(14,.25,-11.5,15.25,.75,-9.25,0xa9513b,'wood');
  lounge(15,.75,-11.5,15.25,1.25,-9.25,0xbf644e,'wood');
  table(lounge,12.75,-11,1,1,.75,palette.cream);
  place(13.07,5,-10.47,-.4,'plate','bowl');
  place(13.51,5,-10.55,.73,'mug');
  lounge(10.75,.25,-12.25,13.25,1,-11.75,palette.darkTeal,'wood');
  lounge(10.5,1,-12.5,13.5,1.25,-11.5,palette.cream,'wood');
  lounge(12.25,1.25,-12.25,12.75,1.75,-11.75,0x92755b,'metal');
  place(11.17,5.25,-11.94,.16,'plate','plate','plate','plate');
  place(11.76,5.25,-11.89,2.1,'mug');
  ac(diner,13,7.75,-11.75);roofVent(diner,7.5,7.75,-10.5);
  const food=group('diner-furniture');
  for(let i=0;i<3;i++) {
    const z=-11.5+i*2.25;
    food(13.75,.25,z,15.25,.75,z+.75,0xa84f3f,'wood');
    food(14.75,.75,z,15.25,1.25,z+.75,0xc0634c,'wood');
    table(food,12.75,z,1,.75,.75,palette.cream);
    place(13.09,1,z+.39,.37*i,'plate');
    place(13.49,1,z+.47,-1+i*.76,i===1?'bowl':'mug');
  }
  // The outdoor service table makes the breakable place settings visible from the street.
  table(food,12.5,-2.25,2.25,1,1,palette.cream);
  for(const x of [12.75,14]){
    food(x,.0,-.95,x+.25,.5,-.70,palette.iron,'metal');
    food(x-.125,.5,-1.075,x+.375,.75,-.575,0xb95f45,'wood');
  }
  place(12.87,1.25,-1.78,-.18,'plate','plate','plate','plate');
  place(13.46,1.25,-1.84,.6,'bowl');
  place(13.91,1.25,-1.61,-.7,'mug');
  place(14.39,1.25,-1.82,.20,'plate');
  food(7.5,.25,-11.5,10.5,1,-10.75,palette.darkTeal,'wood');
  food(7.25,1,-11.75,10.75,1.25,-10.5,palette.cream,'stone');
  for(let j=0;j<3;j++) {
    food(7.75+j,.25,-9.75,8+j,.75,-9.5,palette.iron,'metal');
    food(7.5+j,.75,-10,8.25+j,1,-9.25,0xbf5e41,'wood');
  }
  const sign=group('diner-pylon');
  for(const x of [4.25,5.75]) sign(x,0,-1.25,x+.25,3.5,-1,palette.darkTeal,'metal');
  sign(3.75,3.25,-1.5,6.5,4.75,-1,palette.darkTeal,'metal');
  sign(4,3,-1.5,6.25,3.25,-1,palette.darkTeal,'metal');
  sign(4,4.75,-1.5,6.25,5,-1,palette.darkTeal,'metal');
  sign(3.75,3.25,-1,6.5,3.5,-.75,0xd9a051,'metal');
  lettering('DINER',5.125,4.10,-.992,2.37,.54,'#f7ddb0',[5.12,4.12,-1.12],0,'900 96px Georgia');
  lettering('EAT  •  HERE',5.125,3.66,-.992,1.86,.185,'#e8ad67',[5.12,3.67,-1.12]);

  // The press and the harbour flats have open stairwells all the way to their roofs.
  function buildMidrise(x:number,z:number,storeys:number,press:boolean) {
    const b=group(press?'bay-press':'harbour-flats');
    const width=10, depth=10, front=z+depth-.25, east=x+width-.25;
    const masonry=press?[0xa65e45,0xa36149,0xaf6a4e,0xa45e46]:[0xdbc8a5,0xd5c3a0,0xdeccaa];
    const trim=press?0xc5a37c:0x63887e;
    const frame=press?0x48595b:0x476b67;
    const floor=press?0x8e7864:0xa5a69a;
    const stairLeft=x+.5, stairRight=x+2.25;
    const stairBack=z+1.5, stairFront=stairBack+6;
    const roof=.25+storeys*3;
    const frontBays=[x+.75,x+4,x+7.25];
    const sideBays=[z+1,z+4.25,z+7.25];
    function slab(top:number) {
      b(x,top-.25,z,stairLeft,top,z+depth,floor,'stone');
      b(stairRight,top-.25,z,x+width,top,z+depth,floor,'stone');
      b(stairLeft,top-.25,z,stairRight,top,stairBack,floor,'stone');
      b(stairLeft,top-.25,stairFront,stairRight,top,z+depth,floor,'stone');
    }
    b(x,0,z,x+width,.25,z+depth,floor,'stone');
    for(let level=0;level<storeys;level++) {
      const base=.25+level*3, ceiling=base+3;
      const windows=frontBays.map((left,i):Opening=>[left,left+2,base+(level===0&&i===1?0:.5),base+2.5]);
      const sideWindows=sideBays.map((left):Opening=>[left,left+1.75,base+.75,base+2.5]);
      panel(b,'x',front,x,x+width,base,ceiling,windows,masonry,press?'brick':'plaster');
      panel(b,'x',z,x,x+width,base,ceiling,[],masonry,press?'brick':'plaster');
      panel(b,'z',x,z,z+depth,base,ceiling,sideWindows,masonry,press?'brick':'plaster');
      panel(b,'z',east,z,z+depth,base,ceiling,sideWindows,masonry,press?'brick':'plaster');
      windows.forEach(([left,right,low,high],i)=>{
        if(level||i!==1)windowX(b,left,right,low,high,front,frame);
        else b(left,high-.25,front,right,high,front+.25,palette.glass,'glass');
      });
      for(const opening of sideWindows){windowZ(b,...opening,x);windowZ(b,...opening,east);}
      slab(ceiling);
      for(let step=0;step<12;step++){
        const top=base+(step+1)*.25;
        const treadZ=stairFront-(step+1)*.5;
        b(stairLeft,top-.5,treadZ,stairRight,top,treadZ+.5,press?0x9d8062:0xafb4a5,press?'wood':'stone');
      }
      if(press) {
        // Projecting pilasters and lintels catch the light between the inset factory windows.
        for(const offset of [0,3.25,6.5,9.5]){
          b(x+offset,base,front+.25,x+offset+.5,ceiling,front+.5,masonry[0],'brick');
        }
        b(x-.25,ceiling-.5,front,x+width+.25,ceiling-.25,front+.75,trim,'stone');
        b(x+3.5,base,z+.5,x+6,base+1.25,z+1.5,level%2?0x726e5f:0x73695d,'metal');
        b(x+3.75,base+1.25,z+.75,x+5.75,base+1.75,z+1.25,0xc7c0a6,'plaster');
      }else if(level>0) {
        const left=x+(level%2?3.5:.5),right=left+5.75;
        b(left,base-.25,front,right,base,front+1.5,trim,'stone');
        for(let post=left;post<right;post+=1.75)b(post,base,front+1.25,post+.25,base+.75,front+1.5,frame,'metal');
        b(left,base+.75,front+1.25,right,base+1,front+1.5,trim,'metal');
        b(x+7,base,z+.75,x+9,base+.5,z+1.75,0x9b7554,'wood');
        b(x+7,base+.5,z+.75,x+9,base+1,z+1,0xba976b,'wood');
      }
    }
    b(x,roof,z,x+width,roof+.5,z+.25,trim,'stone');
    b(x,roof,z,x+.25,roof+.5,z+depth,trim,'stone');
    b(east,roof,z,x+width,roof+.5,z+depth,trim,'stone');
    const signBottom=press?roof:roof-.25;
    b(x+1.25,signBottom,front,x+8.75,roof+1.25,front+.5,press?0x334e50:0x547c72,'metal');
    lettering(press?'BAY PRESS':'HARBOUR HOUSE',x+5,roof+.65,front+.506,6.45,.56,'#ecdebc',[x+5,roof+.65,front+.38],0,'bold 96px Georgia');
    roofVent(b,x+6.25,roof,z+2);
    if(press){
      b(x+2.5,roof,z+1,x+3.5,roof+2.25,z+2,masonry[0],'brick');
      b(x+2.25,roof+2.25,z+.75,x+3.75,roof+2.5,z+2.25,trim,'stone');
    }else{
      b(x+4.5,roof,z+2,x+6.25,roof+1.75,z+4.25,0xb7aa8d,'plaster');
      b(x+4.25,roof+1.75,z+1.75,x+6.5,roof+2,z+4.5,frame,'metal');
    }
  }
  buildMidrise(-30,-22.5,4,true);
  buildMidrise(5.5,-39.5,5,false);
  pavement(-26.25,-12.5,-23.75,.25,'press-path');
  pavement(4,-29.5,16,-28,'flats-path');

  // Weatherboard shop with a real pitched roof, bait barrels and hand-painted board.
  const bait=group('bait-shop');
  const boards=[0xaa915d,0xb19b69,0xa58c5c,0xb8a271];
  const baitOpen:Opening[]=[[-14,-11.75,1,2.75],[-10.75,-9.25,.25,2.75],[-8.25,-6,1,2.75]];
  panel(bait,'x',-17.25,-15,-5,.25,3.75,baitOpen,boards,'wood');
  panel(bait,'x',-24.75,-15,-5,.25,3.75,[],boards,'wood');
  panel(bait,'z',-15,-24.75,-17,.25,3.75,[],boards,'wood');
  panel(bait,'z',-5.25,-24.75,-17,.25,3.75,[[-22.75,-20.25,1,2.75]],boards,'wood');
  windowX(bait,-14,-11.75,1,2.75,-17.25); windowX(bait,-8.25,-6,1,2.75,-17.25); windowZ(bait,-22.75,-20.25,1,2.75,-5.25);
  // A plank stair hugs the back wall; over the shop is the net-mender's loft.
  openSlab(bait,-15,-5,-24.75,-17,2.75,3,-13.75,-8.25,-23.5,-22,0x947950,'wood');
  for(let i=0;i<11;i++) {
    const x=-13.75+i*.5,top=.5+i*.25;
    bait(x,Math.max(.25,top-.5),-23.5,x+.5,top,-22,0xb39564,'wood');
  }
  const loftWindows:Opening[]=[[-13.5,-11.5,3.75,5.25],[-8.5,-6.5,3.75,5.25]];
  panel(bait,'x',-17.25,-15,-5,3.75,5.25,loftWindows,boards,'wood');
  panel(bait,'x',-24.75,-15,-5,3.75,5.25,[],boards,'wood');
  panel(bait,'z',-15,-24.75,-17,3.75,5.25,[],boards,'wood');
  panel(bait,'z',-5.25,-24.75,-17,3.75,5.25,[],boards,'wood');
  for(const w of loftWindows)windowX(bait,...w,-17.25);
  for(let i=0;i<9;i++) {
    bait(-15.5+i*.5,5.25+i*.25,-25,-15+i*.5,5.75+i*.25,-16.5,0x53635c,'metal');
    bait(-5-i*.5,5.25+i*.25,-25,-4.5-i*.5,5.75+i*.25,-16.5,0x53635c,'metal');
    if(i>0) for(const z of [-24.75,-17.25]) bait(-15+i*.5,5.25+(i-1)*.25,z,-5-i*.5,5.25+i*.25,z+.25,boards[i%4],'wood');
  }
  bait(-11.25,7.25,-25,-8.75,7.5,-16.5,0x6c7667,'metal');
  bait(-13.5,3,-17.25,-6.5,4,-16.75,palette.darkTeal,'wood');
  lettering('HOOK & LINE',-10,3.55,-16.742,5.9,.53,'#efdbab',[-10,3.6,-16.88],0,'bold 96px Georgia');
  shelves(bait,-13.75,-24.25); table(bait,-9.25,-21.25,2.75,1,1,palette.honey);
  place(-8.64,1.25,-20.77,.24,'green-book','blue-book');
  place(-7.56,1.25,-20.74,-.2,'blue-book');
  place(-6.89,1.25,-20.65,.84,'mug');
  const loft=onFloor(bait,3);
  table(loft,-13.75,-19.25,2.25,1,1,palette.honey);
  loft(-13.5,1.25,-19,-13,1.5,-18.5,0x66867a,'wood');
  place(-12.48,4,-18.71,-.25,'green-book');
  loft(-7.25,.25,-20.25,-6,.75,-18.25,0x7b6950,'wood');
  loft(-7.25,.75,-20.25,-6,1,-18.25,0x91a192,'wood');
  loft(-7.25,1,-18.75,-6,1.25,-18.25,palette.cream,'plaster');
  for(let i=0;i<3;i++) {
    let x=-14+i; bait(x,.25,-16.75,x+.75,1.25,-16,0x8c7051,'wood');
    bait(x,.5,-16.75,x+.75,.75,-16,palette.iron,'metal');
  }

  const garage=group('garage');
  const tin=[0x858c83,0x9ca093,0x90978e,0x989d90];
  panel(garage,'x',-17,6,15.5,.25,4.5,[[7.25,12.5,.25,3.5],[13.25,14.75,.25,2.75]],tin,'metal');
  panel(garage,'x',-26.75,6,15.5,.25,4.5,[],tin,'metal');
  panel(garage,'z',6,-26.75,-16.75,.25,4.5,[[-24,-21,1.5,3.25]],tin,'metal');
  windowZ(garage,-24,-21,1.5,3.25,6);
  panel(garage,'z',15.25,-26.75,-16.75,.25,4.5,[],tin,'metal');
  for(let z=-26.5;z< -17;z+=.75) if(z< -24 || z>=-21) garage(5.75,.25,z,6.25,4.5,z+.25,0x7c847d,'metal');
  // A freestanding parts mezzanine overlooks the tall open motor bay.
  garage(6,2.5,-26.75,15.5,2.75,-23.5,0x87938b,'metal');
  for(const x of [6.5,11.25,14.75])garage(x,.25,-24,x+.25,2.5,-23.75,palette.iron,'metal');
  for(let i=0;i<10;i++) {
    const z=-18.5-(i+1)*.5,top=.5+i*.25;
    garage(13.5,Math.max(.25,top-.5),z,15,top,z+.5,0x9d9e88,'metal');
  }
  for(const x of [6.75,8.75,11,13.25])garage(x,2.75,-23.75,x+.25,3.5,-23.5,palette.iron,'metal');
  garage(6.75,3.5,-23.75,13.5,3.75,-23.5,0xc39750,'metal');
  const garageSide:Opening[]=[[-25,-23,4.5,5.25],[-22,-20,4.5,5.25],[-19,-17.75,4.5,5.25]];
  panel(garage,'z',6,-26.75,-16.75,4.5,5.25,garageSide,tin,'metal');
  for(const w of garageSide)windowZ(garage,...w,6);
  panel(garage,'z',15.25,-26.75,-16.75,4.5,5.25,[],tin,'metal');
  for(const z of [-26.75,-17])panel(garage,'x',z,6,15.5,4.5,5.25,[],tin,'metal');
  garage(5.75,5.25,-27,15.75,5.5,-16.5,palette.rust,'metal');
  garage(6.5,3.5,-17,15,4.25,-16.5,0xac583f,'metal');
  lettering('BAY MOTOR WORKS',10.75,3.88,-16.49,7.65,.44,'#f3ddb6',[10.7,3.9,-16.7]);
  garage(7.25,2.75,-17,12.5,3.5,-16.75,0x81928b,'metal');
  garage(6.5,.25,-26,9.75,1,-25.25,palette.red,'metal');
  shelves(garage,12,-26.25); table(garage,9.75,-22,2,1.5,1,0x876a4e);
  place(10.20,1.25,-21.18,.32,'red-book','blue-book');
  place(11.26,1.25,-21.51,.84,'mug');
  const parts=onFloor(garage,2.75);
  shelves(parts,7,-26.25);
  parts(10.25,.25,-26.25,12.25,1,-25.75,palette.red,'metal');
  parts(10.25,1,-26.25,12.25,1.25,-25.75,palette.iron,'metal');
  place(11.24,3.75,-26,.09,'red-book');

  // The water tank makes the northern end of Main Street recognizable from every block.
  const tower=group('water-tower');
  const tx=-5.75,tz=-32;
  for(const dx of [-1.5,1]) for(const dz of [-1.5,1]) {
    tower(tx+dx,0,tz+dz,tx+dx+.5,6.75,tz+dz+.5,0x746c54,'metal');
  }
  for(const y of [2.25,5.25]) {
    tower(tx-1.5,y,tz-1.5,tx+1.5,y+.25,tz-1.25,0x867657,'metal');
    tower(tx-1.5,y,tz+1,tx+1.5,y+.25,tz+1.5,0x897857,'metal');
  }
  const water=new WaterTank(world,scene,tx,tz);
  world.waterFlow=water.sampleFlow.bind(water);
  world.hasWaterFlow=()=>water.hasFlow;
  lettering('WB',tx,8.36,tz+2.755,1.38,.86,'#ebd4a4',[tx,8.36,tz+2.63],0,'bold 96px Georgia');
  // In old checkpoints the tank has its original narrower shell.
  const tankName=decals[decals.length-1];

  function streetTree(x:number,z:number,h:number,variant:number) {
    const plant=group(`tree-${x}-${z}`);
    const trunk=0x79634d;
    plant(x-.25,0,z-.25,x+.25,h+.5,z+.25,trunk,'wood');
    plant(x-.75,h-.5,z-.25,x,h-.25,z+.25,trunk,'wood');
    plant(x+.25,h-.25,z-.25,x+.75,h,z+.25,trunk,'wood');
    const greens=variant ? [0x667e5c,0x71875f,0x7d9366,0x8b9c68] : [0x667e48,0x78904e,0x88a055,0x9cad62];
    const clump=(cx:number,cy:number,cz:number,r:number,col:Hue)=>{
      plant(cx-r+.25,cy,cz-r,cx+r-.25,cy+r,cz+r,col,'foliage');
      plant(cx-r,cy+.25,cz-r+.25,cx+r,cy+r,cz+r-.25,col,'foliage');
      plant(cx-r+.5,cy+r,cz-r+.25,cx+r-.25,cy+r+.5,cz+r-.5,col,'foliage');
    };
    clump(x-.75,h-.25,z,1.25,greens[0]); clump(x+1,h,z+.25,1.25,greens[1]);
    clump(x,h+.5,z-1,1,greens[1]); clump(x-.25,h+1,z+.25,1.25,greens[2]);
    clump(x+.25,h+1.5,z-.25,.75,greens[3]);
  }
  streetTree(-18,-3.5,3.5,0); streetTree(-18.5,-15,3.25,1); streetTree(-18,-24.5,3.5,0);
  streetTree(17.5,-3.75,3.25,1); streetTree(5.75,-14,2.5,0); streetTree(17.5,-19.5,3.25,0);
  streetTree(-21.5,8.75,3.25,1); streetTree(20,8.75,3.5,0); streetTree(2,-36.5,2.75,1);

  // Three live wire runs, with endpoints tracked against the destructible poles.
  const wires: { mesh: THREE.Mesh; a: THREE.Vector3; b: THREE.Vector3 }[]=[];
  const poleSites:[number,number,number][]=[[-17.25,-1.5,7.25],[3.75,-14.75,6.75],[3.75,-31,6.25],[-18,-18,6.25],[20,-1.5,7.25]];
  for(const [x,z,h] of poleSites) {
    const pole=group(`pole-${x}-${z}`);
    pole(x,0,z,x+.5,h+1,z+.5,0x79674b,'wood');
    pole(x-.75,h,z,x+1.25,h+.25,z+.5,0x896e49,'wood');
    for(const offset of [-.75,.25,1]) pole(x+offset,h+.25,z,x+offset+.25,h+.75,z+.25,0xa9b7a9,'glass');
    pole(x,h-1.5,z+.5,x+.5,h-.5,z+1,0x80908a,'metal');
  }
  const wireMat=new THREE.MeshLambertMaterial({color:0x3e4843});
  for(const [from,to] of [[0,4],[0,3],[1,2],[3,1]]) {
    for(const offset of [-.625,1.125]) {
      const [ax,az,ay]=poleSites[from], [bx,bz,by]=poleSites[to];
      const start=new THREE.Vector3(ax+offset,ay+.63,az+.12),end=new THREE.Vector3(bx+offset,by+.63,bz+.12);
      const mid=start.clone().lerp(end,.5); mid.y-=Math.min(2.25,.045*start.distanceTo(end));
      const path=new THREE.QuadraticBezierCurve3(start,mid,end);
      const mesh=new THREE.Mesh(new THREE.TubeGeometry(path,12,.023,4,false),wireMat);
      decoration.add(mesh); wires.push({mesh,a:start,b:end});
    }
  }

  const bench=group('bench');
  for(const x of [-15.75,-14.5]) bench(x,.25,-1.75,x+.25,.75,-1,palette.iron,'metal');
  bench(-16,.75,-1.75,-14,.99,-1,0x85734f,'wood');
  bench(-16,1,-1.75,-14,1.5,-1.5,0xab8c58,'wood');
  const post=group('street-post');
  post(-16.5,.25,-.75,-16.25,3,-.5,0x849187,'metal');
  post(-17.5,2.25,-.75,-15.5,2.75,-.5,palette.darkTeal,'metal');
  lettering('MAIN ST',-16.5,2.52,-.489,1.60,.26,'#e3e3c3',[-16.5,2.52,-.6]);

  const barricade=group('council-barricade');
  for(const x of [-11.75,-9.75]) {
    barricade(x-.25,.25,-1.75,x+.5,.5,-.75,0x655d4d,'wood');
    barricade(x,.5,-1.5,x+.25,1.5,-1.25,0xad8455,'wood');
  }
  barricade(-12.25,1,-1.5,-9,1.5,-1,palette.pale,'wood');
  for(let s=0;s<3;s++) {
    barricade(-12+s,1,-1.25,-11.5+s,1.25,-1,0xc2723d,'wood');
    barricade(-11.75+s,1.25,-1.25,-11.25+s,1.5,-1,0xc2723d,'wood');
  }
  for(const [x,z] of [[-8.75,-1.75],[-12.5,-.75]]) {
    const cone=group(`traffic-cone-${x}`);
    cone(x-.25,.25,z-.25,x+.5,.5,z+.5,0x5d5d4f,'wood');
    cone(x-.25,.5,z-.25,x+.25,.75,z+.25,0xdf8650,'wood');
    cone(x,.75,z,x+.25,1,z+.25,0xf5deb7,'wood');
    cone(x,1,z,x+.25,1.25,z+.25,0xd77c42,'wood');
  }
  const hydrant=group('hydrant');
  hydrant(-5,.25,-1.75,-4.5,1,-1.25,0xb85235,'metal');
  hydrant(-5.25,.5,-1.75,-4.25,.75,-1.25,0xc46643,'metal');
  hydrant(-5,1,-1.75,-4.5,1.25,-1.25,palette.honey,'metal');
  const mailbox=group('letter-box');
  mailbox(-12.25,.25,-1.5,-12,.75,-1.25,palette.iron,'metal');
  mailbox(-12.75,.75,-1.75,-11.5,1.75,-1,0x486f71,'metal');
  mailbox(-12.5,1.75,-1.75,-11.75,2,-1,0x537f7f,'metal');
  mailbox(-12.5,1.5,-1.0,-11.75,1.75,-.75,palette.cream,'metal');

  function scrub(x:number,z:number) {
    const bush=group(`scrub-${x}-${z}`);
    bush(x,0,z,x+1,.5,z+.75,0x6f8351,'foliage');
    bush(x+.25,.5,z,x+.75,.75,z+.5,0x92a264,'foliage');
    bush(x-.5,0,z+.5,x,.25,z+1,0x758858,'foliage');
    bush(x+1,0,z+.25,x+1.25,.25,z+.5,0x83925f,'foliage');
  }
  scrub(-18.75,-.5); scrub(-17.75,-8.5); scrub(16.0,-3); scrub(-19,.25);

  // An old harbor crane marks the quay behind the office, with a lattice jib and suspended hook.
  const crane=group('harbor-crane');
  const ironOxide=0x9b7653,weathered=0xb58b62;
  for(const x of [-29,-26.5]) for(const z of [-31,-28.5]) crane(x,0,z,x+.5,5.5,z+.5,0x847460,'metal');
  crane(-29.5,5.5,-31.5,-25.5,6.25,-27.5,ironOxide,'metal');
  crane(-29.25,6.25,-31.25,-27.25,8,-28.5,0x967955,'metal');
  crane(-29.5,8,-31.5,-27,8.25,-28.25,0x777761,'metal');
  crane(-29,7,-28.5,-27.5,7.75,-28.25,0x73918c,'glass');
  function truss(x0:number,y0:number,x1:number,y1:number,z:number,size:number,col:number) {
    const n=Math.ceil(Math.max(Math.abs(x1-x0),Math.abs(y1-y0))*4);
    for(let j=0;j<=n;j++) {
      const x=Math.round((x0+(x1-x0)*j/n)*4)/4,y=Math.round((y0+(y1-y0)*j/n)*4)/4;
      crane(x,y,z,x+size,y+size,z+.5,col,'metal');
    }
  }
  truss(-27,6,-20,13,-29.5,.5,ironOxide);
  truss(-28.25,7.25,-20,13.25,-29.5,.5,weathered);
  for(let i=0;i<4;i++) truss(-27.75+1.75*i,7.5+1.3*i,-25.9+1.75*i,7.1+1.75*i,-29.5,.25,ironOxide);
  crane(-20,9,-29.5,-19.75,13.5,-29.25,0x697166,'metal');
  crane(-20,8.5,-29.5,-19.75,9,-29,0x706b58,'metal');
  crane(-20.25,8.5,-29.5,-19.75,8.75,-29,0x706b58,'metal');

  // A distant ridgeline frames the bay. Simple stepped blocks keep its silhouette in the same visual language.
  const skyline: { x:number; y:number; z:number; w:number; h:number; d:number; color:number }[]=[];
  const silhouette=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>skyline.push({x,y,z,w,h,d,color});
  for(let i=0;i<92;i++) {
    const x=-102+i*2.25;
    const height=4+4.5*Math.sin(i*.13+.6)+2.3*Math.sin(i*.33)+noise(i,.2)*2.8;
    silhouette(x,-1,-76,2.3,Math.max(3,height+5),6,0x839c8a);
    const near=2.9+2.1*Math.sin(i*.17)+noise(i,4)*2;
    silhouette(x,-1,-56,2.29,near,5.2,0x738e76);
    if(i%3===0) {
      const h=1.9+noise(i,8)*2.65,z=-46-noise(i,6)*4;
      silhouette(x,0,z,.55,h,1,0x6e826b);
      silhouette(x-1.25,h*.3,z-.5,3,h*.35,2.1,0x789078);
      silhouette(x-.65,h*.65,z,1.8,h*.25,1.5,0x789078);
    }
  }
  // Low warehouses at the edges close the town into a believable small waterfront district.
  for(let i=0;i<5;i++) {
    const x=-42+i*7.5, h=2.75+noise(i,33)*2.5;
    if(x>-15) continue;
    silhouette(x,-.1,-66,6.5,h,7,[0xa39d84,0x9b8f75,0x9aa393][i%3]);
    silhouette(x-.3,h-.15,-66.3,7.1,.5,7.6,0x777e71);
  }
  const backdrop = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial(),skyline.length);
  const transform=new THREE.Object3D();
  skyline.forEach((s,i)=>{
    transform.position.set(s.x+s.w/2,s.y+s.h/2,s.z+s.d/2); transform.scale.set(s.w,s.h,s.d); transform.updateMatrix();
    backdrop.setMatrixAt(i,transform.matrix); backdrop.setColorAt(i,new THREE.Color(s.color));
  });
  decoration.add(backdrop);

  const bell = new THREE.Vector3(-7.5,1.25,-5.65);
  const bellObj=new THREE.Group();
  const baseMat=new THREE.MeshLambertMaterial({color:0x363f38});
  const brassMat=new THREE.MeshStandardMaterial({color:0xdda447,metalness:.36,roughness:.44});
  function bellTier(radius:number,top:number,y:number,height:number,mat:THREE.Material) {
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(top,radius,height,12),mat);
    mesh.position.y=y; mesh.castShadow=true; bellObj.add(mesh);
  }
  bellTier(.24,.24,.04,.08,baseMat); bellTier(.21,.15,.115,.09,brassMat);
  bellTier(.15,.06,.195,.07,brassMat); bellTier(.045,.045,.255,.055,brassMat);
  bellObj.position.copy(bell); decoration.add(bellObj);
  let accumulated=1;
  let bellSpeed=0;
  // Keep the order of existing place settings stable for saved games.
  const originalGroups=legacyRestore?world.groupCellCounts():null;
  furnishTown(group,place);
  buildSignalStation(group('signal-station'));
  const restoreDistrict=()=>{
    if(originalGroups){
      const restored=world.groupCellCounts();
      const skip:Box=()=>{};
      furnishTown(id=>originalGroups.get(id)===restored.get(id)?group(id):skip,()=>{});
    }
    buildSignalStation(group('signal-station'));
  };
  labelAndSetStation(lettering,place);
  // Loose editions from the press have blown into the tank's east and south outfalls.
  place(-1.50,0,-31.75,-.30,'loose-page');
  place(1.50,0,-31.50,.49,'loose-page');
  place(2.75,0,-32.25,-.69,'newspaper');
  place(.32,0,-32.00,-.13,'blue-book');
  place(.49,0,-31.85,.21,'loose-page');
  place(-5.85,.25,-26.82,-.27,'newspaper');
  place(-5.12,.25,-27.41,.39,'loose-page');
  place(-6.39,.25,-25.61,.23,'green-book');
  const props=new BreakableProps(world,scene,settings);
  return {
    bell,
    water,
    props,
    restoreDistrict,
    getBellState:()=>({y:bell.y,speed:bellSpeed}),
    setBellState(state:{y:number;speed:number}) {
      bell.y=state.y;bellSpeed=state.speed;bellObj.position.copy(bell);
      accumulated=1;
    },
    update(dt:number) {
      water.update(dt);
      props.update(dt);
      accumulated+=dt;
      if(dt===0 || accumulated>.12) {
        if(dt===0){
          const oldTank=!world.solidAt(tx,9.37,tz+2.6)&&world.solidAt(tx,9.37,tz+2.1);
          tankName.mesh.position.z=tz+(oldTank?2.255:2.755);
          tankName.anchor.z=tz+(oldTank?2.13:2.63);
        }
        for(const {mesh,anchor} of decals) mesh.visible=world.solidAt(anchor.x,anchor.y,anchor.z);
        for(const {mesh,a,b} of wires) mesh.visible=world.solidAt(a.x,a.y,a.z)&&world.solidAt(b.x,b.y,b.z);
        accumulated=0;
      }
      if(bell.y>0 && !world.solidAt(bell.x,bell.y-.025,bell.z)) {
        bellSpeed+=9.8*dt;
        const next=Math.max(0,bell.y-bellSpeed*dt);
        if(world.solidAt(bell.x,next-.025,bell.z)) {bell.y=Math.ceil(next*4)/4;bellSpeed=0;}
        else bell.y=next;
        bellObj.position.copy(bell);
      } else bellSpeed=0;
    },
    dispose() {
      water.dispose();
      props.dispose();
      scene.remove(decoration);
      const materials=new Set<THREE.Material>();
      decoration.traverse(child=>{
        if(child instanceof THREE.Mesh) {
          child.geometry.dispose();
          for(const m of Array.isArray(child.material)?child.material:[child.material]) materials.add(m);
          if(child instanceof THREE.InstancedMesh) child.dispose();
        }
      });
      for(const m of materials) m.dispose();
      for(const tex of textures) tex.dispose();
    }
  };
}
