import { VoxelWorld, type MaterialKind } from './voxel'

type PaintGround = (x0:number,z0:number,x1:number,z1:number,color:number,level?:number)=>void

export function buildWorksYard(world:VoxelWorld,ground:PaintGround){
  // Turn off the existing intersection, circle the yard and rejoin Main Street.
  ground(22.5,7,29.5,29.5,0x656968,.014)
  ground(3.75,22.5,29.5,29.5,0x686b68,.017)
  ground(4.25,9.25,22.5,22.5,0xb8a789,.012)
  for(let z=9;z<25;z+=4.5)ground(25.92,z,26.08,z+2,0xc7b17b,.025)
  for(let x=6;x<25;x+=4.5)ground(x,25.92,x+2,26.08,0xc7b17b,.025)
  for(let i=0;i<96;i++){
    const x=4.4+((i*37)%178)*.1,z=9.4+((i*31)%126)*.1
    ground(x,z,x+.20,z+.11,i%3===0?0xab9b81:0xc5b497,.019)
  }

  const shed=(x0:number,y0:number,z0:number,x1:number,y1:number,z1:number,color:number,kind:MaterialKind)=>
    world.box(x0,y0,z0,x1,y1,z1,color,kind,'works-yard-shed')
  shed(7,0,11.25,18,.25,18.5,0xa8a69b,'stone')
  for(const x of [7,12.25,17.5])for(const z of [11.25,18]){
    shed(x,.25,z,x+.5,4.25,z+.5,0xaf8662,'wood')
    shed(x-.25,.25,z-.25,x+.75,.5,z+.75,0x858987,'metal')
  }
  for(const z of [11.25,18])shed(7,4,z,18,4.5,z+.5,0xa4a09a,'metal')
  for(let x=7;x<18;x+=1.25)shed(x,4.25,11.25,x+.25,4.5,18.5,0xc09e70,'wood')
  for(let z=11.25;z<18.5;z+=.5)shed(7,4.5,z,12.75,4.75,z+.5,z%1===.25?0x738784:0x83918b,'metal')
  // Plywood walls leave both vehicle bays open to the yard.
  for(let x=7;x<17.75;x+=1.5)
    shed(x,.25,11.5,Math.min(x+1.5,17.75),3.25,11.75,x%3===1?0xa58661:0xb79a70,'wood')
  shed(7,.25,11.75,7.25,2.5,18.25,0xab8961,'wood')
  shed(7.25,3,18.25,12.25,4,18.5,0x425c58,'metal')
  for(let layer=0;layer<4;layer++)for(let j=0;j<4;j++){
    const height=.25*layer
    world.box(18.75,height,11+j*.5,21.75,height+.25,11.5+j*.5,
      (layer+j)%2?0xb09269:0xc5a97b,'wood','yard-lumber')
  }
  for(let i=0;i<3;i++){
    const x=4.75+i*1.25,z=20
    world.box(x,0,z,x+.75,.25,z+.75,0x5b6058,'metal','yard-marker-'+i)
    world.box(x+.25,.25,z+.25,x+.5,.75,z+.5,0xcc6739,'plaster','yard-marker-'+i)
    world.box(x+.25,.5,z+.25,x+.5,.75,z+.5,0xe3cda6,'plaster','yard-marker-'+i)
  }
}
