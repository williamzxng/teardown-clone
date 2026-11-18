import {Vector3} from 'three';
import type {RayHit} from './voxel';

// This height field is the exposed bedrock on the outskirts. Its stepped faces are
// shared by the rendered mesh, contact tests, moving bodies and tool ray casts.
const cell=2,x0=-102,z0=-108,columns=102,rows=96;
const heights=new Float32Array(columns*rows);
const height=(i:number,j:number)=>i>=0&&j>=0&&i<columns&&j<rows?heights[i+j*columns]:0;
function bluff(offset:number,along:number,seed:number){
  const toe=offset-1.8*Math.sin(along*.072+seed)-1.0*Math.sin(along*.19+seed*.5);
  if(toe<0||toe>23)return 0;
  const ridge=3.5+1.0*Math.sin(along*.083+seed)+.65*Math.cos(along*.14-seed);
  const front=toe<1.6?ridge*.57:toe<4?ridge:ridge+Math.min(toe-4,5)*.38;
  return Math.max(0,Math.round(Math.min(front,(23-toe)*.72)*4)/4);
}
for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
  const x=x0+(i+.5)*cell,z=z0+(j+.5)*cell;
  let edge=0;
  if(z>=-88&&z<=64)edge=Math.max(bluff(-72-x,z,1.5),bluff(x-72,z,.3));
  if(x>=-92&&x<=92)edge=Math.max(edge,bluff(-83-z,x,.6),bluff(z-55,x,2.1));
  heights[i+j*columns]=edge;
}

function clear(x:number,z:number){return x>=-68&&x<=68&&z>=-79&&z<=51;}
function heightAt(x:number,z:number){
  return clear(x,z)?0:height(Math.floor((x-x0)/cell),Math.floor((z-z0)/cell));
}
function raycast(origin:Vector3,direction:Vector3,range:number,identify:boolean):RayHit|null{
  const length=direction.length();
  if(!length||range<0)return null;
  const dx=direction.x/length,dy=direction.y/length,dz=direction.z/length;
  if(clear(origin.x,origin.z)&&clear(origin.x+dx*range,origin.z+dz*range))return null;
  let start=0;
  for(const [p,d,lo,hi] of [[origin.x,dx,x0,x0+columns*cell],[origin.z,dz,z0,z0+rows*cell]]){
    if(!d){if(p<lo||p>hi)return null;continue;}
    const a=(lo-p)/d,b=(hi-p)/d;
    start=Math.max(start,Math.min(a,b));range=Math.min(range,Math.max(a,b));
  }
  if(start>range)return null;
  let i=Math.floor((origin.x+dx*start-x0)/cell),j=Math.floor((origin.z+dz*start-z0)/cell);
  const sx=Math.sign(dx),sz=Math.sign(dz);
  let nextX=dx?(x0+(i+(sx>0?1:0))*cell-origin.x)/dx:Infinity;
  let nextZ=dz?(z0+(j+(sz>0?1:0))*cell-origin.z)/dz:Infinity;
  let t=start,nx=0,ny=1,nz=0;
  while(t<=range){
    const top=height(i,j),next=Math.min(nextX,nextZ,range),y=origin.y+dy*t;
    if(top>0){
      let hit=t;
      if(y>top&&dy<0){hit=(top-origin.y)/dy;nx=0;ny=1;nz=0;}
      else if(y<0&&dy>0){hit=-origin.y/dy;nx=0;ny=-1;nz=0;}
      else if(y>top||y<0)hit=Infinity;
      if(Number.isFinite(hit)&&hit<=next){
        const result:RayHit={point:new Vector3(origin.x+dx*hit,origin.y+dy*hit,origin.z+dz*hit),normal:new Vector3(nx,ny,nz),material:'stone'};
        if(identify)result.target={kind:'terrain'};
        return result;
      }
    }
    if(next>=range)break;
    if(nextX<nextZ){t=nextX;nextX+=cell/Math.abs(dx);i+=sx;nx=-sx;ny=0;nz=0;}
    else{t=nextZ;nextZ+=cell/Math.abs(dz);j+=sz;nx=0;ny=0;nz=-sz;}
  }
  return null;
}

type Point=[number,number,number];
type Face=(a:Point,b:Point,c:Point,color:number,d?:Point)=>void;
export const coastalBank={heightAt,raycast,flatGround:(minX:number,minZ:number,maxX:number,maxZ:number)=>clear(minX,minZ)&&clear(maxX,maxZ)};
export function drawCoastalBank(face:Face){
  const cap=[0x85936c,0x89956c,0x82916c,0x8d986f],shale=[0x9a988a,0xa6a292,0xa19c8c,0x989689];
  for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
    const top=height(i,j);
    if(!top)continue;
    const x=x0+i*cell,z=z0+j*cell,ex=x+cell,ez=z+cell,shade=(Math.floor(i/3)+Math.floor(j/2))%4;
    face([x,top,z],[x,top,ez],[ex,top,ez],cap[shade],[ex,top,z]);
    const side=(h:number,ax:number,az:number,bx:number,bz:number)=>{
      if(h>=top)return;
      const strip=(a:number,b:number,color:number)=>face([ax,a,az],[bx,a,bz],[bx,b,bz],color,[ax,b,az]);
      const turf=top-.25,vein=Math.floor((top-.75)*2)/2;
      if(h<vein){strip(h,vein,shale[shade]);strip(vein,Math.min(vein+.15,turf),0xb4ac98);}
      const start=Math.max(h,vein+.15);
      if(start<turf)strip(start,turf,shale[(shade+1)%4]);
      strip(Math.max(h,turf),top,0x7d8266);
    };
    side(height(i-1,j),x,z,x,ez);side(height(i+1,j),ex,ez,ex,z);
    side(height(i,j-1),ex,z,x,z);side(height(i,j+1),x,ez,ex,ez);
  }
}
