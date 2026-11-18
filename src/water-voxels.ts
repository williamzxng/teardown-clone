import * as THREE from 'three';

const STEP=.25;
// A flow centred exactly on a voxel seam must quantise to the same cell as it drains.
const gridIndex=(metres:number)=>Math.floor(metres/STEP+1e-8);
const corners=[
  [[1,0,0],[1,1,0],[1,1,1],[1,0,1]], [[0,0,1],[0,1,1],[0,1,0],[0,0,0]],
  [[0,1,1],[1,1,1],[1,1,0],[0,1,0]], [[0,0,0],[1,0,0],[1,0,1],[0,0,1]],
  [[1,0,1],[1,1,1],[0,1,1],[0,0,1]], [[0,0,0],[0,1,0],[1,1,0],[1,0,0]],
];
const normals=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const key=(x:number,y:number,z:number)=>x+512+(z+512)*1024+(y+128)*1048576;
const offsets=[1,-1,1048576,-1048576,1024,-1024];

class WaterFaces extends THREE.Mesh<THREE.BufferGeometry,THREE.MeshLambertMaterial> {
  protected quads=0;
  private readonly vertices:Float32Array;
  private readonly lighting:Float32Array;
  private readonly directions:Float32Array;

  constructor(limit:number,opacity:number){
    const geo=new THREE.BufferGeometry(),indices=new Uint32Array(limit*6);
    for(let i=0;i<limit;i++){
      const a=i*4,k=i*6;indices[k]=a;indices[k+1]=a+1;indices[k+2]=a+2;indices[k+3]=a;indices[k+4]=a+2;indices[k+5]=a+3;
    }
    geo.setIndex(new THREE.BufferAttribute(indices,1));geo.setDrawRange(0,0);
    super(geo,new THREE.MeshLambertMaterial({vertexColors:true,transparent:opacity<1,opacity,depthWrite:true}));
    this.frustumCulled=false;this.receiveShadow=true;
    this.vertices=new Float32Array(limit*12);this.lighting=new Float32Array(limit*12);this.directions=new Float32Array(limit*12);
    geo.setAttribute('position',new THREE.BufferAttribute(this.vertices,3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal',new THREE.BufferAttribute(this.directions,3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color',new THREE.BufferAttribute(this.lighting,3).setUsage(THREE.DynamicDrawUsage));
  }

  protected face(x:number,y:number,z:number,w:number,h:number,d:number,side:number,tint:THREE.Color,shade:number){
    const n=normals[side],q=corners[side],offset=this.quads++*12;
    for(let j=0;j<4;j++){
      const k=offset+j*3,p=q[j];
      this.vertices[k]=x+p[0]*w;this.vertices[k+1]=y+p[1]*h;this.vertices[k+2]=z+p[2]*d;
      this.directions[k]=n[0];this.directions[k+1]=n[1];this.directions[k+2]=n[2];
      this.lighting[k]=tint.r*shade;this.lighting[k+1]=tint.g*shade;this.lighting[k+2]=tint.b*shade;
    }
  }

  protected upload(){
    this.geometry.setDrawRange(0,this.quads*6);
    for(const name of ['position','normal','color']){
      const attr=this.geometry.getAttribute(name) as THREE.BufferAttribute;
      attr.clearUpdateRanges();if(this.quads)attr.addUpdateRange(0,this.quads*12);attr.needsUpdate=true;
    }
  }
}

export type WaterNode={x:number;y:number;z:number;vx:number;vy:number;vz:number;radius:number;born?:number;width?:number;thick?:number;tx?:number;tz?:number};

// The water blocks form both the visible stream and a spatial index of its local velocity.
export class VoxelJet extends WaterFaces {
  private lookup=new Map<number,number>();
  private lastLookup=new Map<number,number>();
  private grid=new Int16Array(2048*3);
  private lastGrid=new Int16Array(2048*3);
  private flow=new Float32Array(2048*4);
  private lastFlow=new Float32Array(2048*4);
  private seen=new Float64Array(2048);
  private lastSeen=new Float64Array(2048);
  private readonly tint=new THREE.Color(0x65a9ae);
  constructor(){
    super(2048*6,1);
    this.material.side=THREE.DoubleSide;
    this.name='Water escaping through tank breaches';
  }
  resetHistory(){this.lookup.clear();this.lastLookup.clear();}
  begin(){
    [this.lookup,this.lastLookup]=[this.lastLookup,this.lookup];this.lookup.clear();
    [this.grid,this.lastGrid]=[this.lastGrid,this.grid];
    [this.flow,this.lastFlow]=[this.lastFlow,this.flow];
    [this.seen,this.lastSeen]=[this.lastSeen,this.seen];
    this.quads=0;
  }

  addTrail(trail:WaterNode[],solid:(x:number,y:number,z:number)=>boolean){
    for(let i=0;i<trail.length;i++){
      const a=trail[i],b=trail[i+1]??a;
      const length=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);
      const steps=Math.max(1,Math.ceil(length/(STEP*.58)));
      for(let j=0;j<steps;j++){
        const f=j/steps,x=a.x+(b.x-a.x)*f,y=a.y+(b.y-a.y)*f,z=a.z+(b.z-a.z)*f;
        const vx=a.vx+(b.vx-a.vx)*f,vy=a.vy+(b.vy-a.vy)*f,vz=a.vz+(b.vz-a.vz)*f;
        const tx=a.tx??1,tz=a.tz??0,speed=Math.max(.01,Math.hypot(vx,vy,vz));
        const bx=vy*tz/speed,by=(vz*tx-vx*tz)/speed,bz=-vy*tx/speed;
        const width=Math.max(.05,(a.width??a.radius)*.91),thick=Math.max(.05,(a.thick??a.radius)*.79);
        const nu=Math.max(1,Math.ceil(2*width/.19)),nv=Math.max(1,Math.ceil(2*thick/.19));
        for(let u=0;u<=nu;u++)for(let v=0;v<=nv;v++){
          const su=u/nu*2-1,sv=v/nv*2-1;
          if(nu>2&&nv>2&&Math.abs(su)+Math.abs(sv)>1.78)continue;
          const ix=gridIndex(x+tx*width*su+bx*thick*sv),iy=Math.max(0,gridIndex(y+by*thick*sv));
          const iz=gridIndex(z+tz*width*su+bz*thick*sv),k=key(ix,iy,iz);
          if(this.lookup.has(k)||this.lookup.size>=2048)continue;
          if(solid((ix+.5)*STEP,(iy+.5)*STEP,(iz+.5)*STEP))continue;
          const idx=this.lookup.size,g=3*idx,h=4*idx;
          this.lookup.set(k,idx);this.grid[g]=ix;this.grid[g+1]=iy;this.grid[g+2]=iz;
          this.flow[h]=vx;this.flow[h+1]=vy;this.flow[h+2]=vz;this.flow[h+3]=Math.max(.10,thick*2);
        }
      }
    }
  }

  finish(time:number,solid:(x:number,y:number,z:number)=>boolean){
    // Keep a cell on a live sheet's edge across a briefly missed raster sample.
    // Detached water and obstructed cells disappear immediately.
    const live=this.lookup.size;this.seen.fill(time,0,live);
    if(live)for(const [k,previous] of this.lastLookup){
      if(this.lookup.size>=2048)break;
      if(this.lookup.has(k)||time-this.lastSeen[previous]>.105)continue;
      let connected=false;
      for(const offset of offsets){const neighbor=this.lookup.get(k+offset);if(neighbor!==undefined&&neighbor<live){connected=true;break;}}
      if(!connected)continue;
      const p=previous*3,x=this.lastGrid[p],y=this.lastGrid[p+1],z=this.lastGrid[p+2];
      if(solid((x+.5)*STEP,(y+.5)*STEP,(z+.5)*STEP))continue;
      const i=this.lookup.size;this.lookup.set(k,i);this.seen[i]=this.lastSeen[previous];
      this.grid[i*3]=x;this.grid[i*3+1]=y;this.grid[i*3+2]=z;
      for(let j=0;j<4;j++)this.flow[i*4+j]=this.lastFlow[previous*4+j];
    }
    for(const [k,i] of this.lookup){
      const x=this.grid[i*3],y=this.grid[i*3+1],z=this.grid[i*3+2];
      const mottling=.92+.045*Math.sin(x*.81+y*1.32+z*.64+time*1.95);
      for(let face=0;face<6;face++)if(!this.lookup.has(k+offsets[face])){
        // The wall already supplies this boundary. A second coplanar face
        // changes colour with camera depth precision at a grazing angle.
        const normal=normals[face];
        if(solid((x+.5+normal[0])*STEP,(y+.5+normal[1])*STEP,(z+.5+normal[2])*STEP))continue;
        this.face(x*STEP,y*STEP,z*STEP,STEP,STEP,STEP,face,this.tint,mottling*(face===2?1.14:1));
      }
    }
    this.upload();
  }

  sample(x:number,y:number,z:number,out:THREE.Vector3){
    const slot=this.lookup.get(key(gridIndex(x),gridIndex(y),gridIndex(z)));
    if(slot===undefined)return 0;
    const i=slot*4;out.set(this.flow[i],this.flow[i+1],this.flow[i+2]);return this.flow[i+3];
  }
}

export class VoxelPool extends WaterFaces {
  count=0;
  private readonly tint=new THREE.Color(0x629c9d);
  constructor(maxCells:number){
    super(maxCells*5,1);this.material.side=THREE.DoubleSide;this.name='Spreading surface water';
  }
  begin(){this.quads=0;this.count=0;}
  addTile(x:number,z:number,extent:number,bed:number,top:number,neighbors:number[],shade:number){
    this.count++;
    const x0=x-extent*.5,z0=z-extent*.5;
    this.face(x0,bed,z0,extent,top-bed,extent,2,this.tint,shade);
    for(let e=0;e<4;e++){
      const base=Math.max(bed,neighbors[e]);if(base>=top-.001)continue;
      this.face(x0,base,z0,extent,top-base,extent,[0,1,4,5][e],this.tint,shade*.88);
    }
  }
  finish(){this.upload();}
}
