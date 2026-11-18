import * as THREE from 'three';

// Retain the outer contacts of the lowest touching faces. Their convex hull
// describes which part of a roof's weight the pavement or a ledge can carry.
export class SectionContact {
  private samples:number[]=[];
  private rim=Array.from({length:8},()=>new THREE.Vector3());
  private directions=Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]);
  private scores=new Float64Array(8);
  private hull:THREE.Vector3[]=[];
  readonly pivot=new THREE.Vector3();
  lift=-Infinity;
  stable=false;

  clear(){this.lift=-Infinity;this.samples.length=0;this.stable=false;}

  add(x:number,y:number,z:number,lift:number){
    if(lift<this.lift-.025)return;
    if(lift>this.lift+.025)this.samples.length=0;
    this.lift=Math.max(this.lift,lift);
    this.samples.push(x,y,z,lift);
  }

  resolve(center:THREE.Vector3){
    this.scores.fill(-Infinity);
    let minY=Infinity;
    for(let i=0;i<this.samples.length;i+=4){
      const x=this.samples[i],y=this.samples[i+1],z=this.samples[i+2];
      if(this.samples[i+3]<this.lift-.025)continue;
      minY=Math.min(minY,y);
      for(let j=0;j<8;j++){
        const score=x*this.directions[j][0]+z*this.directions[j][1];
        if(score>this.scores[j]){this.scores[j]=score;this.rim[j].set(x,y,z);}
      }
    }
    const hull=this.hull;hull.length=0;
    for(const p of this.rim){
      const last=hull[hull.length-1];
      if(!last||last.x!==p.x||last.z!==p.z)hull.push(p);
    }
    if(hull.length>1&&hull[0].equals(hull[hull.length-1]))hull.pop();
    const {x,z}=center;
    let inside=hull.length>=3,closest=Infinity;
    for(let i=0;i<hull.length;i++){
      const a=hull[i],b=hull[(i+1)%hull.length],dx=b.x-a.x,dz=b.z-a.z;
      const ax=x-a.x,az=z-a.z;
      if(dx*az-dz*ax<0)inside=false;
      const t=THREE.MathUtils.clamp((ax*dx+az*dz)/(dx*dx+dz*dz||1),0,1);
      const px=a.x+t*dx,pz=a.z+t*dz,d=(x-px)**2+(z-pz)**2;
      if(d<closest){closest=d;this.pivot.set(px,a.y+t*(b.y-a.y),pz);}
    }
    this.stable=inside||closest<.025**2;
    if(inside)this.pivot.set(x,minY,z);
  }
}

const extent=new THREE.Vector3();
// A normal impulse at the bearing edge converts downward speed into rotation.
// Tangential impulses let the body roll around that edge or slide across it.
export function respondToContact(velocity:THREE.Vector3,spin:THREE.Vector3,center:THREE.Vector3,
  bounds:THREE.Box3,contact:SectionContact,dt:number){
  bounds.getSize(extent);
  const ix=12/Math.max(.12,extent.y**2+extent.z**2);
  const iy=12/Math.max(.12,extent.x**2+extent.z**2);
  const iz=12/Math.max(.12,extent.x**2+extent.y**2);
  const rx=contact.pivot.x-center.x,ry=contact.pivot.y-center.y,rz=contact.pivot.z-center.z;
  const incoming=velocity.y+spin.z*rx-spin.x*rz;
  const restitution=incoming< -1.4?.13:0;
  const impulse=Math.max(0,-incoming*(1+restitution)/(1+rz*rz*ix+rx*rx*iz));
  velocity.y+=impulse;spin.x-=rz*impulse*ix;spin.z+=rx*impulse*iz;
  const tx=-(velocity.x+spin.y*rz-spin.z*ry)/(1+ry*ry*iz+rz*rz*iy);
  const tz=-(velocity.z+spin.x*ry-spin.y*rx)/(1+ry*ry*ix+rx*rx*iy);
  const grip=Math.min(1,.55*impulse/(Math.hypot(tx,tz)||1));
  velocity.x+=tx*grip;velocity.z+=tz*grip;
  spin.x+=ry*tz*grip*ix;spin.y+=(rz*tx-rx*tz)*grip*iy;spin.z-=ry*tx*grip*iz;
  // Multiple contacts spread the load on a broad face and dissipate rocking.
  const damping=Math.exp(-dt*(contact.stable?12:1.15));
  spin.multiplyScalar(damping);spin.clampLength(0,7);
  if(contact.stable){
    const drag=Math.exp(-dt*6);velocity.x*=drag;velocity.z*=drag;
  }
}
