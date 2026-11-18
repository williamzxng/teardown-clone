import * as THREE from 'three'
import './style.css'
import {VoxelWorld} from './voxel'
import {buildTown} from './town'
import {Toolbelt} from './tools'
import {Player} from './player'
import {icon, mountInventory, markEquipped, toolNames} from './interface'

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const canvas=el<HTMLCanvasElement>('world')
type Mode='title'|'playing'|'paused'

function launch(){
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6))
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=THREE.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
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
  Object.assign(sun.shadow.camera,{left:-37,right:37,top:36,bottom:-36,near:.5,far:105})
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.normalBias=.018
  sun.shadow.bias=-.00022
  scene.add(sun,sun.target)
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

  let mode:Mode='title',selected=0,approved=false,noticeTime=0,hasOpened=false,previousCharges=-1
  let muted=false
  try{muted=localStorage.getItem('waiver-bay-muted')==='1'}catch{}
  let world:VoxelWorld,town:ReturnType<typeof buildTown>,belt:Toolbelt,player:Player
  const held=new Set<string>()
  const guide=el<HTMLDialogElement>('guide')
  const toBell=new THREE.Vector3()
  let touchX=0,touchForward=0,fireHeld=false,jumpQueued=false
  const touchFire=document.querySelector<HTMLButtonElement>('[data-action="fire"]')!
  const touchRing=document.querySelector<HTMLButtonElement>('[data-action="interact"]')!
  const touchDetonate=document.querySelector<HTMLButtonElement>('[data-action="detonate"]')!
  let redraw=true,shadowTime=0,shadowDelay=0,lastRemoval=0
  const isTouch=matchMedia('(pointer:coarse)').matches

  function setUpTown(){
    if(belt){belt.dispose();town.dispose();world.dispose()}
    world=new VoxelWorld(scene)
    town=buildTown(world,scene)
    world.flush()
    player=new Player(camera,world)
    belt=new Toolbelt(scene,camera,world)
    belt.setMuted(muted)
    approved=false
    hasOpened=false
    select(0)
    el('job-copy').textContent='Install a walk-up window.'
    previousCharges=-1
    lastRemoval=0
    shadowTime=0
    renderer.shadowMap.needsUpdate=true
  }
  function select(i:number){
    selected=i
    fireHeld=false
    touchFire.textContent=i===3?'Throw':'Fire'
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
  function resize(){
    redraw=true
    renderer.setSize(innerWidth,innerHeight,false)
    camera.aspect=innerWidth/innerHeight
    if(mode==='title')titleView()
    camera.updateProjectionMatrix()
  }
  function state(next:Mode){
    redraw=true
    mode=next
    document.body.dataset.state=next
    belt.setVisible(next==='playing')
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
    const stick=document.querySelector<HTMLElement>('.stick i')
    if(stick)stick.style.transform=''
  }
  function begin(){
    if(guide.open||mode==='playing')return
    clearInput()
    camera.fov=73
    camera.updateProjectionMatrix()
    state('playing')
    player.look(0,0)
    if(!isTouch && canvas.requestPointerLock){
      try{const pending=canvas.requestPointerLock();if(pending)pending.catch(()=>{})}catch{}
    }
    if(!hasOpened)showNotice(isTouch?'Drag to look · Left stick to move':'WASD to move   ·   Click to use tool   ·   1–7 to switch',4)
    hasOpened=true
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
  el('pause').addEventListener('click',pauseGame)
  el('audio').addEventListener('click',()=>{
    muted=!muted
    belt.setMuted(muted)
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
    ['Move','Left stick'],['Look','Drag the scene'],['Select tool','Tap equipment'],['Use tool / Throw TNT','Fire / Throw'],['Detonate TNT','Detonate'],['Jump','Jump'],['Ring service bell','Ring']
  ]:[
    ['Move / Sprint','W A S D / Shift'],['Look','Mouse'],['Jump','Space'],['Select tool','1 – 7 / Wheel'],['Use tool / Throw TNT','Left click'],['Detonate TNT','Right click / F'],['Ring service bell','E'],['Pause','Esc']
  ]
  el('keys').innerHTML=controls.map(([key,value])=>'<div><dt>'+key+'</dt><dd>'+value+'</dd></div>').join('')
  el('controls').addEventListener('click',()=>guide.showModal())
  for(const id of ['close-guide','got-it'])el(id).addEventListener('click',()=>guide.close())
  guide.addEventListener('click',e=>{if(e.target===guide){const r=guide.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)guide.close()}})
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch')return
    if(mode==='title'&&e.button===0){begin();return}
    if(mode!=='playing')return
    if(e.button===2){e.preventDefault();belt.detonate();return}
    if(e.button!==0)return
    belt.use()
    fireHeld=selected!==3
  })
  addEventListener('pointerup',e=>{if(e.button===0)fireHeld=false})
  document.addEventListener('mousemove',e=>{
    if(mode==='playing'&&(document.pointerLockElement===canvas||e.target===canvas))player.look(e.movementX,e.movementY)
  })
  let locked=false
  document.addEventListener('pointerlockchange',()=>{
    const next=document.pointerLockElement===canvas
    if(locked&&!next)pauseGame()
    locked=next
  })
  addEventListener('keydown',e=>{
    if(guide.open)return
    if(e.code==='Escape'&&mode==='playing'){pauseGame();return}
    if(mode!=='playing')return
    if(['Space','Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault()
    held.add(e.code)
    if(e.repeat)return
    const number=e.code.startsWith('Digit')?Number(e.code.slice(5)):0
    if(number>=1&&number<=toolNames.length)select(number-1)
    if(e.code==='Space')jumpQueued=true
    if(e.code==='KeyF')belt.detonate()
    if(e.code==='KeyE')interact()
  })
  addEventListener('keyup',e=>held.delete(e.code))
  canvas.addEventListener('wheel',e=>{
    if(mode!=='playing')return
    e.preventDefault()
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
    player.look((e.clientX-lookX)*2.1,(e.clientY-lookY)*2.1)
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
      if(button.dataset.action==='jump')jumpQueued=true
      else if(button.dataset.action==='fire'){belt.use();fireHeld=selected!==3}
      else if(button.dataset.action==='detonate')belt.detonate()
      else interact()
    })
  })
  let last=performance.now(),lastHint=''
  function frame(now:number){
    const dt=Math.min(.065,Math.max(0,(now-last)/1000))
    last=now
    if(mode==='playing'){
      const side=Number(held.has('KeyD')||held.has('ArrowRight'))-Number(held.has('KeyA')||held.has('ArrowLeft'))+touchX
      const forward=Number(held.has('KeyW')||held.has('ArrowUp'))-Number(held.has('KeyS')||held.has('ArrowDown'))+touchForward
      player.update(dt,side,forward,jumpQueued,held.has('ShiftLeft')||held.has('ShiftRight'))
      jumpQueued=false
      if(fireHeld)belt.use()
      belt.update(dt,player.moving)
      world.update(dt)
      town.update(dt)
      if(belt.removed!==lastRemoval){shadowTime=3;shadowDelay=0;lastRemoval=belt.removed}
      if(shadowTime>0){
        shadowTime-=dt;shadowDelay-=dt
        if(shadowDelay<=0){renderer.shadowMap.needsUpdate=true;shadowDelay=.09}
      }
      if(previousCharges!==belt.charges){
        markEquipped(selected,belt.charges)
        touchDetonate.hidden=belt.charges===0
        previousCharges=belt.charges
      }
      let message=''
      const withinReach=nearBell()
      if(isTouch&&touchRing.hidden===withinReach)touchRing.hidden=!withinReach
      if(withinReach) message=isTouch?'Ring the service bell':'[ E ]   Ring service bell'
      else if(selected===3&&!isTouch)message='Left click · Throw TNT    /    Right click · Detonate'
      if(message!==lastHint||el('hint').style.display==='none'&&message){
        el('hint').textContent=message;el('hint').style.display=message?'block':'none';lastHint=message
      }
    }
    if(noticeTime>0){noticeTime-=dt;if(noticeTime<=0)el('notice').style.display='none'}
    if(mode==='playing'||redraw){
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
