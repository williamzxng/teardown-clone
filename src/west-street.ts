import type {RoomBox} from './interiors';
import {districtGroups} from './juniper-row';
import type {MaterialKind,VoxelWorld} from './voxel';

const cream=0xe6d6b0,timber=0xab835e,walnut=0x785d48,iron=0x495a58,glass=0x8cb2b1;
const sage=0x678579,indigo=0x526e80,brick=0xad644d,rust=0xa66b4e,brass=0xc6a361;
type Ground=(x:number,z:number,ex:number,ez:number,color:number,height?:number)=>void;
type Bay=[x:number,end:number,sill:number,head:number];
type RoofTints=[light:number,dark:number];
const blueRoof:RoofTints=[0x596b71,0x50636a],greenRoof:RoofTints=[0x647d70,0x5c7166],tileRoof:RoofTints=[0xa36b54,0x965f4c];

// Local +z is the public front, facing east across West Street.
function frontage(b:RoomBox,x:number,z:number):RoomBox{
  return(a,y,c,d,h,f,t,m)=>b(x+c,y,z-d,x+f,h,z-a,t,m);
}
const side=(b:RoomBox):RoomBox=>(x,y,z,ex,ey,ez,c,m)=>b(z,y,x,ez,ey,ex,c,m);
function wall(b:RoomBox,w:number,z:number,top:number,bays:Bay[],tints:number[],mat:MaterialKind){
  for(let y=.25;y<top;y+=.25){
    const iy=y*4;
    const course=(x:number,end:number)=>{
      if(mat!=='brick'){if(end>x)b(x,y,z,end,y+.25,z+.25,tints[Math.floor(iy/2)%tints.length],mat);return;}
      for(let a=x;a<end;){const e=Math.min(end,a+(a===x&&iy%2?.5:1));b(a,y,z,e,y+.25,z+.25,tints[(Math.round(a*4)+iy)%tints.length],mat);a=e;}
    };
    let x=0;for(const [l,r,sill,head] of bays){if(y<sill||y>=head)continue;course(x,l);x=r;}course(x,w);
  }
  for(const [x,e,sill,head]of bays){
    if(sill<=.25)continue;
    b(x,sill,z,e,head,z+.25,glass,'glass');b(x,sill,z-.25,e,sill+.25,z+.5,cream,'wood');
    b(x,head-.25,z,e,head,z+.25,cream,'wood');
    if(e-x>=1.75){const mid=Math.round((x+e)*2)/4;b(mid,sill,z,mid+.25,head,z+.25,cream,'wood');}
  }
}
function shell(b:RoomBox,w:number,d:number,top:number,front:Bay[],back:Bay[],sideWindows:Bay[],tints:number[],mat:MaterialKind){
  b(0,0,0,w,.25,d,0xaf9d81,'stone');wall(b,w,d-.25,top,front,tints,mat);wall(b,w,0,top,back,tints,mat);
  wall(side(b),d,0,top,sideWindows,tints,mat);wall(side(b),d,w-.25,top,sideWindows,tints,mat);
}

// Each pair of overlapping courses makes a hollow pitch. The gable faces have
// separate bargeboards, so the shape reads from street level as well as the roof.
function gable(b:RoomBox,a:number,e:number,z:number,f:number,y:number,tints:RoofTints,gableColor:number){
  const steps=Math.ceil((e-a)/1.0);
  for(let i=0;i<steps;i++){
    const l=a+i*.5,r=e-i*.5,h=y+i*.25;
    b(l,h,z,Math.min(l+.75,r),h+.25,f,tints[i%2],'metal');
    b(Math.max(l,r-.75),h,z,r,h+.25,f,tints[i%2],'metal');
    if(l+.5<r-.5){
      for(const end of [z+.25,f-.5])b(l+.5,h,end,r-.5,h+.25,end+.25,gableColor,'wood');
    }
    for(const end of [z,f-.25])for(const x of [l,r-.5])b(x,h,end,x+.50,h+.25,end+.25,cream,'wood');
  }
  const ridge=Math.round((a+e)*2)/4;
  b(ridge-.25,y+steps*.25-.25,z,ridge+.25,y+steps*.25,f,tints[1],'metal');
}
function chimney(b:RoomBox,x:number,z:number,base:number,top:number,double=false){
  b(x,base,z,x+1,top,z+.75,brick,'brick');b(x-.25,top,z-.25,x+1.25,top+.25,z+1,0xc09a7c,'stone');
  b(x,top+.25,z,x+.25,top+.75,z+.50,rust,'ceramic');if(double)b(x+.75,top+.25,z,x+1,top+.75,z+.50,rust,'ceramic');
}
function table(b:RoomBox,x:number,z:number,w:number,d:number,y:number,c:number){
  for(const px of [x,x+w-.25])for(const pz of [z,z+d-.25])b(px,.25,pz,px+.25,y,pz+.25,walnut,'wood');
  b(x,y,z,x+w,y+.25,z+d,c,'wood');
}
function bayWindow(b:RoomBox,x:number,z:number,w:number){
  b(x,.25,z,x+w,1,z+.75,sage,'wood');b(x+.25,.25,z+.75,x+w-.25,1,z+1.25,sage,'wood');
  b(x,1,z,x+.25,2.5,z+.75,glass,'glass');b(x+w-.25,1,z,x+w,2.5,z+.75,glass,'glass');
  for(const px of [x+.25,x+w-.5])b(px,1,z+.5,px+.25,2.5,z+1.25,cream,'wood');
  b(x+.5,1,z+1,x+w-.5,2.5,z+1.25,glass,'glass');
  const middle=Math.round((x+w*.5)*4)/4;b(middle,1,z+1,middle+.25,2.5,z+1.25,cream,'wood');
  b(x+.25,1,z+.75,x+w-.25,1.25,z+1.5,cream,'wood');
  b(x,2.5,z,x+w,2.75,z+.75,cream,'wood');b(x+.25,2.5,z+.75,x+w-.25,2.75,z+1.5,cream,'wood');
  b(x-.25,2.75,z-.25,x+w+.25,3,z+1,blueRoof[0],'metal');b(x+.25,2.75,z+1,x+w-.25,3,z+1.75,blueRoof[0],'metal');
  b(x,3,z-.25,x+w,3.25,z+1,blueRoof[1],'metal');
}
export function veranda(b:RoomBox){
  const w=9.5,d=6.75;
  shell(b,w,d,3.25,[[.75,3.75,1,2.5],[5,7,.25,2.75],[7.5,9,1,2.5]],[[1,2.75,1,2.5],[5.25,7.5,1,2.5]],[[1.5,3.5,1,2.5]],[0xcbad80,0xd6bb8c,0xd0b285],'wood');
  // Main ridge runs across the lot; a short crossing gable caps the projecting bay.
  gable(side(b),-.5,d+.5,-.5,w+.5,3.25,greenRoof,0xc3a77a);
  gable(b,.25,4.5,4.25,7,3.25,greenRoof,0xb99564);bayWindow(b,.75,d,3);
  chimney(b,7.75,1.75,3.25,5.75,true);
  // Wraparound porch has its own slope and a break in the rail opposite the actual door.
  b(4.25,0,6.5,9.75,.25,8.5,0xb29470,'wood');
  for(let i=0;i<3;i++)b(4,2.75+i*.25,8-i*.75,10,3+i*.25,8.75-i*.75,greenRoof[i%2],'metal');
  for(const x of [4.25,7.25,9.5]){b(x,0,8,x+.25,2.75,8.25,cream,'wood');b(x-.25,2.50,8,x+.50,2.75,8.25,cream,'wood');}
  for(const x of [7.25,8,8.75,9.50])b(x,.25,8,x+.25,1,8.25,cream,'wood');b(7.25,1,8,9.75,1.25,8.25,sage,'wood');
  // A piano with a lid, cut keys and stool shares the front room with a dining nook.
  b(.5,.25,.5,3,.50,1.50,walnut,'wood');b(.5,.50,.5,3,1.75,1,walnut,'wood');
  for(const x of [.50,2.75])b(x,.5,1,x+.25,1.25,1.75,walnut,'wood');b(.50,1,1,3,1.25,1.75,cream,'wood');
  for(const x of [1,1.5,2.25])b(x,1.25,1,x+.25,1.50,1.5,iron,'wood');b(.25,1.75,.25,3.25,2.0,1.25,walnut,'wood');
  table(b,1,2.25,1.25,.75,.75,0x876855);table(b,6,1.25,2.5,1.75,1,timber);
  for(const x of [6.25,7.75]){b(x,.25,3.25,x+.75,.75,4,walnut,'wood');b(x,.75,3.75,x+.75,1.25,4,walnut,'wood');}
  b(6.50,1.25,1.75,7,1.50,2.25,cream,'ceramic');b(7.50,1.25,2,8,1.5,2.5,indigo,'ceramic');
}

export function gables(b:RoomBox){
  const w=8.5,d=7.5;
  shell(b,w,d,4.75,[[.75,2.75,1,2.75],[3.25,5,.25,2.75],[5.75,7.75,1,2.75]],[[.75,2.75,3.25,4.75],[3.5,5.25,1.25,2.75]],[[1,2.75,3.25,4.75],[4,6.25,1.25,2.75]],[0x9d7861,0xa68266,0x9d735b],'wood');
  gable(b,-.50,w+.50,-.5,d+.5,4.75,tileRoof,0xd2bd94);chimney(b,.75,1,4.75,6.50);
  for(const x of [0,3,5.25,8.25])b(x,.25,7.25,x+.25,4.75,7.75,0x695b4b,'wood');
  b(-.25,3,7.25,8.75,3.25,7.75,0x695b4b,'wood');b(-.25,4.50,7.25,8.75,4.75,7.75,0x695b4b,'wood');
  b(3,3.50,7.25,5.5,4.50,7.5,glass,'glass');b(3,4.25,7.5,5.50,4.5,7.75,cream,'wood');b(4.0,3.50,7.5,4.25,4.25,7.75,cream,'wood');
  gable(b,2.75,5.50,7,8.50,2.75,blueRoof,0xd7c8a5);
  for(const x of [2.75,5.25])b(x,0,8,x+.25,2.75,8.25,0x675847,'wood');b(2.75,0,7.50,5.5,.25,8.5,0xb5a891,'stone');
  // The treads start clear of the front window and end on the landing beside the sleeping loft.
  for(let i=0;i<10;i++){
    const top=.50+i*.25,z=6.25-(i+1)*.5;
    b(6.25,Math.max(.25,top-.5),z,8,top,z+.5,i%3?timber:0xb9946e,'wood');
  }
  b(.25,2.50,.25,8.25,2.75,1.25,timber,'wood');b(.25,2.50,1.25,6.25,2.75,4.25,timber,'wood');
  for(const x of [.5,2.25,4.25,6])b(x,2.75,4,x+.25,3.5,4.25,cream,'wood');b(.5,3.5,4,6.25,3.75,4.25,walnut,'wood');
  b(1,2.75,.5,3,3.25,2.75,walnut,'wood');b(1,3.25,.50,3,3.50,2.75,indigo,'wood');b(1.25,3.50,.75,2.75,3.75,1.25,cream,'wood');
  table(b,.50,3.50,1.50,2.5,1,0xbd966b);b(.75,1.25,3.75,1.50,1.50,4.75,iron,'metal');
  b(.5,1.50,4.75,1.5,1.75,5,indigo,'metal');b(.5,1.75,4.75,.75,2,5,iron,'metal');
  for(let i=0;i<4;i++)b(.25,.25+i*.25,.75,2.5,.5+i*.25,1.25,i%2?timber:0xa57b54,'wood');
}

export function terrace(b:RoomBox){
  const w=11.5,d=6.5;
  shell(b,w,d,3.25,[[.5,2.25,.25,2.75],[2.75,5.25,1,2.5],[6.25,8.75,1,2.5],[9.25,11,.25,2.75]],[[1,3,1,2.50],[4.0,5.50,1,2.50],[7,8.75,1,2.50]],[[1,3,1,2.50]],[0xa66a55,0xae7058,0xb4785d,0xa86850],'brick');
  b(5.5,.25,0,5.75,3.25,d,0xd3c1a0,'plaster');
  // Two linked workers' houses: projecting square bays, twin street-facing gables,
  // a shared chimney stack and a recessed front door at each end.
  for(const [l,r] of [[-.5,5.75],[5.75,12]]){
    gable(b,l,r,-.5,7.0,3.25,blueRoof,0xc6b18e);
    const middle=Math.round((l+r)*2)/4;
    b(middle-.5,3.50,6.50,middle+.50,4.25,6.75,indigo,'wood');b(middle-.25,3.75,6.75,middle+.25,4.0,7,cream,'wood');
  }
  chimney(b,5.25,1.25,3.25,5.75,true);
  bayWindow(b,2.5,d,2.75);bayWindow(b,6.25,d,2.75);
  for(const x of [.25,9.0]){
    b(x,0,6.5,x+2.25,.25,7.5,0xb8a58c,'stone');b(x,2.75,6.25,x+2.25,3,7.5,cream,'wood');
    b(x+.25,3,6.25,x+2,3.25,7.25,rust,'metal');
  }
  // The left household has a sewing table and fabric rolls; the right has a stove and breakfast booth.
  table(b,.75,.75,2.75,1.5,.75,timber);
  b(1.25,1,1,2.75,1.25,1.75,iron,'metal');b(2.25,1.25,1,2.50,1.75,1.50,iron,'metal');
  b(1.25,1.75,1,2.5,2,1.5,iron,'metal');b(1.25,1.5,1.25,1.50,1.75,1.5,iron,'metal');
  for(let i=0;i<3;i++)b(4.25,.25,.75+i*.5,5.25,1.5+i%2*.25,1.25+i*.5,[indigo,brass,sage][i],'wood');
  b(6,.25,.5,8,1.25,1.50,cream,'metal');b(6,1.25,.5,8,1.5,1.5,iron,'metal');
  for(const x of [6.25,7.25])b(x,1.50,.75,x+.50,1.75,1.25,0x656e68,'metal');
  b(9,.25,2.50,11,.75,3.25,walnut,'wood');b(9,.75,2.50,11,1.5,2.75,sage,'wood');
  table(b,9.25,3.75,1.75,1.25,.75,timber);b(9.75,1,4,10.25,1.25,4.5,cream,'ceramic');
}

function gardens(b:RoomBox){
  const rubble=[0x928e7f,0x989287,0xa29888];
  function lowWall(z0:number,z1:number){
    for(let i=0,z=z0;z<z1;i++,z+=1){const end=Math.min(z+1,z1);b(-38,0,z,-37.75,.5,end,rubble[i%3],'stone');}
    b(-38.25,.5,z0,-37.75,.75,z1,0xbaad94,'stone');
    for(const z of [z0,z1-.5]){b(-38.25,0,z,-37.75,1,z+.50,brick,'brick');b(-38.5,1,z-.25,-37.75,1.25,z+.75,cream,'stone');}
  }
  lowWall(-46.50,-45.75);lowWall(-43,-37);lowWall(-34.25,-33.5);
  // A low picket fence follows the veranda garden and crosses the space between cottages.
  function fence(z0:number,z1:number){
    for(let z=z0;z<z1;z+=.75)b(-38,0,z,-37.75,1.0,z+.25,cream,'wood');
    for(const y of [.25,.75])b(-38.25,y,z0,-38,y+.25,z1,0xb4aa8c,'wood');
  }
  fence(-3.25,-.25);fence(2.75,8);fence(-21.75,-18);fence(-15.25,-12.25);
  // Small garden trees have branching trunks and offset crowns, leaving the gates visible.
  for(const [x,z,h] of [[-41.75,-26.75,3.25],[-42.75,-7.75,3.75],[-42.0,-48.75,2.75]]){
    b(x,0,z,x+.50,h,z+.5,walnut,'wood');b(x-.50,h-.75,z,x,h-.50,z+.50,walnut,'wood');
    b(x-.75,h-.50,z,x-.25,h+.25,z+.50,walnut,'wood');
    for(const [dx,dy,dz,c] of [[-1.25,-.25,-.25,0x728459],[0,0,-1,0x83915c],[.25,.25,.5,0x8e9a65],[-.75,1,0,0x93a16d]]){
      b(x+dx,h+dy,z+dz,x+dx+1.5,h+dy+1,z+dz+1.5,c,'foliage');
      b(x+dx-.25,h+dy+.25,z+dz+.25,x+dx+1.75,h+dy+.75,z+dz+1.25,c,'foliage');
    }
  }
  for(const [x,z] of [[-39.25,4.5],[-39,-14],[-39.50,-39.25],[-40,-42]]){
    b(x,0,z,x+1,.25,z+1.5,walnut,'wood');
    for(let i=0;i<3;i++){b(x+.25,.25,z+i*.5,x+.75,.75,z+i*.5+.50,0x73855c,'foliage');
      b(x+.25,.75,z+i*.5,x+.50,1,z+i*.5+.25,i%2?brass:brick,'foliage');}
  }
}

export function paintWestStreet(g:Ground){
  g(-37.75,-55.5,-36,8.25,0xb6b5a3,.021);
  for(let z=-55;z<8;z+=1.75)g(-37.75,z,-36,z+.045,0xa09f91,.025);
  g(-47.50,-3.5,-37.75,8,0x90996e,.012);g(-47.50,-22.25,-37.75,-11.5,0x939a72,.012);
  g(-47.50,-46.75,-37.75,-33.25,0x8c956e,.012);
  for(const [x,z] of [[-39.25,1.25],[-39,-16.50],[-39.5,-35.75],[-39.5,-44.25]]){
    g(x-.75,z-.875,-37.75,z+.875,0xbcaf96,.02);
    for(let a=x-.5;a< -37.8;a+=.75)g(a,z-.875,a+.045,z+.875,0xa59f8f,.026);
  }
  // The asphalt folds around two corners; the footpath continues along both ends of the block.
  g(-36,6.75,-30,8.0,0x686e6b,.021);g(-37.75,8.0,-29.75,9.25,0xb6b5a3,.022);
  for(let i=0;i<4;i++)g(-35.5+i*1.25,2.28,-35+i*1.25,3.5,0xc0bea6,.027);
}

export function buildWestStreet(world:VoxelWorld,keepExisting=false){
  const group=districtGroups(world,keepExisting);
  veranda(frontage(group('west-veranda'),-47.25,7.25));
  gables(frontage(group('west-gables'),-47,-12.5));
  terrace(frontage(group('west-terrace'),-46.75,-34.25));
  gardens(group('west-gardens'));
}
