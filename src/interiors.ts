import type { MaterialKind } from './voxel';
import type { PropKind } from './prop-models';

export type RoomBox=(x:number,y:number,z:number,ex:number,ey:number,ez:number,color:number,material?:MaterialKind)=>void;
export type RoomPlace=(x:number,base:number,z:number,yaw:number,...items:PropKind[])=>void;
export type RoomLabel=(text:string,x:number,y:number,z:number,width:number,height:number,color:string,anchor:[number,number,number],yaw?:number,font?:string)=>void;

const walnut=0x875e46,pine=0xb38c61,iron=0x485859,cream=0xe4d5b2,sea=0x58857c,oxide=0xad6047;
const ink=0x40545a;
export function relativeBox(box:RoomBox,x:number,y:number,z:number):RoomBox {
  return (a,b,c,d,e,f,color,m)=>box(x+a,y+b,z+c,x+d,y+e,z+f,color,m);
}
function bench(b:RoomBox,x:number,z:number,w:number,d:number,cloth:number) {
  for(const leg of [x+.25,x+w-.5])b(leg,0,z+.25,leg+.25,.5,z+d-.25,walnut,'wood');
  b(x,.5,z,x+w,.75,z+d,cloth,'wood');
  b(x,.75,z,x+w,1.25,z+.25,cloth,'wood');
}
function desk(b:RoomBox,x:number,z:number,w:number,d:number,color:number) {
  for(const a of [x,x+w-.25])for(const k of [z,z+d-.25])b(a,0,k,a+.25,.75,k+.25,iron,'metal');
  b(x,.75,z,x+w,1,z+d,color,'wood');
}
function chair(b:RoomBox,x:number,z:number,color:number) {
  b(x+.25,0,z+.25,x+.50,.5,z+.5,iron,'metal');
  b(x,.5,z,x+.75,.75,z+.75,color,'wood');
  b(x,.75,z+.5,x+.75,1.25,z+.75,color,'wood');
}
function drawers(b:RoomBox,x:number,z:number,w:number,rows:number,color:number) {
  b(x,0,z,x+w,rows*.5+.25,z+.75,color,'wood');
  for(let j=0;j<rows;j++){
    b(x+.25,.25+j*.5,z+.75,x+w-.25,.50+j*.5,z+1,pine,'wood');
    b(x+w*.5-.125,.25+j*.5,z+1,x+w*.5+.125,.5+j*.5,z+1.25,iron,'metal');
  }
}
function printShop(group:(s:string)=>RoomBox,place:RoomPlace) {
  const x=-30,z=-22.5, shell=group('bay-press');
  for(let level=0;level<4;level++){
    const y=.25+level*3,b=relativeBox(shell,x,y,z);
    if(level===0){
      // Rotary press with separate drum housings, an infeed roll and a delivery tray.
      b(4,0,3.5,7.75,.5,5.25,iron,'metal');
      for(const a of [4.25,6.25]){
        b(a,.5,3.5,a+1,1.5,5.25,sea,'metal');
        b(a+.25,1.5,3.75,a+.75,1.75,5,sea,'metal');
        b(a+.25,.75,5.25,a+.75,1.25,5.5,0x90988c,'metal');
      }
      b(5.25,.75,3.75,6.25,1.25,5,0xc4bca5,'paper');
      b(7.25,.75,3.75,8.25,1,5.25,0xa69c83,'metal');
      place(x+7.83,y+1,z+4.47,.14,'newspaper','newspaper');
      b(8.75,0,1,9.5,1.50,2.25,oxide,'metal');
      b(8.75,1.5,1,9.5,1.75,2.25,iron,'metal');
    } else if(level===1){
      // Type cases contain individually removable brass and wooden sorts.
      desk(b,4.25,3.5,3.75,1.50,walnut);
      for(let row=0;row<2;row++)for(let col=0;col<6;col++)
        b(4.5+col*.5,1,3.75+row*.5,4.75+col*.5,1.25,4+row*.5,[0xba9868,0x796851,0xa89e81][(row+col)%3],'metal');
      drawers(b,7.25,1,2,3,walnut);
      place(x+4.43,y+1,z+4.57,-.16,'loose-page');
    } else if(level===2){
      // Photographic darkroom, enlarger, negative carriers and three developer baths.
      desk(b,4.25,3.25,3.75,1.5,0x677570);
      b(4.75,1,3.5,5,2.25,3.75,iron,'metal');
      b(4.75,2,3.5,5.50,2.25,4.25,iron,'metal');
      b(5.0,1.75,3.75,5.5,2,4.25,0x303f42,'metal');
      for(let j=0;j<3;j++){
        const px=5.75+j*.75;
        b(px,1,3.5,px+.5,1.25,4.5,cream,'ceramic');
        b(px,1.25,3.75,px+.5,1.50,4.25,[0x658281,0x88948b,0x73918a][j],'glass');
      }
      b(8.5,1.75,.25,9.25,2.25,.5,0xb86047,'glass');
      b(6.25,1.75,.25,8.25,2,.50,iron,'metal');
      for(let i=0;i<3;i++)b(6.50+i*.50,1.25,.50,6.75+i*.50,1.75,.75,[0xadb1a7,0xe3d6b8,0x969a88][i],'paper');
    } else {
      // Chief editor's desk, typewriter, proof board and bound back issues.
      desk(b,4.5,3.5,3.25,1.25,pine);
      b(5,1,3.75,6,1.25,4.5,ink,'metal');
      b(5,1.25,3.75,6,1.50,4,iron,'metal');
      b(5.25,1.5,3.75,6,1.75,4,cream,'paper');
      chair(b,5.5,5,sea);
      b(6.25,1,.25,9.25,2.5,.50,walnut,'wood');
      for(let i=0;i<4;i++)b(6.5+i*.625,1.5,.5,7+i*.625,2.25,.75,i===1?0x87a499:cream,'paper');
      place(x+6.75,y+1,z+4.12,.03,'newspaper','loose-page');
      place(x+4.9,y+1.75,z+1.10,.10,'red-book');
    }
  }
}

function harbourApartments(group:(s:string)=>RoomBox,place:RoomPlace) {
  const x=5.5,z=-39.5,shell=group('harbour-flats');
  for(let level=0;level<5;level++){
    const y=.25+level*3,b=relativeBox(shell,x,y,z);
    if(level===0){
      bench(b,5.75,1,3,1,0x8a9d83);
      // Tile-faced postboxes and umbrella stand in the apartment lobby.
      b(3.5,.5,.25,6,2.25,.5,walnut,'wood');
      for(let j=0;j<2;j++)for(let i=0;i<4;i++)
        b(3.75+i*.5,.75+j*.75,.5,4+i*.5,1.25+j*.75,.75,(i+j)%3?0xb9a579:cream,'metal');
      b(8.5,0,7.75,9.25,.75,8.5,0x6d9185,'ceramic');
      for(const a of [8.5,9])b(a,.75,8,a+.25,1.5,8.25,iron,'metal');
      b(8.75,0,4,9.25,.75,4.5,walnut,'wood');b(8.5,.75,3.75,9.5,1,4.75,pine,'wood');
      place(x+8.98,y+1,z+4.23,-.22,'newspaper');
    }else if(level===1){
      // Quilt, pillows, headboard and dresser give the first flat a proper bedroom.
      b(5.75,0,3,8.75,.50,5.25,walnut,'wood');
      b(5.75,.5,3,8.75,.75,5.25,cream,'plaster');
      b(5.75,.50,3,8.75,1.25,3.25,walnut,'wood');
      b(6,.75,3.25,7,.99,3.75,0xe9dabd,'plaster');b(7.5,.75,3.25,8.5,.99,3.75,0xe9dabd,'plaster');
      b(5.75,.75,4,8.75,1,5.25,0x8198a0,'wood');b(5.75,1,4.75,8.75,1.25,5,0x95aaa5,'wood');
      drawers(b,3.5,.5,2.25,3,0x9a704f);
      place(x+4.6,y+1.75,z+.88,.12,'green-book');
    }else if(level===2){
      bench(b,4.5,2.75,3.25,1.25,0x9c684f);
      for(const a of [4.5,7.5])b(a,.75,3,a+.25,1.0,4,0xae7b5e,'wood');
      b(8.5,0,5.25,9.5,.75,6.75,walnut,'wood');
      b(8.5,.75,5.25,9.25,1.50,6.75,0x4c5859,'metal');
      b(8.25,.88,5.50,8.5,1.38,6.50,0x829c96,'glass');
      desk(b,5,4.75,2,1.25,pine);
      place(x+5.64,y+1,z+5.32,-.41,'newspaper');place(x+6.55,y+1,z+5.38,.6,'mug');
    }else if(level===3){
      // Cooker, warming oven, open sink surround, tap and narrow icebox.
      b(3.5,0,.5,8.75,1,1.5,0xb3a17d,'wood');
      b(3.5,1,.5,8.75,1.25,1.5,cream,'stone');
      b(3.75,1.25,.75,4.25,1.50,1.25,iron,'metal');b(4.5,1.25,.75,5,1.5,1.25,iron,'metal');
      b(4,.25,1.50,5,.75,1.75,0x49595a,'glass');
      b(6,1.25,.75,7,1.5,1.25,0x779690,'metal');b(6.25,1.5,.5,6.5,1.75,.75,iron,'metal');
      b(8.25,0,3.25,9.5,2,4.5,0x9bb1a4,'metal');
      b(8.25,.75,4.50,8.5,1.25,4.75,steelColor,'metal');
      place(x+7.75,y+1.25,z+1.1,.1,'plate','plate','bowl');
    }else{
      // An attic painter's studio with a landscape in progress and a box of pigment jars.
      for(const a of [5.25,6.75])b(a,0,3.5,a+.25,2.25,3.75,walnut,'wood');
      b(5.25,1,3.75,7.25,2.25,4,cream,'wood');b(5.5,1.25,4,7,1.75,4.25,0x9bb6ad,'plaster');
      b(5.75,1.25,4.25,6.25,1.5,4.5,0x65816c,'plaster');b(6.25,1.50,4.25,6.75,1.75,4.5,0xc6a46f,'plaster');
      chair(b,5.75,4.75,pine);desk(b,7.75,6.25,1.75,1.25,0x9a805e);
      for(let i=0;i<3;i++)b(8.0+i*.5,1,6.5,8.25+i*.5,1.25,6.75,[oxide,sea,0xbe963d][i],'ceramic');
      place(x+8.65,y+1,z+7.10,-.13,'loose-page');
    }
  }
}
const steelColor=0x8c9a96;

function mainStreet(group:(s:string)=>RoomBox,place:RoomPlace){
  const office=relativeBox(group('permit-office'),0,.25,0),records=relativeBox(group('permit-office'),0,4.75,0);
  bench(office,-12.25,-4.75,2,.75,0x829584);
  office(-5.5,0,-7.75,-5,1.25,-7.25,walnut,'wood');
  office(-5.75,1.25,-7.75,-5,1.5,-7,oxide,'metal');
  office(-5.50,1.50,-7.50,-5.25,1.75,-7.25,cream,'paper');
  drawers(records,-10.75,-10.75,3,3,0x71857d);
  place(-8.44,6.50,-10.35,.16,'loose-page');
  const diner=relativeBox(group('tideway-diner'),0,.25,0),lunch=relativeBox(group('tideway-diner'),0,4.25,0);
  diner(10.75,0,-12.25,12.25,.75,-11.25,iron,'metal');
  diner(10.75,.75,-12.25,12.25,1.0,-11.25,cream,'metal');
  diner(10.75,1.0,-12,11.25,1.25,-11.5,0x354743,'metal');
  diner(11.5,1,-12,12,1.25,-11.5,0x354743,'metal');
  diner(10.75,2,-12.50,12.25,2.25,-11.5,steelColor,'metal');
  lunch(11,0,-7.75,11.75,.75,-7.0,walnut,'wood');
  lunch(10.75,.75,-8,12,1,-6.75,cream,'wood');
  lunch(11,1,-7.75,11.75,1.5,-7.25,ink,'metal');
  lunch(11.25,1.5,-7.75,11.5,1.75,-7.5,oxide,'metal');
  const bait=relativeBox(group('bait-shop'),0,.25,0),loft=relativeBox(group('bait-shop'),0,3,0);
  // Coloured floats and hanging lines backed by weathered tackle-board timber.
  bait(-14.75,.75,-20.75,-14.50,2.25,-18,walnut,'wood');
  for(let j=0;j<4;j++){
    const z=-20.50+j*.55;
    bait(-14.50,1.25,z,-14.25,2,z+.25,0xb5a082,'wood');
    bait(-14.25,1.25,z,-14,1.50,z+.25,[oxide,cream,sea,0xc19e50][j],'wood');
  }
  // A net-mending frame, with open mesh instead of a solid slab.
  for(const x of [-11.5,-9.0])loft(x,0,-24.25,x+.25,2,-24,walnut,'wood');
  for(let j=0;j<2;j++)loft(-11.25,.75+j*.75,-24.25,-9,1+j*.75,-24,0x8c886c,'wood');
  for(let j=0;j<4;j++)loft(-11.25+j*.5,.5,-24.25,-11+j*.5,1.75,-24,0x87876f,'wood');
  const shop=relativeBox(group('garage'),0,.25,0),parts=relativeBox(group('garage'),0,2.75,0);
  shop(7.0,0,-19.75,8,1,-18.75,oxide,'metal');shop(7,1,-19.75,8,1.25,-18.75,iron,'metal');
  for(let j=0;j<2;j++)shop(7.25,.25+j*.5,-18.75,7.75,.5+j*.5,-18.5,steelColor,'metal');
  shop(8.50,0,-25,9.25,1.25,-24.25,sea,'metal');shop(8.5,1.25,-25,9.25,1.5,-24.25,iron,'metal');
  parts(13,0,-26.25,13.75,1.5,-25.50,steelColor,'metal');parts(13.25,1.5,-26.25,13.5,1.75,-26,oxide,'metal');
  const yard=relativeBox(group('works-yard-shed'),0,.25,0);
  desk(yard,15.75,15.5,1.75,1,walnut);
  yard(16.5,1,15.75,17.25,1.25,16.25,iron,'metal');
  yard(16.5,1.25,15.75,16.75,1.5,16.25,oxide,'metal');
  yard(17,1.25,15.75,17.25,1.5,16.25,oxide,'metal');
  place(16.04,1.25,16.04,.27,'loose-page');
}

export function furnishTown(group:(name:string)=>RoomBox,place:RoomPlace) {
  mainStreet(group,place);printShop(group,place);harbourApartments(group,place);
}
