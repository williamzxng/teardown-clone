import * as THREE from 'three';
import {makePropModels, type PropKind} from './prop-models';
import type {ConstructionTruck} from './truck';
import type {Impact, RayHit, VoxelWorld} from './voxel';

export interface Setting {x:number; z:number; base:number; items:PropKind[]; yaw?:number}
type Triple = [number,number,number];
interface Body {
  kind:PropKind; slot:number; position:THREE.Vector3; rotation:THREE.Euler;
  velocity:THREE.Vector3; spin:THREE.Vector3; broken:boolean; asleep:boolean;
}
interface SavedBody {position:Triple; rotation:Triple; velocity:Triple; spin:Triple; broken:boolean; asleep:boolean}
interface Batch {mesh:THREE.InstancedMesh; proxy:THREE.Mesh}
const triple=(v:THREE.Euler|THREE.Vector3):Triple=>[v.x,v.y,v.z];
// A plate's raised lip is above the well where the next piece of tableware sits.
const nestingDepth=(below:PropKind,above:PropKind)=>
  below==='plate' && (above==='plate'||above==='mug'||above==='bowl') ? .031 : 0;
const isSheet=(kind:PropKind)=>kind==='loose-page'||kind==='newspaper';

/** Tableware and book bindings are smaller than the structural grid. */
export class BreakableProps {
  private models=makePropModels();
  private material=new THREE.MeshLambertMaterial({vertexColors:true});
  private batches=new Map<PropKind,Batch>();
  private bodies:Body[]=[];
  private transform=new THREE.Object3D();
  private ray=new THREE.Raycaster();
  private hits:THREE.Intersection[]=[];
  private offset=new THREE.Vector3();
  private extents=new THREE.Vector3();
  private lower=new THREE.Vector3();
  private current=new THREE.Vector3();
  private supportTimer=0;

  constructor(private world:VoxelWorld,private scene:THREE.Scene,layout:Setting[]) {
    const counts=new Map<PropKind,number>();
    for(const setting of layout){
      let bottom=setting.base;
      for(const [i,kind] of setting.items.entries()){
        if(i)bottom-=nestingDepth(setting.items[i-1],kind);
        const slot=counts.get(kind)??0, h=this.models[kind].half.y;
        this.bodies.push({kind,slot,position:new THREE.Vector3(setting.x+i%2*.018,bottom+h,setting.z),
          rotation:new THREE.Euler(0,(setting.yaw??0)+i%2*.09,0),velocity:new THREE.Vector3(),spin:new THREE.Vector3(),
          broken:false,asleep:true});
        counts.set(kind,slot+1);
        bottom+=2*h;
      }
    }
    for(const [kind,count] of counts){
      const geometry=this.models[kind].geometry,mesh=new THREE.InstancedMesh(geometry,this.material,count);
      mesh.name=kind;mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.batches.set(kind,{mesh,proxy:new THREE.Mesh(geometry,this.material)});
      scene.add(mesh);
    }
    for(const b of this.bodies)this.pose(b);
    world.props=this;
  }
  private pose(b:Body){
    const batch=this.batches.get(b.kind)!;
    this.transform.position.copy(b.position);
    this.transform.rotation.copy(b.rotation);
    this.transform.scale.setScalar(b.broken?0:1);
    this.transform.updateMatrix();
    batch.mesh.setMatrixAt(b.slot,this.transform.matrix);batch.mesh.instanceMatrix.needsUpdate=true;
  }
  attachmentFrame(index:number,out:THREE.Matrix4){
    const b=this.bodies[index];if(!b||b.broken)return false;
    out.makeRotationFromEuler(b.rotation).setPosition(b.position);return true;
  }
  raycast(origin:THREE.Vector3,dir:THREE.Vector3,max:number,identify=false){
    this.ray.set(origin,dir);this.ray.far=max;
    let result:RayHit|null=null;
    for(let i=0;i<this.bodies.length;i++){
      const b=this.bodies[i];
      if(b.broken)continue;
      const model=this.models[b.kind];
      if(this.ray.ray.distanceSqToPoint(b.position)>model.half.lengthSq())continue;
      const proxy=this.batches.get(b.kind)!.proxy;
      proxy.position.copy(b.position);proxy.rotation.copy(b.rotation);proxy.updateMatrixWorld(true);
      this.hits.length=0;this.ray.intersectObject(proxy,false,this.hits);
      const hit=this.hits[0];
      if(hit?.face){
        this.ray.far=hit.distance;
        result={point:hit.point,normal:hit.face.normal.clone().transformDirection(proxy.matrixWorld),material:model.material};
        if(identify)result.target={kind:'prop',index:i};
      }
    }
    return result;
  }
  private fracture(b:Body,velocity:THREE.Vector3){
    const model=this.models[b.kind],book=model.material==='paper';
    b.broken=true;
    this.world.emitPropFragments(b.position,model.material,book?model.accent:model.color,book?8:7,velocity);
    this.world.emitPropFragments(b.position,model.material,book?model.color:model.accent,book?3:2,velocity);
    this.pose(b);
  }
  damage(center:THREE.Vector3,radius:number,strength:number,impact?:Impact){
    let removed=0;
    for(const b of this.bodies){
      if(b.broken)continue;
      const half=this.models[b.kind].half;
      if(b.position.distanceToSquared(center)>(radius+half.length())**2)continue;
      // Measure from the oriented body so a hit on the lip of a plate counts.
      this.transform.quaternion.setFromEuler(b.rotation).invert();
      this.offset.copy(center).sub(b.position).applyQuaternion(this.transform.quaternion);
      this.extents.copy(this.offset).clamp(this.lower.copy(half).negate(),half);
      const distance=this.offset.distanceTo(this.extents);
      if(distance>radius)continue;
      const force=strength*(1-distance/radius);
      const kick=this.offset.copy(b.position).sub(center);
      if(kick.lengthSq()<.00001)kick.set(0,1,0);
      kick.normalize().multiplyScalar(2+4*force);kick.y+=1.2;
      if(impact)kick.addScaledVector(impact.velocity,.55);
      if(force>.26){this.fracture(b,kick);removed++;}
      else{b.asleep=false;b.velocity.add(kick);b.spin.set(kick.z,1.4,-kick.x);}
    }
    return removed;
  }
  hitByVehicle(truck:ConstructionTruck){
    const kick=this.offset.set(-Math.sin(truck.facing)*truck.speed,2,-Math.cos(truck.facing)*truck.speed);
    for(const b of this.bodies){
      if(!b.broken && b.position.distanceToSquared(truck.position)<17 && truck.containsPoint(b.position.x,b.position.y,b.position.z)){
        this.fracture(b,kick);
      }
    }
  }
  private restingHeight(b:Body,x:number,z:number,from:number,to:number){
    let floor=this.world.surfaceBelow(x,z,from+.002,to)??0;
    for(const other of this.bodies){
      if(other===b||other.broken||!other.asleep)continue;
      const h=this.models[other.kind].half,top=other.position.y+h.y-nestingDepth(other.kind,b.kind);
      if(top<=floor||top>from+.002||top<to)continue;
      if(Math.abs(x-other.position.x)<.76*h.x&&Math.abs(z-other.position.z)<.76*h.z)floor=top;
    }
    return floor;
  }
  private supported(b:Body){
    const p=b.position,bottom=p.y-this.models[b.kind].half.y;
    if(bottom<=.015||this.world.solidAt(p.x,bottom-.015,p.z))return true;
    if(isSheet(b.kind)&&this.world.waterFlow&&this.world.hasWaterFlow?.()!==false){
      const immersion=this.world.waterFlow(p.x,bottom-.035,p.z,this.current);
      if(immersion>0&&Math.abs(this.current.y)<.3&&Math.abs(immersion-.030)<.012)return true;
    }
    return bottom-this.restingHeight(b,p.x,p.z,bottom+.018,bottom-.022)<.023;
  }
  private followWater(b:Body,dt:number){
    const p=b.position,v=b.velocity,model=this.models[b.kind];
    const probe=p.y-model.half.y-.035;
    const immersion=this.world.waterFlow!(p.x,probe,p.z,this.current);
    if(immersion<=0)return false;
    const sheet=isSheet(b.kind);
    const paper=model.material==='paper';
    const jet=Math.abs(this.current.y)>.3;
    const speed=this.current.length();
    const floatHeight=probe+immersion+model.half.y+.005;
    if(!sheet && speed<(paper?.24:.7))return false;
    if(b.asleep && speed<.08 && (!sheet||Math.abs(floatHeight-p.y)<.012))return false;
    if(sheet&&!jet&&speed<.055&&Math.abs(floatHeight-p.y)<.004&&v.lengthSq()<.004){
      v.set(0,0,0);b.spin.set(0,0,0);b.asleep=true;return false;
    }
    b.asleep=false;
    const coupling=1-Math.exp(-dt*(sheet?9:paper?3:1.6));
    v.x+=(this.current.x-v.x)*coupling;
    v.z+=(this.current.z-v.z)*coupling;
    if(jet)v.y+=(this.current.y-v.y)*coupling;
    else if(sheet){
      const rise=THREE.MathUtils.clamp((floatHeight-p.y)*11,-1.5,2.8);
      v.y+=(rise-v.y)*(1-Math.exp(-dt*13));
      const leveling=Math.exp(-dt*6);
      b.rotation.x*=leveling;b.rotation.z*=leveling;b.spin.x*=leveling;b.spin.z*=leveling;
    }
    b.spin.y+=(THREE.MathUtils.clamp(this.current.x*.31-this.current.z*.22,-2,2)-b.spin.y)*coupling;
    return sheet&&!jet;
  }
  private verticalRadius(b:Body){
    const half=this.models[b.kind].half;
    if(b.rotation.x===0&&b.rotation.z===0)return half.y;
    const m=this.transform.matrix.makeRotationFromEuler(b.rotation).elements;
    return Math.abs(m[1])*half.x+Math.abs(m[5])*half.y+Math.abs(m[9])*half.z;
  }
  private move(b:Body,dt:number,afloat:boolean){
    const p=b.position,v=b.velocity,model=this.models[b.kind],bottom=p.y-this.verticalRadius(b);
    if(!afloat)v.y=Math.max(-20,v.y-12*dt);
    const x=p.x+v.x*dt,z=p.z+v.z*dt;
    if(this.world.solidAt(x,p.y,p.z))v.x*=-.35;else p.x=x;
    if(this.world.solidAt(p.x,p.y,z))v.z*=-.35;else p.z=z;
    b.rotation.x+=b.spin.x*dt;b.rotation.y+=b.spin.y*dt;b.rotation.z+=b.spin.z*dt;
    const height=this.verticalRadius(b),next=p.y+v.y*dt-height;
    const floor=v.y<=0||next<bottom?this.restingHeight(b,p.x,p.z,Math.max(bottom,next)+.02,Math.min(bottom,next)-.012):0;
    if(next<floor||(v.y<=0&&Math.min(next,bottom)<=floor+.001)){
      p.y=floor+height;
      if(model.material==='ceramic'&&v.y< -3.45){this.fracture(b,v);return;}
      if(v.y<0){const rebound=-v.y*(b.kind==='mug'?.22:.1);v.y=rebound>.5?rebound:0;}
      const grip=Math.exp(-9*dt);v.x*=grip;v.z*=grip;b.spin.y*=grip;
      // Rock about the contacting edge toward the nearest face, including upside down.
      const tiltX=b.rotation.x-Math.PI*Math.round(b.rotation.x/Math.PI);
      const tiltZ=b.rotation.z-Math.PI*Math.round(b.rotation.z/Math.PI);
      const angularDrag=Math.exp(-dt*(model.material==='ceramic'?6.6:8.5));
      b.spin.x=(b.spin.x-tiltX*74*dt)*angularDrag;
      b.spin.z=(b.spin.z-tiltZ*74*dt)*angularDrag;
      if(v.lengthSq()<.0025&&b.spin.lengthSq()<.004&&Math.abs(tiltX)+Math.abs(tiltZ)<.006){
        v.set(0,0,0);b.spin.set(0,0,0);b.rotation.x-=tiltX;b.rotation.z-=tiltZ;
        p.y=floor+model.half.y;b.asleep=true;
      }
    }else if(v.y>0&&this.world.solidAt(p.x,p.y+height+v.y*dt,p.z))v.y*=-.25;
    else p.y+=v.y*dt;
  }
  update(dt:number){
    this.supportTimer-=dt;
    const check=this.supportTimer<=0;
    if(check)this.supportTimer=.13;
    const wet=!!this.world.waterFlow && this.world.hasWaterFlow?.()!==false;
    for(const b of this.bodies){
      if(b.broken||(b.asleep&&!check))continue;
      if(b.asleep && check && !this.supported(b)){b.asleep=false;b.spin.x=.85;b.spin.z=-.6;}
      if(b.asleep&&!wet)continue;
      const steps=Math.max(1,Math.ceil(dt/.016));
      let moved=false;
      for(let i=0;i<steps&&!b.broken;i++){
        const delta=dt/steps,afloat=wet&&this.followWater(b,delta);
        if(b.asleep)break;
        this.move(b,delta,afloat);moved=true;
      }
      if(moved)this.pose(b);
    }
  }
  saveState():SavedBody[]{
    return this.bodies.map(b=>({position:triple(b.position),rotation:triple(b.rotation),velocity:triple(b.velocity),
      spin:triple(b.spin),broken:b.broken,asleep:b.asleep}));
  }
  restoreState(saved:SavedBody[],legacyCount?:number){
    const isTriple=(v:unknown)=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
    if(!Array.isArray(saved)||(saved.length!==this.bodies.length&&saved.length!==legacyCount)||!saved.every(s=>s
      &&[s.position,s.rotation,s.velocity,s.spin].every(isTriple)
      &&typeof s.broken==='boolean'&&typeof s.asleep==='boolean'))throw Error('Invalid prop checkpoint');
    saved.forEach((s,i)=>{
      const b=this.bodies[i];
      b.position.fromArray(s.position);b.rotation.set(...s.rotation);b.velocity.fromArray(s.velocity);b.spin.fromArray(s.spin);
      b.broken=s.broken;b.asleep=s.asleep;this.pose(b);
    });
    if(saved.length<this.bodies.length)this.fitLegacyTown(saved.length);
  }
  fitLegacyTown(start=0){
    for(const b of this.bodies.slice(start)){
      if(!this.supported(b)||this.world.solidAt(b.position.x,b.position.y,b.position.z)){b.broken=true;this.pose(b);}
    }
  }
  dispose(){
    if(this.world.props===this)this.world.props=undefined;
    for(const {mesh} of this.batches.values()){this.scene.remove(mesh);mesh.dispose();}
    for(const model of Object.values(this.models))model.geometry.dispose();
    this.material.dispose();
  }
}
