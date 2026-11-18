import {relativeBox, type RoomBox, type RoomLabel, type RoomPlace} from './interiors';
import type {VoxelWorld} from './voxel';

type Ground=(x:number,z:number,ex:number,ez:number,color:number,height?:number)=>void;
type Silhouette=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void;

const navy=0x354f55, green=0x477e76, mint=0x86a89a, cream=0xe9d9b5, ochre=0xd4a653;
const iron=0x526064, oak=0xaa8260, red=0xad5840, glass=0x8fb0ae;
const hallX=-22.5,hallZ=-49, boatX=-19.5,boatZ=-58;

function chance(i:number,j:number) {
  const value=Math.sin(i*127.1+j*311.7)*43758.5453;
  return value-Math.floor(value);
}

export function paintNorthFerry(ground:Ground) {
  // Quay Road turns off Main, passes the boarding hall and returns by the press.
  ground(-36,-41.75,4,-35.75,0x686d6c,.016);
  ground(-36,-41.75,-30,.25,0x686d6c,.016);
  ground(-36,.25,-31,7.25,0x686b69,.015);
  ground(-29.75,-50.5,5.75,-41.75,0xb7ae94,.014);
  ground(-7.5,-35.75,-4,-33.75,0xa39981,.014);
  for(let x=-31;x<-3;x+=4.5)ground(x,-38.87,x+2,-38.72,0xc7b77d,.025);
  for(let z=-35;z<-2;z+=4.5)ground(-33.08,z,-32.92,z+2,0xc7b77d,.025);
  for(let x=-21.4;x<-18.1;x+=.75)ground(x,-41.67,x+.4,-40.35,0xd8d0b5,.027);
  // A passenger path continues past the hall's right-hand luggage doors to the pier.
  ground(-8.5,-50.25,-5.5,-42.0,0xc6bba0,.021);
  ground(-9.0,-42.5,-4,-42.25,0xe1d2a2,.025);
  for(let i=0;i<225;i++) {
    const x=-35+chance(i,53)*38,z=-49.5+chance(i,71)*12.8,w=.05+chance(i,42)*.18;
    ground(x,z,x+w*1.6,z+w*.45,z<-41.75?0xacaa92:0x727772,.028);
  }
  // The boat rests on a tidal grid. The accessible foreshore is exposed at low tide.
  ground(-65,-64,47,-50.5,0x9ba394,.009);
  const waterline=(x:number)=>-62.75+Math.sin(x*.105)*.55+Math.sin(x*.36)*.3;
  for(let x=-83;x<82;x+=1.5) {
    const edge=waterline(x);
    ground(x,-112,x+1.5,edge,0x6e9c9a,.015);
    ground(x,edge-4,x+1.5,edge-.60,0x82a9a2,.017);
    ground(x,edge-.6,x+1.5,edge+.28,0xa3b6a5,.019);
  }
  for(let i=0;i<220;i++) {
    const x=-66+chance(i,15)*125,z=-93+chance(i,51)*32;
    if(z<waterline(x)-.55) {
      const w=.42+chance(i,88)*2.8;
      ground(x,z,x+w,z+.065+chance(i,55)*.14,i%5?0x90b1aa:0xb9c7b5,.025);
    }
  }
  for(let i=0;i<115;i++) {
    const x=-37+chance(i,9)*55,z=-61.9+chance(i,57)*10.5,w=.12+chance(i,4)*.92;
    ground(x,z,x+w,z+.09+chance(i,3)*.15,i%5?0x909b8e:0xafb5a0,.023);
  }
}

function ticketHall(box:RoomBox) {
  const b=relativeBox(box,hallX,0,hallZ),width=13,depth=6.5;
  b(0,0,0,width,.25,depth,0xbba88a,'stone');
  b(-.5,0,depth,13.5,.25,7.5,0xc3b497,'stone');
  const bays=[[.5,3.25],[4,6],[7,9.25],[10,12.5]];
  for(const z of [0,6.25]) {
    b(0,.25,z,.5,3.5,z+.25,green,'wood');
    b(12.5,.25,z,13,3.5,z+.25,green,'wood');
    for(const [i,[a,e]] of bays.entries()) {
      if(i!==1) {
        b(a,.25,z,e,1.25,z+.25,mint,'wood');
        b(a,1,z,e,1.25,z+.25,green,'wood');
        b(a,1.25,z,e,2.75,z+.25,glass,'glass');
        b((a+e)/2-.125,1.25,z,(a+e)/2+.125,2.75,z+.25,cream,'wood');
      }
      b(a,2.75,z,e,3.5,z+.25,cream,'wood');
      if(i<3)b(e,.25,z,bays[i+1][0],3.50,z+.25,mint,'wood');
    }
    b(-.25,3.25,z-.25,13.25,3.5,z+.5,green,'wood');
  }
  for(const x of [0,12.75]) {
    b(x,.25,.25,x+.25,1.25,6.25,mint,'wood');
    b(x,1.25,.25,x+.25,2.75,6.25,glass,'glass');
    for(const z of [.25,2,4,6])b(x,1.25,z,x+.25,3.5,z+.25,cream,'wood');
    b(x,2.75,.25,x+.25,3.50,6.25,mint,'wood');
  }
  // A shallow stepped metal roof, plus the original station clock over the doors.
  for(let j=0;j<5;j++) {
    const z=-.75+j*.75, roof=3.50+j*.25;
    b(-.75,roof,z,width+.75,roof+.25,z+1, j%2?0x7d5144:0x905d4a,'metal');
    b(-.75,roof,depth-z-1,width+.75,roof+.25,depth-z,j%2?0x825446:0x9a634e,'metal');
    for(const x of [0,12.75])b(x,3.5,z+.75,x+.25,roof+.25,depth-z-.75,cream,'wood');
  }
  b(4,3.5,6.25,6.5,4.5,6.75,green,'wood');
  b(4.25,4.5,6.25,6.25,5,6.75,green,'wood');
  b(4.5,5,6.25,6,5.25,6.75,green,'wood');
  b(4.5,3.75,6.75,6,4.75,7,cream,'wood');
  b(4.75,3.50,6.75,5.75,5,7,cream,'wood');
  b(5,4,7,5.25,4.75,7.25,navy,'metal');b(5.25,4,7,5.75,4.25,7.25,navy,'metal');
  b(7,2.75,6.5,12.5,3.25,6.75,green,'wood');
  // Waiting benches on the west side, a service door behind the ticket counter on the east.
  for(const z of [1.25,4.25]) {
    for(const x of [.75,2.75])b(x,.25,z,x+.25,.75,z+.5,iron,'metal');
    b(.5,.75,z,3.25,1,z+.75,oak,'wood');b(.5,1,z,3.25,1.50,z+.25,oak,'wood');
  }
  b(8,.25,1,12.5,1.25,2,mint,'wood');b(7.75,1.25,.75,12.75,1.5,2.25,oak,'wood');
  b(11,.25,2,12.5,1.25,4.75,mint,'wood');b(10.75,1.25,2,12.75,1.5,5,oak,'wood');
  b(11,1.5,3.5,11.75,1.75,4.25,iron,'metal');b(11.25,1.75,3.75,12,2,4.25,green,'metal');
  b(11.5,2,3.75,12,2.25,4,ochre,'glass');
  b(7.75,2.5,1.5,12.5,3,1.75,navy,'wood');
  b(7.75,1.5,1.5,8,2.5,1.75,cream,'wood');b(12.25,1.5,1.5,12.5,2.5,1.75,cream,'wood');
  b(.25,1.50,2,.5,2.75,4.50,green,'wood');
}

function ferry(box:RoomBox) {
  const b=relativeBox(box,boatX,0,boatZ),length=22,beam=6;
  // The narrowing stations leave a square transom and a fine raked bow.
  for(let i=0;i<length;i++) {
    const inset=i<2?(2-i)*.5:i>17?(i-17)*.5:0, outside=beam-inset;
    b(i,0,inset+.5,i+1,.25,outside-.5,navy,'metal');
    for(const [near,far] of [[inset+.25,inset+.75],[outside-.75,outside-.25]])
      b(i,.25,near,i+1,.75,far,red,'metal');
    for(const [near,far] of [[inset,inset+.5],[outside-.5,outside]])
      b(i,.75,near,i+1,1.25,far,navy,'metal');
    b(i,1.25,inset,i+1,1.5,outside,i%3?0xb5966b:0xc1a177,'wood');
    b(i,1,inset,i+1,1.25,inset+.25,green,'metal');
    b(i,1,outside-.25,i+1,1.25,outside,green,'metal');
  }
  b(0,.25,1.5,.5,1.25,4.5,red,'metal');b(21.5,.25,2.25,22,1.25,3.75,red,'metal');
  // Low bulwarks stop short of the boarding gate on the near (south) side.
  for(const [z,a,e] of [[0,2,18],[5.75,2,3.5],[5.75,6,18]]) {
    for(let x=a;x<=e-.25;x+=2)b(x,1.5,z,x+.25,2.25,z+.25,cream,'metal');
    b(a,2,z,e,2.25,z+.25,ochre,'metal');
  }
  for(const x of [1.5,19.25])for(const z of [2,3.75]) {
    b(x,1.5,z,x+.5,1.75,z+.5,iron,'metal');b(x,1.75,z+.25,x+.5,2,z+.5,navy,'metal');
  }
  // Glazed passenger saloon with a clear aisle connecting the aft deck and helm.
  for(const z of [.75,4.5]) {
    for(const [a,e] of [[6.25,8.25],[10,13.5]]) {
      b(a,1.50,z,e,2.50,z+.25,cream,'wood');b(a,2.50,z,e,3.75,z+.25,glass,'glass');
      b(a,2.25,z,e,2.50,z+.25,green,'wood');
      for(let x=a;x<e;x+=1.5)b(x,2.5,z,x+.25,4,z+.25,cream,'wood');
    }
    b(6.25,3.75,z,13.5,4,z+.25,cream,'wood');
  }
  for(const x of [6.25,13.25]) {
    b(x,1.5,.75,x+.25,3.75,1.75,cream,'wood');b(x,1.5,3.75,x+.25,3.75,4.75,cream,'wood');
    b(x,3.75,.75,x+.25,4,4.75,cream,'wood');
  }
  for(const z of [1.25,4])for(const x of [6.75,10.5]) {
    const end=x===6.75?8.25:12.75;
    b(x,1.50,z,end,2,z+.50,green,'wood');b(x,2,z,end,2.25,z+.50,0xb07152,'wood');
  }
  b(5.75,4,.25,14,4.25,5.75,green,'metal');b(6.25,4.25,.75,13.5,4.50,5.25,cream,'metal');
  b(8,4.5,2,9.75,4.75,3.75,iron,'metal');b(8.25,4.75,2.25,9.50,5.5,3.50,red,'metal');
  b(8.25,5.50,2.25,9.5,5.75,3.5,cream,'metal');b(8.25,5.75,2.25,9.5,6.25,3.5,navy,'metal');
  // Wheelhouse entrance is on the aft face directly opposite the saloon aisle.
  for(const z of [1,4.75]) {
    b(14.5,1.5,z,18,2.5,z+.25,0xb08058,'wood');b(14.5,2.50,z,18,3.75,z+.25,glass,'glass');
    for(const x of [14.5,16.25,17.75])b(x,2.50,z,x+.25,4,z+.25,cream,'wood');
  }
  b(17.75,1.5,1,18,2.5,5,0xb08058,'wood');b(17.75,2.50,1,18,3.75,5,glass,'glass');
  for(const z of [1,2.75,4.75])b(17.75,2.5,z,18,4,z+.25,cream,'wood');
  for(const z of [1,4])b(14.50,1.5,z,14.75,4,z+1,0xb08058,'wood');
  b(14.25,4,.75,18.5,4.25,5.25,green,'metal');b(14.75,4.25,1.25,18,4.5,4.75,cream,'metal');
  b(17.25,1.50,1.50,17.75,2.25,4.50,green,'wood');b(17,2.25,1.50,17.75,2.50,4.50,oak,'wood');
  b(16.5,1.5,2.75,16.75,2.5,3.25,navy,'metal');
  b(16.25,2.25,2.75,16.5,2.50,3.25,ochre,'wood');b(16.25,2.75,2.75,16.5,3,3.25,ochre,'wood');
  b(16.25,2.50,2.50,16.5,2.75,2.75,ochre,'wood');b(16.25,2.50,3.25,16.5,2.75,3.50,ochre,'wood');
  b(16.5,2.5,2.75,17,2.75,3.25,iron,'metal');
  b(16.5,4.5,2.75,16.75,6.75,3,oak,'wood');b(16.75,6,2.75,17.75,6.50,3,red,'wood');
  b(17.75,6.25,2.75,18.25,6.50,3,cream,'wood');
  for(const z of [1,4.75])b(17.75,4.25,z,18.25,4.50,z+.25,z===1?0x558d77:red,'glass');
  // Fender tires and a painted name board sit outboard of the hull.
  for(const x of [2,6.25,14.75,17.25]) {
    b(x,.5,5.75,x+.5,.75,6,navy,'metal');b(x,.75,6,x+.50,1.25,6.25,iron,'metal');
    b(x,1.25,5.75,x+.5,1.5,6,navy,'metal');
  }
  b(8,.75,6,13.25,1.25,6.25,cream,'metal');
}

function quay(box:RoomBox) {
  // A narrow timber boardwalk and a stepped gangway take passengers aboard at low tide.
  for(let x=-26;x<3;x+=1)box(x,0,-51.25,x+1,.25,-49,Math.round(x)%3?oak:0xb39470,'wood');
  for(let i=0;i<5;i++) {
    const z=-50.25-.5*i,y=.5+.25*i;
    box(-16,Math.max(0,y-.5),z,-13.5,y,z+.5,i%2?0xc9ad75:0xb4996c,'wood');
    for(const x of [-16,-13.75]) {
      box(x,y+.75,z,x+.25,y+1,z+.5,cream,'wood');
      if(i%2===0)box(x,y,z,x+.25,y+.75,z+.25,green,'wood');
    }
  }
  for(const [l,r] of [[-26,-16],[-13.5,3]]) {
    for(let x=l;x<=r-.25;x+=2.25)box(x,0,-51.25,x+.25,1.25,-51,0x82755f,'wood');
    box(l,.75,-51.25,r,1,-51,oak,'wood');
  }
  for(const x of [-24.75,-19,0.75]) {
    box(x,.25,-50.50,x+.75,.5,-50,navy,'metal');box(x+.25,.50,-50.5,x+.50,1,-50,iron,'metal');
    box(x,1,-50.5,x+.75,1.25,-50,iron,'metal');
  }
  // A smaller luggage tram with spoked wheels, ribbed trunks and a hand bar.
  for(const x of [-24.25,-22.75])for(const z of [-46.75,-46])box(x,0,z,x+.50,.5,z+.25,navy,'metal');
  box(-24.50,.5,-46.75,-22.0,.75,-45.50,oak,'wood');
  for(const x of [-24.25,-23.25]){
    box(x,.75,-46.5,x+.75,1.25,-45.75,red,'wood');
    box(x+.25,.75,-46.5,x+.5,1.25,-45.75,ochre,'metal');
  }
  box(-24.50,.75,-46.75,-24.25,1.5,-46.50,green,'metal');
  box(-24.50,.75,-46,-24.25,1.5,-45.75,green,'metal');box(-24.5,1.5,-46.75,-24.25,1.75,-45.75,green,'metal');
}

export function buildNorthFerry(world:VoxelWorld, keepExisting=false) {
  // A pre-district save can have old rubble the player pushed onto the empty foreshore.
  // Only claim its unoccupied cells, retaining the layers of our new geometry.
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
  ticketHall(group('north-ferry-hall'));
  ferry(group('north-ferry-vessel'));
  quay(group('north-ferry-quay'));
}

export function labelAndSetNorthFerry(label:RoomLabel,place:RoomPlace) {
  label('NORTH FERRY',hallX+9.75,3.01,hallZ+6.755,4.75,.35,'#f5e8cd',[hallX+9.75,3.01,hallZ+6.63],0,'900 96px Georgia');
  label('TICKETS',hallX+10.10,2.74,hallZ+1.756,3.10,.33,'#e7d8b9',[hallX+10.10,2.74,hallZ+1.63]);
  label('TIDELINE',boatX+10.63,1.01,boatZ+6.255,4.30,.32,'#315353',[boatX+10.63,1.01,boatZ+6.13],0,'900 96px Georgia');
  place(hallX+9.25,1.5,hallZ+1.13,.24,'green-book','loose-page');
  place(hallX+11.76,1.5,hallZ+2.65,-.11,'mug');
  place(hallX+1.57,1,hallZ+4.73,-.38,'newspaper');
  place(boatX+7.86,2.25,boatZ+1.48,.16,'blue-book');
  place(boatX+17.40,2.5,boatZ+1.90,-.33,'loose-page');
}

export function ferryHorizon(s:Silhouette) {
  // The west return runs beside the old boatyard. Its distant lofts and crane
  // steps lead the eye out toward the channel mouth from the ticket hall.
  for(let i=0;i<29;i++) {
    const z=-100+i*3.0,h=3+2.3*Math.sin(i*.33)+chance(i,8)*1.3;
    s(-77,-.15,z,8,h,3.25,0x819483);
    if(i%3===0){s(-67,0,z,1,h*.8,1,0x73846f);s(-68,h*.35,z-.75,3,h*.55,2.5,0x81937b);}
  }
  for(let i=0;i<3;i++) {
    const x=-60-i*2,z=-64+i*9,col=[0xad9582,0x969c8f,0xb2a183][i];
    s(x,0,z,6,3.2,7,col);
    for(let step=0;step<3;step++)s(x-.3+step*.70,3.2+step*.36,z-.25,6.6-step*1.4,.38,7.5,0x718680);
  }
  for(const x of [-62,-58.5])s(x,0,-59,.6,5.5,.7,0x88846f);
  s(-62.7,5.4,-59.75,5.4,.75,2,0xa59476);s(-62.5,6,-59.6,2.5,1.65,1.75,0x9c917a);
  for(let j=0;j<15;j++)s(-59+j*.43,6.05+j*.32,-59,.68,.48,.55,0x9f9277);
  s(-52.85,6.7,-58.95,.13,4,.17,0x838778);
  // A granite headland and a striped sector light sit across the open channel.
  for(let i=0;i<14;i++) {
    const x=11+i*3,h=1+chance(i,12)*2,z=-92+Math.sin(i*.66)*3;
    s(x,-.15,z,4.5,h,10,0x83968c);s(x+.65,h-.18,z+.80,3.1,.65,5.5,0x9da189);
  }
  const x=16,z=-86;
  s(x,1.4,z,4,1.3,4,0x919389);s(x+.5,2.7,z+.5,3,3.5,3,0xe4d6b6);
  s(x+.75,6.2,z+.75,2.5,1.65,2.5,0xad6450);s(x+1,7.85,z+1,2,2.2,2,0xe1d7bb);
  s(x+.65,10.05,z+.65,2.7,.40,2.7,0x617574);s(x+1.15,10.45,z+1.15,1.7,1.25,1.7,0xd6bf8c);
  s(x+.75,11.70,z+.75,2.5,.45,2.5,0x6b7774);s(x+1.2,12.15,z+1.2,1.6,.45,1.6,0x737c76);
}
