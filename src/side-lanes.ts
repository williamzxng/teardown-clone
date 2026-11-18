import {cottage, districtGroups} from './juniper-row';
import type {RoomBox} from './interiors';
import type {VoxelWorld} from './voxel';
import {gables, terrace, veranda} from './west-street';

type Ground=(x:number,z:number,ex:number,ez:number,color:number,height?:number)=>void;
type Facing='east'|'west'|'south';
type Home={id:string;x:number;z:number;face:Facing;w:number;front:number;gate:number;build:(box:RoomBox)=>void;paint:Map<number,number>};
const sageCottage=(b:RoomBox)=>cottage(b,0,0,true);
const coralCottage=(b:RoomBox)=>cottage(b,0,0,false);
const homes:Home[]=[
  {id:'willow-veranda',x:-65.5,z:5,face:'east',w:9.5,front:8.5,gate:6,build:veranda,
    paint:new Map([[0xcbad80,0x9da993],[0xd6bb8c,0xacb49b],[0xd0b285,0xa4af97],[0xc3a77a,0x92a38c],[0xb99564,0x94a18b],[0x647d70,0x5e7074]])},
  {id:'willow-cottage',x:-62.75,z:-17.25,face:'east',w:7.5,front:5.75,gate:3.75,build:sageCottage,
    paint:new Map([[0x849e87,0x96abb0],[0x8ba48c,0x9fb1b4],[0x829b80,0x91a8aa],[0x526c66,0x786859]])},
  {id:'kiln-loft',x:65.5,z:-27,face:'west',w:8.5,front:8.5,gate:4,build:gables,
    paint:new Map([[0x9d7861,0xa68171],[0xa68266,0xbc9681],[0x9d735b,0xac8872],[0xa36b54,0x626f78],[0x965f4c,0x586970]])},
  {id:'kiln-cottage',x:62.75,z:6,face:'west',w:7.5,front:5.75,gate:4,build:coralCottage,
    paint:new Map([[0xbc8872,0xbca774],[0xc59179,0xc6b181],[0xc18b72,0xc1ac7e],[0x59697a,0x5e786d]])},
  {id:'ridge-terrace',x:-37,z:-75.75,face:'south',w:11.5,front:8,gate:1.25,build:terrace,
    paint:new Map([[0xa66a55,0xae725c],[0xae7058,0xb97b66],[0xb4785d,0xb87f67],[0xa86850,0xae7661]])},
  {id:'ridge-cottage',x:5,z:-75,face:'south',w:7.5,front:5.75,gate:4,build:coralCottage,
    paint:new Map([[0xbc8872,0xb0a58f],[0xc59179,0xbeb29a],[0xc18b72,0xb4a78e],[0x59697a,0x8a6656]])},
];

function parcel(h:Home,a:number,c:number,d:number,f:number):[number,number,number,number]{
  if(h.face==='east')return [h.x+c,h.z-d,h.x+f,h.z-a];
  if(h.face==='west')return [h.x-f,h.z+a,h.x-c,h.z+d];
  return [h.x+a,h.z+c,h.x+d,h.z+f];
}
function localBox(h:Home,put:RoomBox):RoomBox{
  return(a,y,c,d,ey,f,tint,kind)=>{
    const [x,z,ex,ez]=parcel(h,a,c,d,f);
    put(x,y,z,ex,ey,ez,h.paint.get(tint)??tint,kind);
  };
}
function fence(b:RoomBox,l:number,r:number,z:number){
  if(r<=l)return;
  for(let x=l;x<r;x+=1.25)b(x,0,z,x+.25,1,z+.25,0x9b9175,'wood');
  for(const y of [.25,.75])b(l,y,z+.25,r,y+.25,z+.5,0xb6ad92,'wood');
}
function garden(h:Home,b:RoomBox){
  const z=h.front+.75;
  const gates=h.build===terrace?[h.gate,10]:[h.gate];
  let left=-1;
  for(const x of gates){fence(b,left,x-1,z);left=x+1;}
  fence(b,left,h.w+1,z);
  // A painted letterbox and vegetable patch sit clear of each walk.
  const px=h.gate-1.25;
  b(px,0,z+.5,px+.25,1,z+.75,0x846c50,'wood');
  b(px-.25,1,z+.25,px+.5,1.5,z+1,h.face==='east'?0x668681:0x9f6352,'metal');
  b(px-.25,1.25,z+1,px+.5,1.5,z+1.25,0x585f5a,'metal');
  b(px-.25,1.5,z+.25,px+.5,1.75,z+1,0xb3a183,'wood');
  if(h.build===veranda||h.build===terrace){
    for(const x of [-2.5,-1.5]){
      b(x,0,1,x+.75,.25,4.25,0x876f56,'wood');
      for(let i=0;i<4;i++){
        const p=1+i*.75;
        b(x,.25,p,x+.75,.5,p+.50,0x779365,'foliage');
        b(x+.25,.5,p,x+.5,.75,p+.25,i%2?0x91a36a:0xc19954,'foliage');
      }
    }
  }else if(h.build===gables){
    b(-2.5,0,1,-2.25,2.25,1.25,0x74634d,'wood');
    b(-2.5,0,5,-2.25,2.25,5.25,0x74634d,'wood');
    b(-2.5,2,1,-2.25,2.25,5.25,0x706e5c,'metal');
    for(const [p,c] of [[1.5,0x99b3ae],[2.75,0xe1d5b8],[4,0xac7764]]){
      b(-2.5,1,p,-2.25,2,p+.75,c,'wood');
    }
  }else{
    // A fruit tree beside the house has a forked trunk and offset clusters.
    const x=h.w+1.75;
    b(x,0,2,x+.5,2.75,2.5,0x876b4d,'wood');
    b(x-.5,1.75,2,x,2,2.5,0x876b4d,'wood');
    b(x-.75,1.75,2,x-.50,3,2.5,0x876b4d,'wood');
    for(const [a,y,z,c] of [[-1.5,2.5,1.25,0x71815c],[0,2.5,1,0x7e8e61],[-.25,3.0,2,0x8a9a65],[-.75,3.5,1.5,0x91a06e]]){
      b(x+a,y,z,x+a+1.5,y+.75,z+1.5,c,'foliage');
      b(x+a-.25,y+.25,z+.25,x+a+1.75,y+.5,z+1.25,c,'foliage');
    }
  }
}

export function buildSideLanes(world:VoxelWorld,keepExisting=false){
  const group=districtGroups(world,keepExisting);
  for(const h of homes){
    h.build(localBox(h,group(h.id)));
    garden(h,localBox(h,group(h.id+'-yard')));
  }
}

export function paintSideLanes(g:Ground){
  const gravel=0x999789,edge=0xaaa692,walk=0xb6ac96;
  function lane(x:number,z:number,ex:number,ez:number){
    g(x-.32,z-.32,ex+.32,ez+.32,edge,.016);g(x,z,ex,ez,gravel,.019);
  }
  // Willow Lane runs behind West Street, meeting it at each end of the block.
  lane(-55.25,-55.25,-50.75,15);lane(-50.75,-55.25,-35.5,-51.75);
  lane(-53,10.5,-30.25,15);lane(-34.75,7.25,-30.25,12.75);
  // Kiln Lane turns directly off the east end of the existing cross street.
  lane(32,1.5,54,6);lane(50.75,-34,55.25,21);
  lane(-35.25,-66.75,-31,-54);lane(-42,-66.75,17,-62.75);
  for(const h of homes){
    const far=h.face==='east'?-55.25-h.x:h.face==='west'?h.x-55.25:-66.75-h.z;
    const path=(x:number,z:number,ex:number,ez:number,c:number,y:number)=>g(...parcel(h,x,z,ex,ez),c,y);
    path(-3,-1.25,h.w+1.75,far,h.face==='west'?0x939a70:0x8b9872,.016);
    for(const center of h.build===terrace?[h.gate,10]:[h.gate]){
      path(center-.875,h.front-.25,center+.875,far,walk,.027);
      for(let f=h.front+.5;f<far;f+=1)path(center-.875,f,center+.875,Math.min(f+.04,far),0x9e9988,.029);
    }
  }
}
