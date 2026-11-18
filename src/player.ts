import {Vector3, PerspectiveCamera} from 'three'
import {VoxelWorld} from './voxel'

const eyeHeight=1.60
const playerHeight=1.78
const playerRadius=.225
export class Player {
  feet=new Vector3()
  yaw=0
  pitch=0
  vertical=0
  grounded=false
  moving=false
  constructor(private camera:PerspectiveCamera,private world:VoxelWorld,private vehicleSolid?:(x:number,y:number,z:number)=>boolean){this.reset()}
  saveState(){
    return {feet:this.feet.toArray(),yaw:this.yaw,pitch:this.pitch,vertical:this.vertical,grounded:this.grounded}
  }
  restoreState(data:ReturnType<Player['saveState']>){
    if(!Array.isArray(data.feet)||data.feet.length!==3||![...data.feet,data.yaw,data.pitch,data.vertical].every(Number.isFinite))throw Error('Invalid player checkpoint')
    this.feet.fromArray(data.feet);this.yaw=data.yaw;this.pitch=data.pitch
    this.vertical=data.vertical;this.grounded=data.grounded;this.moving=false
    this.applyView()
  }
  standAt(feet:Vector3,yaw:number){
    this.feet.copy(feet);this.yaw=yaw;this.pitch=0
    this.vertical=0;this.grounded=false;this.moving=false
    this.applyView()
  }
  moveToClearStreetIfBlocked(streets:readonly Vector3[]){
    if(!this.overlaps(this.feet.x,this.feet.y,this.feet.z,true))return
    const clear=streets.find(p=>!this.overlaps(p.x,p.y,p.z,true))
    if(clear)this.standAt(clear,this.yaw)
  }
  reset(){
    this.feet.set(0,.02,4.5)
    this.yaw=.23
    this.pitch=-.005
    this.vertical=0
    this.grounded=false
    this.moving=false
    this.applyView()
  }
  look(dx:number,dy:number){
    this.yaw-=dx*.00205
    this.pitch=Math.max(-1.5,Math.min(1.5,this.pitch-dy*.00205))
    this.applyView()
  }
  private applyView(){
    this.camera.position.copy(this.feet)
    this.camera.position.y+=eyeHeight
    this.camera.rotation.set(this.pitch,this.yaw,0,'YXZ')
    this.camera.updateMatrixWorld()
  }
  private overlaps(x:number,y:number,z:number,checkInterior=false){
    if(y<-.002) return true
    // A restored player can straddle a thin wall with all four corners in the clear.
    const offsets=checkInterior?[-playerRadius,0,playerRadius]:[-playerRadius,playerRadius]
    for(const dx of offsets){
      for(const dz of offsets){
        for(let dy=.025;dy<playerHeight;dy+=.23){
          if(this.world.solidAt(x+dx,y+dy,z+dz)||this.vehicleSolid?.(x+dx,y+dy,z+dz)) return true
        }
        if(this.world.solidAt(x+dx,y+playerHeight-.01,z+dz)||this.vehicleSolid?.(x+dx,y+playerHeight-.01,z+dz)) return true
      }
    }
    return false
  }
  private horizontal(dx:number,dz:number){
    const x=Math.max(-49,Math.min(49,this.feet.x+dx))
    const z=Math.max(-62,Math.min(49,this.feet.z+dz))
    if(!this.overlaps(x,this.feet.y,z)) this.feet.set(x,this.feet.y,z)
    else if(this.grounded && !this.overlaps(x,this.feet.y+.26,z)) this.feet.set(x,this.feet.y+.26,z)
  }
  update(dt:number,side:number,forward:number,jump:boolean,sprint:boolean){
    const scale=1/Math.max(1,Math.hypot(side,forward))
    const speed=(sprint?6.4:4.3)*scale
    const dx=(Math.cos(this.yaw)*side-Math.sin(this.yaw)*forward)*speed
    const dz=(-Math.sin(this.yaw)*side-Math.cos(this.yaw)*forward)*speed
    this.moving=Math.hypot(dx,dz)>.05
    if(jump && this.grounded){this.vertical=5.8;this.grounded=false}
    const steps=Math.max(1,Math.ceil(dt/.012))
    const step=dt/steps
    for(let i=0;i<steps;i++){
      if(dx) this.horizontal(dx*step,0)
      if(dz) this.horizontal(0,dz*step)
      this.vertical=Math.max(-18,this.vertical-16*step)
      const oldY=this.feet.y
      const newY=oldY+this.vertical*step
      if(this.overlaps(this.feet.x,newY,this.feet.z)){
        let clear=oldY,blocked=newY
        for(let t=0;t<5;t++){
          const mid=(clear+blocked)/2
          if(this.overlaps(this.feet.x,mid,this.feet.z))blocked=mid
          else clear=mid
        }
        this.feet.y=clear
        this.grounded=this.vertical<=0
        this.vertical=0
      }else{
        this.feet.y=newY
        this.grounded=false
      }
    }
    this.applyView()
  }
}
