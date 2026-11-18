import * as THREE from 'three';
import {VoxelWorld,VOXEL_SIZE as S} from './voxel';

interface Tile {key:number;corners:THREE.Vector3[];pose:ReturnType<VoxelWorld['locatePaint']>}
function edges(from:number,to:number){
  const result=[from];
  for(let n=Math.floor(from/S)+1;n*S<to-.000001;n++)result.push(n*S);
  result.push(to);return result;
}

/** Continuous texture coordinates keep the paint seamless. Each quad belongs to
 * the voxel directly behind it and inherits that voxel's motion and damage. */
export class PaintedSign {
  readonly mesh:THREE.Mesh;
  private tiles:Tile[]=[];
  private positions:THREE.BufferAttribute;
  private revision=-1;
  private moving=false;
  private temp=new THREE.Vector3();
  constructor(private world:VoxelWorld,text:string,x:number,y:number,z:number,w:number,h:number,
    yaw:number,anchor:[number,number,number],material:THREE.Material,group?:string){
    const right=new THREE.Vector3(Math.round(Math.cos(yaw)),0,-Math.round(Math.sin(yaw)));
    const normal=new THREE.Vector3(-right.z,0,right.x);
    const center=new THREE.Vector3(x,y,z),mid=center.dot(right);
    const depth=new THREE.Vector3(...anchor).sub(center).dot(normal);
    const u=edges(mid-w/2,mid+w/2),v=edges(y-h/2,y+h/2),uv:number[]=[];
    const pos=(a:number,b:number)=>center.clone().addScaledVector(right,a-mid).setY(b);
    for(let j=0;j+1<v.length;j++)for(let i=0;i+1<u.length;i++){
      const back=pos((u[i]+u[i+1])/2,(v[j]+v[j+1])/2).addScaledVector(normal,depth);
      const cell=back.clone().divideScalar(S).floor().addScalar(.5).multiplyScalar(S);
      const corners=[];
      for(const [a,b] of [[u[i],v[j]],[u[i+1],v[j]],[u[i+1],v[j+1]],[u[i],v[j+1]]]){
        corners.push(pos(a,b).sub(cell));uv.push((a-u[0])/w,(b-v[0])/h);
      }
      this.tiles.push({key:world.registerPaint(back,group),corners,pose:null});
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(this.tiles.length*6),1).setUsage(THREE.DynamicDrawUsage));
    this.positions=new THREE.BufferAttribute(new Float32Array(this.tiles.length*12),3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position',this.positions);
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    this.mesh=new THREE.Mesh(geometry,material);
    this.mesh.name='Paint / '+text;this.mesh.frustumCulled=false;
    this.update();
  }
  update(){
    const rebuild=this.revision!==this.world.geometryRevision;
    if(!rebuild&&!this.moving)return;
    if(rebuild){
      const index=this.mesh.geometry.index!;let count=0;
      this.moving=false;
      this.tiles.forEach((tile,i)=>{
        tile.pose=this.world.locatePaint(tile.key);
        if(!tile.pose)return;
        const n=i*4;
        index.array[count++]=n;index.array[count++]=n+1;index.array[count++]=n+2;
        index.array[count++]=n;index.array[count++]=n+2;index.array[count++]=n+3;
        if(tile.pose.carrier)this.moving=true;
      });
      index.needsUpdate=true;
      this.mesh.geometry.setDrawRange(0,count);
      this.mesh.visible=count>0;
      this.revision=this.world.geometryRevision;
    }
    this.tiles.forEach(({corners,pose},i)=>{
      if(!pose||(!rebuild&&!pose.carrier))return;
      corners.forEach((v,j)=>{
        this.temp.copy(v).applyQuaternion(pose.turn).add(pose.center);
        if(pose.carrier)this.temp.applyQuaternion(pose.carrier.quaternion).add(pose.carrier.position);
        this.positions.setXYZ(i*4+j,this.temp.x,this.temp.y,this.temp.z);
      });
    });
    this.positions.needsUpdate=true;
  }
}
