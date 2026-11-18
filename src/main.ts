import * as THREE from 'three'
import './style.css'
import {VoxelWorld} from './voxel'
import {buildTown} from './town'
import {Toolbelt,ToolSlot} from './tools'
import {Player} from './player'
import {ConstructionTruck} from './truck'
import {TownShadows} from './lighting'
import {unlockGameAudio} from './game-audio'
import {CheckpointStore} from './checkpoint'
import {icon, mountInventory, markEquipped, toolNames} from './interface'

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const canvas=el<HTMLCanvasElement>('world')
type Mode='title'|'playing'|'paused'
type Town=ReturnType<typeof buildTown>
type GameCheckpoint={
  version:1|2|3|4|5|6|7
  world:ReturnType<VoxelWorld['captureCheckpoint']>
  water:ReturnType<Town['water']['captureCheckpoint']>
  bell:ReturnType<Town['getBellState']>
  truck:ReturnType<ConstructionTruck['saveState']>
  player:ReturnType<Player['saveState']>
  equipment:ReturnType<Toolbelt['saveState']>
  props?:ReturnType<Town['props']['saveState']>
  approved:boolean
  selected:number
}

function launch(){
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=THREE.PCFSoftShadowMap
  const scene=new THREE.Scene()
  scene.background=new THREE.Color(0xafced6)
  scene.fog=new THREE.FogExp2(0xb6c8c5,.012)
  const camera=new THREE.PerspectiveCamera(62,1,.045,220)
  scene.add(camera)
  scene.add(new THREE.HemisphereLight(0xf1f6ff,0xb2a28c,1.55))
  const sun=new THREE.DirectionalLight(0xffe1b1,2.13)
  sun.position.set(16,35,28)
  sun.target.position.set(-3,0,-8)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-48,right:48,top:44,bottom:-44,near:.5,far:120})
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.normalBias=.018
  sun.shadow.bias=-.00022
  scene.add(sun,sun.target)
  const shadows=new TownShadows(renderer,scene,sun)
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(310,310),new THREE.MeshLambertMaterial({color:0x939a72}))
  ground.rotation.x=-Math.PI/2
  ground.position.y=-.013
  ground.receiveShadow=true
  scene.add(ground)
  const noiseData=new Uint8Array(128*128)
  let seed=33
  for(let i=0;i<noiseData.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    noiseData[i]=seed>>>24
  }
  const noiseTexture=new THREE.DataTexture(noiseData,128,128,THREE.RedFormat)
  noiseTexture.magFilter=noiseTexture.minFilter=THREE.LinearFilter
  noiseTexture.wrapS=noiseTexture.wrapT=THREE.RepeatWrapping
  noiseTexture.needsUpdate=true
  const sky=new THREE.Mesh(new THREE.SphereGeometry(175,24,12),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,
    uniforms:{horizon:{value:new THREE.Color(0xe0e0cb)},zenith:{value:new THREE.Color(0x73b1cd)},noiseMap:{value:noiseTexture}},
    vertexShader:'varying vec3 v; void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`
      uniform vec3 horizon, zenith;
      uniform sampler2D noiseMap;
      varying vec3 v;
      void main(){
        vec3 direction=normalize(v);
        float altitude=direction.y;
        vec3 skyColor=mix(horizon,zenith,smoothstep(-.065,.47,altitude));
        if(altitude>.015){
          vec2 uv=direction.xz/max(.1,altitude+.11)*.014+vec2(.37,.71);
          float clouds=texture2D(noiseMap,uv).r*.54;
          clouds+=texture2D(noiseMap,uv*2.07).r*.27;
          clouds+=texture2D(noiseMap,uv*4.19).r*.13;
          clouds+=texture2D(noiseMap,uv*8.37).r*.06;
          float opacity=smoothstep(.53,.67,clouds)*smoothstep(.015,.105,altitude);
          vec3 cloudColor=mix(vec3(.78,.82,.82),vec3(1.,.97,.86),smoothstep(.56,.74,clouds));
          skyColor=mix(skyColor,cloudColor,opacity*.68);
        }
        gl_FragColor=vec4(skyColor,1.);
        #include <colorspace_fragment>
      }`
  }))
  sky.renderOrder=-10
  scene.add(sky)

  let mode:Mode='title',selected=0,approved=false,noticeTime=0,previousCharges=-1
  let muted=false
  try{muted=localStorage.getItem('waiver-bay-muted')==='1'}catch{}
  let world:VoxelWorld,town:Town,belt:Toolbelt,player:Player,truck:ConstructionTruck
  const checkpoints=new CheckpointStore<GameCheckpoint>()
  let hasSave=false,checkpointBusy=false
  const held=new Set<string>()
  const guide=el<HTMLDialogElement>('guide')
  const toBell=new THREE.Vector3()
  let touchX=0,touchForward=0,fireHeld=false,jumpQueued=false,touchBraking=false
  const touchFire=document.querySelector<HTMLButtonElement>('[data-action="fire"]')!
  const touchRing=document.querySelector<HTMLButtonElement>('[data-action="interact"]')!
  const touchDetonate=document.querySelector<HTMLButtonElement>('[data-action="detonate"]')!
  let redraw=true
  const isTouch=matchMedia('(pointer:coarse)').matches
  const marker=el('loader-marker'),range=el('loader-range'),projected=new THREE.Vector3()
  const noDriveInput={forward:0,steer:0,brake:false}
  let previousSpeed=-1

  function setUpTown(legacyRestore=false){
    if(belt){belt.dispose();truck.dispose();town.dispose();world.dispose()}
    world=new VoxelWorld(scene)
    town=buildTown(world,scene,legacyRestore)
    world.flush()
    truck=new ConstructionTruck(scene,world)
    truck.setMuted(muted)
    truck.setPaused(mode!=='playing')
    player=new Player(camera,world,(x,y,z)=>truck.containsPoint(x,y,z))
    belt=new Toolbelt(scene,camera,world,truck)
    belt.onExplosion=(point,radius,kind)=>{
      truck.reactToBlast(point,radius)
      if(kind==='tnt')town.water.blastPuddle(point,radius)
    }
    belt.setMuted(muted||mode!=='playing')
    approved=false
    select(0)
    el('job-copy').textContent='Install a walk-up window.'
    previousCharges=-1
    shadows.invalidate()
  }
  function select(i:number){
    if(truck?.driving)return
    selected=i
    fireHeld=false
    touchFire.textContent=i===ToolSlot.TNT?'Throw':'Fire'
    belt?.select(i)
    markEquipped(i,belt?.charges??0)
  }
  function titleView(){
    camera.fov=55
    const narrow=innerWidth/innerHeight<1
    camera.position.set(narrow?1.4:4.5,narrow?4.6:4.3,narrow?13:13.2)
    camera.lookAt(narrow?-6.4:-4.4,2.45,-9)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  let quality=1,frameTotal=0,frameCount=0,fastWindows=0
  function adjustPixelRatio(){
    // Keep high-DPI fullscreen and touch displays within the same pixel budget.
    const native=Math.min(devicePixelRatio,1.6,Math.sqrt(2_100_000/(innerWidth*innerHeight)))
    renderer.setPixelRatio(native*quality)
  }
  function resize(){
    redraw=true
    adjustPixelRatio()
    renderer.setSize(innerWidth,innerHeight,false)
    camera.aspect=innerWidth/innerHeight
    if(mode==='title')titleView()
    camera.updateProjectionMatrix()
  }
  function state(next:Mode){
    redraw=true
    mode=next
    document.body.dataset.state=next
    syncSeat()
    truck.setPaused(next!=='playing')
    belt.setMuted(muted||next!=='playing')
    refreshCheckpointButtons()
    el('reset').hidden=next!=='paused'
    el('hint').style.display='none'
    el('notice').style.display='none'
    noticeTime=0
    if(next==='title'){
      el('game-title').innerHTML='MINOR<br>RENOVATIONS<span>.</span>'
      el('brief').textContent='Install a walk-up window at the Permit Office.'
      el('play-text').textContent='CLICK TO PLAY'
      titleView()
    }else if(next==='paused'){
      el('game-title').innerHTML='SHIFT<br>PAUSED<span>.</span>'
      el('brief').textContent=approved?'Window approved. The town is yours.':'Install a walk-up window at the Permit Office.'
      el('play-text').textContent='RESUME'
    }
  }
  function syncSeat(){
    document.body.dataset.driving=String(truck.driving)
    belt.setVisible(mode==='playing'&&!truck.driving)
    marker.hidden=true
    fireHeld=false
    previousSpeed=-1
  }
  function refreshCheckpointButtons(){
    el('checkpoint-actions').hidden=mode==='playing'||(mode==='title'&&!hasSave)
    el('quick-save').hidden=mode!=='paused'
    el<HTMLButtonElement>('quick-save').disabled=checkpointBusy
    el<HTMLButtonElement>('quick-load').disabled=!hasSave||checkpointBusy
  }
  function capture():GameCheckpoint{
    return {version:7,world:world.captureCheckpoint(),water:town.water.captureCheckpoint(),bell:town.getBellState(),props:town.props.saveState(),
      truck:truck.saveState(),player:player.saveState(),equipment:belt.saveState(),approved,selected}
  }
  function applyCheckpoint(data:GameCheckpoint){
    const seven=[ToolSlot.Sledgehammer,ToolSlot.Shotgun,ToolSlot.RPG,ToolSlot.TNT,ToolSlot.Sledgehammer,ToolSlot.Sledgehammer,ToolSlot.Sledgehammer]
    const five=[ToolSlot.Sledgehammer,ToolSlot.Sledgehammer,ToolSlot.Shotgun,ToolSlot.RPG,ToolSlot.TNT]
    const slot=data.version===1?seven[data.selected]:data.version<4?five[data.selected]:data.selected
    if(![1,2,3,4,5,6,7].includes(data.version)||!Number.isInteger(slot)||!toolNames[slot])throw Error('Unknown checkpoint')
    setUpTown(data.version<3)
    const retiredGroups=data.version===4?new Set(['north-ferry-hall','north-ferry-quay','north-ferry-vessel']):undefined
    world.restoreCheckpoint(data.world,retiredGroups)
    if(data.version<3)town.restoreDistrict()
    if(data.version<5)town.restoreJuniperRow()
    if(data.version<6)town.restoreWestStreet()
    if(data.version<7){town.restoreSideLanes();world.flush()}
    town.water.restoreCheckpoint(data.water)
    if(data.version===4){
      // The first 93 props belong to the original town. The final six were on the ferry.
      if(data.props?.length!==99)throw Error('Invalid waterfront prop checkpoint')
      town.props.restoreState(data.props.slice(0,93),93)
    }else if(data.version>=2&&data.props){
      town.props.restoreState(data.props,data.version===2?64:data.version===3?93:undefined)
    }else town.props.fitLegacyTown()
    town.setBellState(data.bell)
    town.update(0)
    player.restoreState(data.player)
    select(slot)
    truck.restoreState(data.truck)
    belt.restoreState(data.equipment)
    if(data.version<5){
      // The old quay and the new shops share a footprint. Only move a blocked occupant.
      const atQuay=(p:THREE.Vector3)=>p.z< -38&&p.x> -33&&p.x<16
      const streets=[[-.5,-53.65],[0,-46],[0,-39],[-13,-39],[0,4.5]].map(([x,z])=>new THREE.Vector3(x,.02,z))
      if(atQuay(truck.position))truck.moveToClearStreetIfBlocked(streets)
      if(!truck.driving&&atQuay(player.feet))player.moveToClearStreetIfBlocked(streets)
    }
    truck.setMuted(muted)
    approved=data.approved
    if(data.version<6){
      const besideWestStreet=(p:THREE.Vector3)=>p.x< -34&&p.z> -56&&p.z<12
      for(const [occupant,position] of [[truck,truck.position],[player,player.feet]] as const){
        if((occupant===player&&truck.driving)||!besideWestStreet(position))continue
        const streets=[position.z,3.5,-39,-18].map(z=>new THREE.Vector3(-33,.02,z))
        occupant.moveToClearStreetIfBlocked(streets)
      }
    }
    previousCharges=-1
    el('job-copy').textContent=approved?'Window approved.':'Install a walk-up window.'
    redraw=true
    shadows.invalidate()
  }
  async function quickSave(){
    if(checkpointBusy||mode==='title')return
    checkpointBusy=true;refreshCheckpointButtons()
    try{
      const storage=await checkpoints.save(capture())
      hasSave=true
      showNotice(storage==='disk'?'Checkpoint saved.':'Checkpoint saved for this tab.')
    }catch{showNotice('Could not save this checkpoint.')}
    finally{checkpointBusy=false;refreshCheckpointButtons()}
  }
  async function quickLoad(){
    if(checkpointBusy)return
    checkpointBusy=true;refreshCheckpointButtons()
    try{
      const saved=await checkpoints.load()
      if(!saved){hasSave=false;showNotice('Quick save a checkpoint first.');return}
      const prior=capture(),next=mode==='title'?'paused':mode
      clearInput()
      try{applyCheckpoint(saved)}catch(error){applyCheckpoint(prior);state(next);throw error}
      state(next)
      camera.fov=truck.driving?65:73
      camera.updateProjectionMatrix()
      if(truck.driving)truck.update(0,noDriveInput,camera)
      else player.look(0,0)
      showNotice('Checkpoint loaded.')
    }catch{showNotice('Could not load this checkpoint.')}
    finally{checkpointBusy=false;refreshCheckpointButtons()}
  }
  function soundIcon(){
    el('audio').innerHTML=icon(muted?'muted':'sound')
    el('audio').setAttribute('aria-label',muted?'Enable sound':'Mute sound')
    el('audio').title=muted?'Enable sound':'Mute sound'
  }
  function clearInput(){
    held.clear()
    jumpQueued=false
    fireHeld=false
    touchX=touchForward=0
    touchBraking=false
    const stick=document.querySelector<HTMLElement>('.stick i')
    if(stick)stick.style.transform=''
  }
  function begin(){
    if(guide.open||mode==='playing')return
    last=performance.now()
    clearInput()
    camera.fov=truck.driving?65:73
    camera.updateProjectionMatrix()
    state('playing')
    if(!muted)unlockGameAudio()
    if(truck.driving)truck.update(0,noDriveInput,camera)
    else player.look(0,0)
    if(!isTouch && canvas.requestPointerLock){
      try{const pending=canvas.requestPointerLock();if(pending)pending.catch(()=>{})}catch{}
    }
  }
  function pauseGame(){
    if(mode!=='playing')return
    clearInput()
    state('paused')
    if(document.pointerLockElement===canvas)document.exitPointerLock()
  }
  function showNotice(message:string,seconds=2.4){
    el('notice').textContent=message
    el('notice').style.display='block'
    noticeTime=seconds
  }
  function nearBell(){
    const bell=town.bell
    toBell.copy(bell).sub(camera.position)
    const distance=toBell.length()
    if(distance>2.65)return false
    const block=world.raycast(camera.position,toBell,Math.max(0,distance-.25))
    return !block
  }
  function interact(){
    if(truck.driving){
      const exit=truck.findExit()
      if(!exit){showNotice('No clear space to exit. Reverse a little.');return}
      truck.exit()
      player.standAt(exit,truck.facing)
      camera.fov=73;camera.updateProjectionMatrix()
      clearInput();syncSeat()
      return
    }
    if(truck.canEnter(player.feet)){
      truck.enter()
      camera.fov=65;camera.updateProjectionMatrix()
      clearInput();syncSeat()
      truck.update(0,noDriveInput,camera)
      if(isTouch)showNotice('Left stick · Drive and steer',2.5)
      else{noticeTime=0;el('notice').style.display='none'}
      return
    }
    if(!nearBell())return
    belt.ringBell()
    approved=true
    el('job-copy').textContent='Window approved.'
    showNotice('WINDOW APPROVED.  Carry on.',4)
  }
  function reset(){
    clearInput()
    setUpTown()
    state('title')
    resize()
  }
  mountInventory(select)
  setUpTown()
  state('title')
  resize()
  soundIcon()
  el('fullscreen').innerHTML=icon('full')
  el('pause').innerHTML=icon('pause')
  el<HTMLButtonElement>('play').disabled=false
  el('play').addEventListener('click',begin)
  el('reset').addEventListener('click',reset)
  el('quick-save').addEventListener('click',()=>void quickSave())
  el('quick-load').addEventListener('click',()=>void quickLoad())
  void checkpoints.has().then(found=>{hasSave=hasSave||found;refreshCheckpointButtons()})
  el('pause').addEventListener('click',pauseGame)
  el('audio').addEventListener('click',()=>{
    muted=!muted
    belt.setMuted(muted||mode!=='playing')
    if(!muted)unlockGameAudio()
    truck.setMuted(muted)
    soundIcon()
    try{localStorage.setItem('waiver-bay-muted',muted?'1':'0')}catch{}
  })
  el('fullscreen').addEventListener('click',async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
    catch{showNotice('Fullscreen is unavailable in this browser view.')}
  })
  document.addEventListener('fullscreenchange',()=>{
    const label=document.fullscreenElement?'Exit fullscreen':'Enter fullscreen'
    el('fullscreen').setAttribute('aria-label',label)
    el('fullscreen').title=label
  })
  const controls=isTouch?[
    ['Move','Left stick'],['Look / Orbit loader','Drag the scene'],['Select tool','Tap equipment'],['Use tool / Throw TNT','Fire / Throw'],['Detonate TNT','Detonate'],['Jump','Jump'],['Ring service bell','Ring'],['Enter / Exit loader','Drive / Exit'],['Drive and steer','Left stick'],['Quick save / load','Pause menu']
  ]:[
    ['Move / Sprint','W A S D / Shift'],['Look / Orbit loader','Mouse'],['Zoom / Center loader camera','Wheel / C'],['Jump / Vehicle brake','Space'],['Select tool','1 – 4 / Wheel'],['Use tool / Throw TNT','Left click'],['Detonate TNT','Right click / F'],['Ring bell / Enter or exit loader','E'],['Drive / Steer','W S / A D'],['Quick save / Quick load','F5 / F9'],['Pause','Esc']
  ]
  el('keys').innerHTML=controls.map(([key,value])=>'<div><dt>'+key+'</dt><dd>'+value+'</dd></div>').join('')
  el('controls').addEventListener('click',()=>guide.showModal())
  for(const id of ['close-guide','got-it'])el(id).addEventListener('click',()=>guide.close())
  guide.addEventListener('click',e=>{if(e.target===guide){const r=guide.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)guide.close()}})
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch')return
    if(mode==='title'&&e.button===0){begin();return}
    if(mode!=='playing'||truck.driving)return
    if(e.button===2){e.preventDefault();belt.detonate();return}
    if(e.button!==0)return
    belt.use()
    fireHeld=selected!==ToolSlot.TNT
  })
  addEventListener('pointerup',e=>{if(e.button===0)fireHeld=false})
  document.addEventListener('mousemove',e=>{
    if(mode==='playing'&&(document.pointerLockElement===canvas||e.target===canvas))(truck.driving?truck:player).look(e.movementX,e.movementY)
  })
  let locked=false
  document.addEventListener('pointerlockchange',()=>{
    const next=document.pointerLockElement===canvas
    if(locked&&!next)pauseGame()
    locked=next
  })
  addEventListener('keydown',e=>{
    if(guide.open)return
    if((e.code==='F5'||e.code==='F9')&&(mode!=='title'||e.code==='F9')){
      e.preventDefault()
      if(!e.repeat)void(e.code==='F5'?quickSave():quickLoad())
      return
    }
    if(e.code==='Escape'&&mode==='playing'){pauseGame();return}
    if(mode!=='playing')return
    if(truck.driving&&e.code==='KeyC'){truck.centerCamera();return}
    if(['Space','Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault()
    held.add(e.code)
    if(e.repeat)return
    const number=e.code.startsWith('Digit')?Number(e.code.slice(5)):0
    if(number>=1&&number<=toolNames.length)select(number-1)
    if(e.code==='Space')jumpQueued=true
    if(e.code==='KeyF'&&!truck.driving)belt.detonate()
    if(e.code==='KeyE')interact()
  })
  addEventListener('keyup',e=>held.delete(e.code))
  canvas.addEventListener('wheel',e=>{
    if(mode!=='playing')return
    e.preventDefault()
    if(truck.driving){
      const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1)
      truck.zoomCamera(pixels);return
    }
    select((selected+Math.sign(e.deltaY)+toolNames.length)%toolNames.length)
  },{passive:false})
  addEventListener('blur',pauseGame)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseGame()})
  addEventListener('resize',resize)
  let lookPointer:number|null=null,lookX=0,lookY=0
  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch'||mode!=='playing')return
    lookPointer=e.pointerId;lookX=e.clientX;lookY=e.clientY
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerId!==lookPointer||mode!=='playing')return
    const viewer=truck.driving?truck:player
    viewer.look((e.clientX-lookX)*2.1,(e.clientY-lookY)*2.1)
    lookX=e.clientX;lookY=e.clientY
  })
  canvas.addEventListener('lostpointercapture',()=>{lookPointer=null})
  const stick=document.querySelector<HTMLElement>('.stick')!
  function stickMove(e:PointerEvent){
    const r=stick.getBoundingClientRect()
    const dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2
    const n=Math.max(24,Math.hypot(dx,dy))
    touchX=dx/n;touchForward=-dy/n
    stick.querySelector('i')!.style.transform='translate('+touchX*20+'px,'+(-touchForward*20)+'px)'
  }
  stick.addEventListener('pointerdown',e=>{stick.setPointerCapture(e.pointerId);stickMove(e)})
  stick.addEventListener('pointermove',e=>{if(stick.hasPointerCapture(e.pointerId))stickMove(e)})
  stick.addEventListener('lostpointercapture',()=>{touchX=touchForward=0;stick.querySelector('i')!.style.transform=''})
  document.querySelectorAll<HTMLElement>('[data-action]').forEach(button=>{
    button.addEventListener('pointerdown',e=>{
      e.preventDefault()
      if(mode!=='playing')return
      if(button.dataset.action==='brake'){touchBraking=true;button.setPointerCapture(e.pointerId);return}
      if(button.dataset.action==='jump')jumpQueued=true
      else if(button.dataset.action==='fire'){belt.use();fireHeld=selected!==ToolSlot.TNT}
      else if(button.dataset.action==='detonate')belt.detonate()
      else interact()
    })
    if(button.dataset.action==='brake')button.addEventListener('lostpointercapture',()=>{touchBraking=false})
  })
  let last=performance.now(),lastHint=''
  function frame(now:number){
    const elapsed=Math.max(0,(now-last)/1000)
    const dt=Math.min(.195,elapsed)
    last=now
    if(mode==='playing'){
      if(elapsed<.35){
        frameTotal+=elapsed;frameCount++
        if(frameTotal>=1.5){
          const average=frameTotal/frameCount
          fastWindows=average<.019?fastWindows+1:0
          const next=average>.032?Math.max(.65,quality-.12):fastWindows>=3?Math.min(1,quality+.08):quality
          if(next!==quality){quality=next;adjustPixelRatio();fastWindows=0}
          frameTotal=frameCount=0
        }
      }
      const side=Number(held.has('KeyD')||held.has('ArrowRight'))-Number(held.has('KeyA')||held.has('ArrowLeft'))+touchX
      const forward=Number(held.has('KeyW')||held.has('ArrowUp'))-Number(held.has('KeyS')||held.has('ArrowDown'))+touchForward
      // Slow displays still advance rockets and water in real time. Bound each physics
      // step for collision detection, and cap catch-up after a suspended or stalled tab.
      const steps=Math.max(1,Math.ceil(dt/.065)),step=dt/steps
      for(let i=0;i<steps;i++){
        if(truck.driving){
          truck.update(step,{steer:side,forward,brake:held.has('Space')||touchBraking},camera)
        }else{
          truck.update(step,noDriveInput,camera)
          player.update(step,side,forward,jumpQueued,held.has('ShiftLeft')||held.has('ShiftRight'))
        }
        jumpQueued=false
        if(fireHeld)belt.use()
        belt.update(step,!truck.driving&&player.moving)
        world.update(step)
        if(Math.abs(truck.speed)>.65)town.props.hitByVehicle(truck)
        town.update(step)
        belt.syncAttachments()
      }
      if(truck.driving){
        const speed=Math.round(Math.abs(truck.speed)*3.6)
        if(speed!==previousSpeed){el('driver-speed').textContent=String(speed);previousSpeed=speed}
        const gear=truck.speed<-.1?'R':truck.speed>.1?'D':'N'
        if(el('gear').textContent!==gear)el('gear').textContent=gear
      }
      if(previousCharges!==belt.charges){
        markEquipped(selected,belt.charges)
        touchDetonate.hidden=belt.charges===0
        previousCharges=belt.charges
      }
      let message=''
      const atTruck=!truck.driving&&truck.canEnter(player.feet)
      const atBell=!truck.driving&&!atTruck&&nearBell()
      const action=truck.driving?'Exit':atTruck?'Drive':atBell?'Ring':''
      if(isTouch){
        if(touchRing.hidden===Boolean(action))touchRing.hidden=!action
        if(action&&touchRing.textContent!==action)touchRing.textContent=action
      }
      if(atTruck)message=isTouch?'Wheel loader':'[ E ]   Drive wheel loader'
      else if(atBell)message=isTouch?'Ring the service bell':'[ E ]   Ring service bell'
      const distance=truck.position.distanceTo(player.feet)
      if(!truck.driving&&!atTruck&&distance<30){
        projected.copy(truck.position);projected.y+=3.45
        projected.project(camera)
        marker.hidden=projected.z<0||projected.z>1||Math.abs(projected.x)>.93||Math.abs(projected.y)>.84
        if(!marker.hidden){
          marker.style.left=((projected.x+1)*50)+'%';marker.style.top=((1-projected.y)*50)+'%'
          const metres=Math.round(distance)+' m'
          if(range.textContent!==metres)range.textContent=metres
        }
      }else marker.hidden=true
      if(message!==lastHint||el('hint').style.display==='none'&&message){
        el('hint').textContent=message;el('hint').style.display=message?'block':'none';lastHint=message
      }
    }
    if(noticeTime>0){noticeTime-=dt;if(noticeTime<=0)el('notice').style.display='none'}
    if(mode==='playing'||redraw){
      shadows.update(world.geometryRevision)
      renderer.render(scene,camera)
      redraw=false
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(()=>requestAnimationFrame(()=>{
  try{launch()}catch(error){
    console.error(error)
    el('brief').textContent='The 3D town could not load. Enable WebGL in your browser, then reload.'
    el('play-text').textContent='RELOAD'
    el<HTMLButtonElement>('play').disabled=false
    el('play').addEventListener('click',()=>location.reload())
  }
}))
