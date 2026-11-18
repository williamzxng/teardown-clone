import {relativeBox, type RoomBox, type RoomLabel, type RoomPlace} from './interiors';
import type {MaterialKind, VoxelWorld} from './voxel';

type Ground=(x:number,z:number,ex:number,ez:number,color:number,height?:number)=>void;
type Silhouette=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void;
type Bay=[left:number,right:number,sill:number,head:number];
const pine=0xb08a61, darkWood=0x775d48, iron=0x485b5b, ivory=0xe7d7b4, glass=0x8eb3b1;
const moss=0x567a5c, teal=0x447e7a, ochre=0xc79a52, berry=0xac5847, marine=0x476a82;
const grocerX=-28.50,grocerZ=-51.25, laundryX=-17.75,laundryZ=-50.50;
const bakeryX=12,bakeryZ=-52.5;
const cottages=[{x:-26,z:-61.5,sage:true},{x:-15.5,z:-61.5,sage:false}];

function noise(i:number,j:number){const n=Math.sin(i*127.1+j*311.7)*43758.5453;return n-Math.floor(n);}

export function paintJuniperRow(ground:Ground) {
  // A service street behind the shops returns to the old intersection along Bay Press.
  const asphalt=0x696e6c, lane=0x81827b, footpath=0xbdb9a7;
  ground(-36,-41.75,4,-35.75,asphalt,.016);
  ground(-36,-55.5,-30,.25,asphalt,.016);ground(-36,.25,-31,7.25,0x686b69,.015);
  ground(-4,-55.5,3,-41.75,asphalt,.016);ground(-36,-55.5,15,-51.75,lane,.018);
  ground(-30,-51.75,-4,-41.75,footpath,.015);ground(3,-51.75,13,-42.75,0xb6a791,.014);
  ground(-30,-56.8,14.5,-55.5,footpath,.019);ground(-8.75,-51.75,-6.25,-41.75,0xa8a396,.021);
  ground(-7.5,-35.75,-4,-33.75,0xa39981,.014);
  for(let x=-31;x<-3;x+=4.5)ground(x,-38.87,x+2,-38.72,0xc7b77d,.025);
  for(let z=-35;z<-2;z+=4.5)ground(-33.08,z,-32.92,z+2,0xc7b77d,.025);
  for(let x=-20.8;x<-17.3;x+=.75)ground(x,-41.15,x+.4,-39.8,0xd8d0b5,.026);
  for(let z=-50.8;z<-39.5;z+=4)ground(-.55,z,-.4,z+1.65,0xcbb77d,.025);
  for(let x=-29.7;x<-4.1;x+=1.6){ground(x,-42.18,x+.046,-41.75,0xa7a693,.023);ground(x,-56.76,x+.04,-55.5,0xa7a693,.024);}
  for(const [x,z] of [[-23.75,-57.25],[-12.5,-57.25]])ground(x,z,x+2,z+1,0xc6b99f,.022);
  for(let i=0;i<160;i++){
    const x=-35.5+noise(i,53)*37,z=-55.45+noise(i,71)*19.5;
    if((z>-51.75&&z<-41.75&&x>-30&&x<-4)||(z>-41.75&&z<-35.75)||(z<-52.2)){
      const w=.05+noise(i,42)*.18;ground(x,z,x+w,z+w*.49,z>-41.75||z<-52.2?0x797c76:0xb6b29c,.029);
    }
  }
}

// Build the wall around openings, then inset glass, mullions and a projecting sill.
function wall(b:RoomBox,at:number,w:number,h:number,bays:Bay[],colors:number[],kind:MaterialKind,trim:number) {
  const brick=kind==='brick';
  for(let iy=1;iy<Math.round(h*4);iy++) {
    const y=iy*.25;
    const strip=(l:number,r:number)=>{
      if(!brick){if(r>l)b(l,y,at,r,y+.25,at+.25,colors[Math.floor(iy/2)%colors.length],kind);return;}
      for(let x=l;x<r;){const e=Math.min(r,x+(x===l&&iy%2?.5:1));b(x,y,at,e,y+.25,at+.25,colors[Math.floor(noise(x,iy)*colors.length)],kind);x=e;}
    };
    let left=0;
    for(const [l,r,sill,head] of bays){if(y<sill||y>=head)continue;strip(left,l);left=r;}
    strip(left,w);
  }
  for(const [l,r,sill,head] of bays){
    if(sill<=.25)continue;
    b(l,sill,at,r,head,at+.25,glass,'glass');b(l,sill,at-.25,r,sill+.25,at+.50,trim,'wood');
    b(l,head-.25,at,r,head,at+.25,trim,'wood');
    if(r-l>=2){const mid=Math.round((l+r)*2)/4;b(mid,sill,at,mid+.25,head,at+.25,trim,'wood');}
  }
}
const sides=(b:RoomBox):RoomBox=>(x,y,z,ex,ey,ez,c,m)=>b(z,y,x,ez,ey,ex,c,m);
function shell(b:RoomBox,w:number,d:number,h:number,front:Bay[],back:Bay[],side:Bay[],colors:number[],kind:MaterialKind,trim:number) {
  b(0,0,0,w,.25,d,0xac9f86,'stone');
  wall(b,0,w,h,back,colors,kind,trim);wall(b,d-.25,w,h,front,colors,kind,trim);
  wall(sides(b),0,d,h,side,colors,kind,trim);wall(sides(b),w-.25,d,h,side,colors,kind,trim);
}
function table(b:RoomBox,x:number,z:number,w:number,d:number,y:number,c:number) {
  for(const a of [x,x+w-.25])for(const f of [z,z+d-.25])b(a,.25,f,a+.25,y,f+.25,darkWood,'wood');
  b(x,y,z,x+w,y+.25,z+d,c,'wood');
}
function produce(b:RoomBox,x:number,z:number,rind:number,leaf:number){
  b(x,.25,z,x+1.25,.5,z+1,darkWood,'wood');
  b(x,.5,z,x+1.25,1,z+.25,pine,'wood');b(x,.5,z+.75,x+1.25,.75,z+1,pine,'wood');
  for(const a of [x,x+1])b(a,.5,z,a+.25,1,z+1,pine,'wood');
  for(let i=0;i<3;i++)for(let j=0;j<2;j++)b(x+.25+i*.25,.5,z+.25+j*.25,x+.5+i*.25,1+((i+j)%3===0?.25:0),z+.5+j*.25,(i+j)%4?rind:leaf,'foliage');
}
function grocer(box:RoomBox) {
  const b=relativeBox(box,grocerX,0,grocerZ),w=10,d=8;
  shell(b,w,d,3.75,[[.75,3.5,1,2.75],[4,6.25,1,2.75],[7.25,9.25,.25,2.75]],[[1,2.75,.25,2.75],[6.5,8.75,1.25,2.75]],[[2,4.25,1,2.75]],[0xd3b77b,0xdabf83,0xd7b97c],'wood',moss);
  b(-.25,3.5,-.25,10.25,3.75,8.25,0x6d705d,'metal');b(0,3.75,7.75,10,4,8.25,moss,'wood');
  b(1.25,4,7.75,8.75,4.75,8.25,moss,'wood');b(1.5,4.75,7.75,8.5,5,8.25,ivory,'wood');
  // Projecting striped canvas and filled timber fruit crates form the outdoor shopfront.
  for(let i=0;i<12;i++){
    const x=.50+i*.75,c=i%2?0xebdbb3:0x768f60;
    b(x,3.25,8,x+.75,3.50,9,c,'wood');b(x,3,8.75,x+.75,3.25,9.5,c,'wood');
    b(x,2.75,9.25,x+.75,3.25,9.50,c,'wood');
  }
  for(const x of [.5,5.75])b(x,.25,9.0,x+.25,3.0,9.25,moss,'wood');
  produce(b,.75,8.25,0xc76141,0x7f9a58);produce(b,2.25,8.25,0xdbad4c,0xc08445);produce(b,3.75,8.25,0x839b58,0x978b52);
  // Dry-goods shelving, preserving jars and the cashier's check stand.
  for(const x of [3.5,6.25]){
    for(const a of [x,x+2.25])b(a,.25,.5,a+.25,2.5,1.25,moss,'wood');
    for(let j=0;j<3;j++){
      const y=.5+j*.75;b(x,y,.5,x+2.5,y+.25,1.25,pine,'wood');
      for(let i=0;i<4;i++){const a=x+.25+i*.5;b(a,y+.25,.75,a+.25,y+.75,1,[0xbd794a,0x909e77,0xe1ca8d,0xae6656][(i+j)%4],'wood');if(i%2===0)b(a,y+.25,1,a+.25,y+.5,1.25,ivory,'paper');}
    }
  }
  b(.5,.25,3,.75,1.25,6.0,moss,'wood');b(.5,.25,3,2,1.25,3.5,moss,'wood');
  b(.5,1.25,3,2.25,1.5,6.25,0xba9972,'wood');b(1,1.5,4.75,1.75,1.75,5.75,iron,'metal');
  b(1,1.75,5,1.50,2.0,5.75,teal,'metal');b(1,2,5.25,1.25,2.25,5.75,ivory,'glass');
  for(const [x,z] of [[4,3.5],[4,5]])produce(b,x,z,0xbd7859,0xa69458);
}

function laundry(box:RoomBox) {
  const b=relativeBox(box,laundryX,0,laundryZ);
  shell(b,8.5,7.25,3.75,[[.75,2.50,.25,2.75],[3,5,1,2.75],[5.5,7.75,1,2.75]],[[.75,2.50,.25,2.75],[4.5,6.5,1.5,3]],[[2.75,4.75,1.25,2.75]],[0x9eb5ae,0xa7bcb1],'plaster',marine);
  b(-.25,3.50,-.25,8.75,3.75,7.5,0x6f8785,'metal');b(0,3.75,7.0,8.5,4.25,7.5,marine,'wood');
  b(.50,4.25,7.0,8,4.50,7.5,ivory,'wood');b(1.25,4.50,7.0,7.25,4.75,7.50,marine,'wood');
  b(0,2.75,7.25,8.5,3,7.75,0xb57252,'metal');b(0,3,7.50,8.5,3.25,7.75,ivory,'metal');
  // Front-loading machines face the aisle. Each has a beveled enamel door, drum and coin slot.
  for(let i=0;i<3;i++){
    const x=3+i*1.5;
    b(x,.25,.5,x+1.25,1.75,2,0xe7dfc5,'metal');b(x,1.50,1.75,x+1.25,1.75,2,marine,'metal');
    b(x+.25,.25,1.75,x+1,1.50,2,marine,'metal');b(x,.50,1.75,x+1.25,1.25,2,marine,'metal');
    b(x+.25,.50,1.75,x+1,1.25,2,0x829da4,'glass');b(x+.25,1,1.75,x+.50,1.25,2,0xafc2bc,'glass');
    b(x+1,.75,2,x+1.25,1,2.25,ivory,'metal');b(x+.25,1.50,1.75,x+.50,1.75,2,ochre,'metal');
  }
  table(b,5.50,4.25,2.25,1.25,1,0xc6b28f);
  for(let i=0;i<3;i++)b(6.75,1.25+i*.25,4.5,7.5,1.5+i*.25,5,[ivory,0x8ea5a7,ivory][i],'wood');
  for(const z of [2.75,4.75])b(.5,.25,z,1,.75,z+.25,iron,'metal');
  b(.5,.75,2.50,1.25,1,5.25,0xad8665,'wood');b(.5,1,2.50,.75,1.50,5.25,pine,'wood');
  b(2.75,.25,5.25,3.5,.5,6.25,iron,'metal');b(2.5,.5,5,3.75,1,6.50,0x8e9f9a,'metal');
  b(2.75,1,5.25,3.5,1.25,6.25,ivory,'wood');
}

function bakery(box:RoomBox) {
  // The storefront faces west onto the lane, visible from Main Street behind Harbour House.
  const b:RoomBox=(x,y,z,ex,ey,ez,c,m)=>box(bakeryX-ez,y,bakeryZ+x,bakeryX-z,ey,bakeryZ+ex,c,m);
  shell(b,9,8.25,4,[[.75,2.75,1,3],[3.50,5.50,.25,3],[6.25,8.25,1,3]],[[.75,2.50,.25,2.75],[5.5,7.5,1.5,3]],[[2,4,1.25,3]],[0xa75e48,0xb16b4e,0xaa634b,0xba7154],'brick',ivory);
  b(-.25,3.75,-.25,9.25,4,8.5,0x847763,'stone');b(0,4,7.75,9,4.5,8.25,berry,'brick');
  b(.5,4.5,7.75,8.5,4.75,8.25,ivory,'stone');b(1,3,8.25,8,3.75,8.50,0x6d483a,'wood');
  for(let i=0;i<6;i++){
    const y=4+i*.5,col=i%2?0xaa6449:0xb47154;b(6,y,.75,7.5,y+.50,2,col,'brick');
  }
  b(5.75,7,.5,7.75,7.25,2.25,ivory,'stone');b(6,7.25,.75,7.50,7.50,2,0x785e50,'brick');
  // Old brick oven with a stepped mouth, ash lip and split firewood on the right.
  b(4.5,.25,.50,7.75,1,2.25,0x8f7056,'brick');b(4.5,1,.5,5,2.25,2.25,berry,'brick');
  b(7.25,1,.5,7.75,2.25,2.25,berry,'brick');b(5,1,.5,7.25,2.25,1.25,0x574f44,'stone');
  b(4.75,2,.50,7.5,2.50,2.25,berry,'brick');b(5.25,2.50,.5,7,2.75,2,0xa76f52,'brick');
  b(4.5,.75,2.25,7.75,1,2.75,0xb7a088,'stone');
  for(let i=0;i<3;i++)b(7.75,.25+i*.25,2.5,8.50,.5+i*.25,3.50,i%2?pine:darkWood,'wood');
  // A bread counter and a flour-dusted work bench leave a through aisle to the service entrance.
  b(.5,.25,4,.75,1.25,6.50,darkWood,'wood');b(2.5,.25,4,2.75,1.25,6.50,darkWood,'wood');
  b(.5,1.25,4,2.75,1.5,6.75,pine,'wood');
  for(const z of [4.5,5.50])for(const x of [.75,1.75]){
    b(x,1.5,z,x+.75,1.75,z+.5,0xba7c45,'wood');b(x+.25,1.75,z,x+.5,2,z+.5,0xe3b879,'wood');
  }
  table(b,6.25,4.25,2.0,2.0,1,0xb99e78);
  b(7.25,1.25,4.50,8,1.5,5.25,ivory,'stone');b(7,1.50,4.50,8,1.75,4.75,pine,'wood');
  b(.25,1.75,1.25,.75,2.0,3.50,darkWood,'wood');
  for(let i=0;i<3;i++)b(.25,2,1.25+i*.75,.75,2.5,1.75+i*.75,i%2?ivory:ochre,'ceramic');
}

function cottage(box:RoomBox,x:number,z:number,sage:boolean) {
  const b=relativeBox(box,x,0,z),w=7.5,d=5,roof=sage?0x526c66:0x59697a;
  const siding=sage?[0x849e87,0x8ba48c,0x829b80]:[0xbc8872,0xc59179,0xc18b72];
  const front:Bay[]=sage?[[.75,2.5,1,2.5],[3,4.5,.25,2.5],[5,6.75,1,2.5]]:[[.75,2.75,1,2.5],[3.25,4.75,.25,2.5],[5.25,6.75,1,2.5]];
  shell(b,w,d,3,front,[[.75,2.25,1.25,2.50],[5,6.5,1.25,2.5]],[[2,3.5,1,2.5]],siding,'wood',ivory);
  // Each course has an eave, a ridge and a solid triangular gable at its ends.
  for(let i=0;i<6;i++) {
    const y=3+i*.25,a=-.50+i*.5;b(-.5,y,a,8,y+.25,a+.75,roof,'metal');
    b(-.50,y,d-a-.75,8,y+.25,d-a,roof,'metal');
    if(i>0)for(const gx of [0,7.25])b(gx,y-.25,a+.25,gx+.25,y,d-a-.25,siding[i%3],'wood');
  }
  b(0,4.5,2.25,7.50,4.75,2.75,roof,'metal');
  const chimney=sage?5.75:.75;b(chimney,3.25,.75,chimney+.75,5.25,1.5,berry,'brick');
  b(chimney-.25,5.25,.5,chimney+1,5.50,1.75,0xa67b66,'stone');
  b(2.75,0,5,5,.25,5.75,0xb5ab98,'stone');b(2.50,2.50,4.75,5.25,2.75,6,roof,'wood');
  for(const px of [2.50,5])b(px,0,5.5,px+.25,2.50,5.75,ivory,'wood');
  for(const px of [.5,5]){b(px,.75,5,px+1.50,1,5.5,darkWood,'wood');for(let j=0;j<3;j++)b(px+.25+j*.5,1,5,px+.5+j*.5,1.25,5.25,j%2?siding[1]:ochre,'foliage');}
  if(sage){
    // A bed with headboard and striped quilt, galley cooker and sink.
    b(.50,.25,.50,2.25,.75,2.75,pine,'wood');b(.5,.75,.5,2.25,1,2.75,ivory,'wood');
    b(.5,1,.5,2.25,1.5,.75,darkWood,'wood');b(.75,1,.75,2,1.25,1.25,ivory,'wood');
    for(let j=0;j<3;j++)b(.5,1,1.25+j*.5,2.25,1.25,1.75+j*.5,j===1?ochre:moss,'wood');
    table(b,2.50,.5,1,1,.75,pine);
    b(4.5,.25,.5,7,1.25,1.5,0x718f81,'wood');b(4.5,1.25,.5,7,1.5,1.5,ivory,'stone');
    b(5,1.5,.75,5.75,1.75,1.25,iron,'metal');b(6,1.25,1.25,6.75,1.50,1.5,iron,'metal');
    b(6.25,1.50,.5,6.50,2,1,iron,'metal');
  }else{
    // A flowered couch and rug face a brick hearth; the front room doubles as a writing studio.
    b(.25,.25,2,.75,1.5,4,berry,'brick');b(.75,.25,2,1.25,.50,4,0xa88c72,'stone');
    b(.75,.5,2,.99,1.25,2.5,berry,'brick');b(.75,.5,3.5,.99,1.25,4,berry,'brick');
    b(.5,1.25,2,1.25,1.5,4,darkWood,'wood');
    b(4.75,.25,.50,7,.75,1.5,darkWood,'wood');b(4.50,.75,.5,7,.99,1.75,0x708a92,'wood');
    b(4.5,1,.50,7,1.50,.75,0x80999d,'wood');for(const px of [4.5,6.75])b(px,1,.75,px+.25,1.25,1.5,0x8b9a98,'wood');
    table(b,4.75,2.25,1.75,.75,.50,pine);table(b,1.5,.5,2.25,1.25,1,pine);
    b(2.25,.25,1.75,3,.75,2.50,0xa47d5c,'wood');b(2.25,.75,2.25,3,1.25,2.50,0xa47d5c,'wood');
  }
}

function gardens(b:RoomBox) {
  // Shared allotment and potting shed, beside a clothesline between the two homes.
  for(const x of [-3.25,-.75,1.75]){
    b(x,0,-60.50,x+1.75,.25,-58,darkWood,'wood');b(x,.25,-60.5,x+.25,.5,-58,pine,'wood');
    b(x+1.5,.25,-60.5,x+1.75,.5,-58,pine,'wood');
    for(let j=0;j<3;j++)for(let i=0;i<2;i++){
      const a=x+.50+i*.50,z=-60.25+j*.75;b(a,.25,z,a+.25,.5,z+.50,0x627f52,'foliage');
      b(a,.50,z+.25,a+.25,.75,z+.50,[ochre,0xae6d4a,0x82985b][j],'foliage');
    }
  }
  for(const x of [-4.5,-2,1,3.75,6.25])b(x,0,-61.75,x+.25,1.25,-61.5,darkWood,'wood');
  for(const y of [.25,.75])b(-4.50,y,-61.75,6.5,y+.25,-61.5,pine,'wood');
  for(const x of [4.75,6.50])b(x,0,-60.50,x+.25,2.75,-60.25,moss,'wood');
  b(4.50,2.75,-60.75,7,3,-59.25,0x788d74,'metal');b(4.50,1,-60.25,7,1.25,-59.50,pine,'wood');
  b(4.75,1.25,-60,5.25,1.75,-59.50,berry,'ceramic');b(5.75,1.25,-60,6.50,1.50,-59.5,moss,'metal');
  for(const x of [-17.75,-16.50])b(x,0,-61,x+.25,2.50,-60.75,darkWood,'wood');
  b(-17.75,2.50,-61,-16.25,2.75,-60.75,iron,'metal');b(-17.50,1.50,-61,-17,2.50,-60.75,ivory,'wood');
  b(-17,1.75,-61,-16.50,2.50,-60.75,marine,'wood');
  // A tall pollarded street tree and a battered lamp punctuate the inner corner.
  b(-7.75,0,-44.50,-7.25,3.50,-44,darkWood,'wood');
  for(const [x,y,z,c] of [[-8.75,2.75,-45.25,0x6c855c],[-7.25,3,-44.75,0x7d915f],[-8.25,3.5,-44.5,0x83965f]]){
    b(x,y,z,x+1.75,y+1,z+1.5,c,'foliage');b(x+.25,y+1,z+.25,x+1.5,y+1.25,z+1.25,c,'foliage');
  }
  b(-28.50,0,-42.25,-28.25,3.5,-42,iron,'metal');b(-28.5,3.5,-42.25,-27.75,3.75,-42,iron,'metal');
  b(-28,3.25,-42.50,-27.50,3.50,-42,ivory,'glass');
  b(-6.5,0,-42.25,-6.25,2.75,-42,iron,'metal');b(-7.75,2.25,-42.25,-4.75,2.75,-42,moss,'metal');
}

/** Old saves can contain rubble hauled into this district. Keep occupied cells and fill the remainder. */
export function buildJuniperRow(world:VoxelWorld, keepExisting=false) {
  const added=keepExisting?new Set<string>():null;
  const group=(id:string):RoomBox=>{
    const put:RoomBox=(a,b,c,d,e,f,color,material='wood')=>world.box(a,b,c,d,e,f,color,material,id);
    if(!added)return put;
    return (a,b,c,d,e,f,color,material)=>{
      const end=Math.round(d*4);
      for(let y=Math.round(b*4);y<Math.round(e*4);y++)for(let z=Math.round(c*4);z<Math.round(f*4);z++){
        let start=end;
        for(let x=Math.round(a*4);x<=end;x++){
          const key=`${x},${y},${z}`;
          const writable=x<end&&(added.has(key)||!world.solidAt(x/4+.125,y/4+.125,z/4+.125));
          if(writable){added.add(key);start=Math.min(start,x);}
          else if(start<x){put(start/4,y/4,z/4,x/4,(y+1)/4,(z+1)/4,color,material);start=end;}
        }
      }
    };
  };
  grocer(group('juniper-grocer'));laundry(group('juniper-laundry'));bakery(group('juniper-bakery'));
  for(const {x,z,sage} of cottages)cottage(group(sage?'juniper-cottage-sage':'juniper-cottage-coral'),x,z,sage);
  gardens(group('juniper-gardens'));
}

export function labelAndSetJuniperRow(label:RoomLabel,place:RoomPlace){
  label('FINCH GROCERS',grocerX+5,4.37,grocerZ+8.255,6.85,.45,'#f5e8c8',[grocerX+5,4.37,grocerZ+8.13],0,'900 96px Georgia');
  label('SPIN CYCLE',laundryX+4.25,4.0,laundryZ+7.505,6.10,.31,'#f6e6c3',[laundryX+4.25,4,laundryZ+7.38]);
  label('DAYBREAK BAKERY',bakeryX-8.505,3.38,bakeryZ+4.5,6.48,.43,'#efdfb8',[bakeryX-8.38,3.38,bakeryZ+4.5],-Math.PI/2,'900 96px Georgia');
  label('JUNIPER ROW',-6.25,2.50,-41.995,2.60,.25,'#efdfbb',[-6.25,2.50,-42.12]);
  place(grocerX+1.53,1.5,grocerZ+3.70,.15,'green-book','loose-page');
  place(laundryX+5.91,1.25,laundryZ+4.86,-.20,'newspaper');
  place(bakeryX-5.65,1.25,bakeryZ+6.90,.16,'mug');
  place(cottages[0].x+2.97,1,cottages[0].z+.96,-.14,'red-book');
  place(cottages[1].x+5.64,.75,cottages[1].z+2.64,-.25,'blue-book');
  place(cottages[1].x+3,1.25,cottages[1].z+.99,.21,'loose-page');
}

export function neighborhoodHorizon(s:Silhouette){
  // Back gardens give way to tree belts, rooftops and grassy uplands outside the playable streets.
  for(let i=0;i<46;i++){
    const x=-69+i*3.25,z=-77+noise(i,3)*2.25,h=1.75+noise(i,7)*3;
    s(x,0,z,.50,h,1,0x74846a);s(x-.75,.5+h*.41,z-.50,2.15,h*.6,2.2,0x839574);
    if(i%3===0){s(x-1,0,z+1.5,3.25,2.75,3.5,i%2?0xb6a993:0xaa9d8b);s(x-1.30,2.75,z+1.25,3.8,.40,4,0x808978);s(x-.80,3.15,z+1.60,2.8,.45,3.3,0x808978);}
  }
  for(let i=0;i<22;i++){
    const z=-76+i*2.75,h=2+2*Math.sin(i*.33)+noise(i,8)*1.2;
    s(-75,-.15,z,7,h,3.25,0x83937e);
    if(i%4===0){s(-61,0,z,6,3,7,0xa99885);s(-61.25,3,z-.25,6.50,.45,7.50,0x7d8774);}
  }
  for(let i=0;i<18;i++){
    const z=-78+i*3.25,h=2+2.25*noise(i,4);
    s(61,0,z,6,h,3.5,0x84967b);s(58,h*.46,z+.50,4,h*.60,2.5,0x8fa082);
    if(i%5===0){s(54,0,z,4.25,2.5,5.25,0xaf9d89);s(53.75,2.5,z-.25,4.75,.4,5.75,0x7d8878);}
  }
}
