import * as THREE from 'three';
import type {VoxelWorld} from './voxel';

export const TANK_FLOOR=7;
export const TANK_RADIUS=2.75;
export const ORIGINAL_RADIUS=2.25;
const CELL=.25;
const sides=[[1,0],[-1,0],[0,1],[0,-1]];
export type Opening={x:number;y:number;z:number;nx:number;ny:number;nz:number;key:number;floor:boolean};
const probeKey=(x:number,y:number,z:number)=>x+16+(z+16)*32+(y+1)*1024;

export function tankProfile(cx:number,cz:number,radius:number,world?:VoxelWorld){
  const probes:Opening[]=[],interior:[number,number][]=[];
  const across=Math.round(radius/CELL),inside=(x:number,z:number)=>(x+.5)**2+(z+.5)**2<=across*across;
  let floorCount=0;
  for(let iz=-across;iz<across;iz++)for(let ix=-across;ix<across;ix++){
    if(!inside(ix,iz))continue;
    const x=cx+ix*CELL,z=cz+iz*CELL;
    world?.box(x,TANK_FLOOR-CELL,z,x+CELL,TANK_FLOOR,z+CELL,0x874e3c,'metal','water-tower');
    probes.push({x:x+.125,y:TANK_FLOOR-.125,z:z+.125,nx:0,ny:-1,nz:0,key:probeKey(ix,-1,iz),floor:true});floorCount++;
    const open=sides.filter(([dx,dz])=>!inside(ix+dx,iz+dz));
    if(!open.length){interior.push([ix,iz]);continue;}
    const sx=open.reduce((v,[dx])=>v+dx,0),sz=open.reduce((v,[,dz])=>v+dz,0),len=Math.hypot(sx,sz);
    for(let iy=0;iy<10;iy++){
      const y=TANK_FLOOR+iy*CELL,band=iy===2||iy===8;
      world?.box(x,y,z,x+CELL,y+CELL,z+CELL,band?0x805746:0xab674b,'metal','water-tower');
      probes.push({x:x+.125,y:y+.125,z:z+.125,nx:sx/len,ny:0,nz:sz/len,key:probeKey(ix,iy,iz),floor:false});
    }
  }
  if(world)for(const [y,r,color] of [[9.5,radius+.25,0x736b57],[9.75,radius-.25,0x808674],[10,radius-.75,0x899080],[10.25,radius-1.5,0x909687]]){
    for(let iz=-r;iz<r;iz+=CELL){
      const span=Math.max(CELL,Math.round(Math.sqrt(Math.max(0,r*r-(iz+.125)**2))*4)/4);
      world.box(cx-span,y,cz+iz,cx+span,y+CELL,cz+iz+CELL,color,'metal','water-tower');
    }
  }
  return {radius,probes,interior,floorCount,area:interior.length*CELL*CELL};
}
export type TankProfile=ReturnType<typeof tankProfile>;

// Exactly the empty voxels inside the stepped wall. No part of the water intersects a casing cell.
export function reservoirGeometry(profile:TankProfile){
  const positions:number[]=[],normals:number[]=[],indices:number[]=[];
  const occupied=new Set(profile.interior.map(([x,z])=>x+32*z));
  function face(verts:number[][],normal:number[]){
    const start=positions.length/3;for(const v of verts){positions.push(...v);normals.push(...normal);}
    indices.push(start,start+1,start+2,start,start+2,start+3);
  }
  for(const [ix,iz] of profile.interior){
    const l=ix*CELL,r=l+CELL,b=iz*CELL,f=b+CELL;
    face([[l,1,f],[r,1,f],[r,1,b],[l,1,b]],[0,1,0]);
    face([[l,0,b],[r,0,b],[r,0,f],[l,0,f]],[0,-1,0]);
    if(!occupied.has(ix+1+32*iz))face([[r,0,b],[r,1,b],[r,1,f],[r,0,f]],[1,0,0]);
    if(!occupied.has(ix-1+32*iz))face([[l,0,f],[l,1,f],[l,1,b],[l,0,b]],[-1,0,0]);
    if(!occupied.has(ix+32*(iz+1)))face([[r,0,f],[r,1,f],[l,1,f],[l,0,f]],[0,0,1]);
    if(!occupied.has(ix+32*(iz-1)))face([[l,0,b],[l,1,b],[r,1,b],[r,0,b]],[0,0,-1]);
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));geo.setIndex(indices);geo.computeBoundingSphere();return geo;
}
