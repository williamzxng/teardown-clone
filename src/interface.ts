import {ToolSlot} from './tools'

export const toolNames = ['Sledgehammer', 'Pistol', 'Shotgun', 'RPG', 'Cartoon TNT']

const sprites = [
  "<g transform=\"rotate(36 32 25)\"><path fill=\"#62452c\" d=\"M28 7h7v39h-2v3h-6V13z\"/><path fill=\"#bd8e50\" d=\"M29 15h3v30h-3z\"/><path fill=\"#e0af6b\" d=\"M29 18h2v16h-2z\"/><path fill=\"#69513a\" d=\"M27 37h7v2h-7zm0 5h7v2h-7z\"/><path fill=\"#3e4846\" d=\"M14 4h32v5h3v12h-8v-2H22v2h-9V7z\"/><path fill=\"#89948b\" d=\"M14 5h30v4H14z\"/><path fill=\"#b8c2b3\" d=\"M13 6h7v10h-7z\"/><path fill=\"#67726c\" d=\"M20 9h22v8H20z\"/><path fill=\"#a2aca1\" d=\"M42 7h6v12h-6z\"/><path fill=\"#d0d5c3\" d=\"M14 4h7v4h-7z\"/></g>",
  "<g transform=\"rotate(-20 32 26)\">\n    <path fill=\"#2c3438\" d=\"M11 14h41v12H34l-7 16-12-3 5-15h-9z\"/>\n    <path fill=\"#98a5a6\" d=\"M12 13h38v5H12z\"/><path fill=\"#657173\" d=\"M12 18h39v5H12z\"/>\n    <path fill=\"#d0d5c9\" d=\"M16 12h4v3h-4zm28 0h4v3h-4z\"/>\n    <path fill=\"#8d6144\" d=\"m22 24 10 1-6 15-9-3z\"/><path fill=\"#b1845b\" d=\"m23 25 5 1-1 2-5-1zm-2 5 5 1-1 2-5-1z\"/>\n    <path fill=\"none\" stroke=\"#9ba39b\" stroke-width=\"2\" d=\"m31 31 7-1 3-7\"/>\n    <path fill=\"#444e4f\" d=\"M14 16h2v4h-2zm4 0h2v4h-2zm4 0h2v4h-2z\"/></g>",
  "<g transform=\"rotate(-28 32 25)\"><path fill=\"#503c2c\" d=\"M3 24h19v-4h15v10H19l-3 5H2z\"/><path fill=\"#a97245\" d=\"M3 24h17v3h-7v4H3z\"/><path fill=\"#c48d53\" d=\"M4 23h13v3H4z\"/><path fill=\"#808982\" d=\"M23 18h37v5H23z\"/><path fill=\"#bec3b4\" d=\"M25 17h35v2H25z\"/><path fill=\"#35413d\" d=\"M21 21h39v3H21z\"/><path fill=\"#976942\" d=\"M34 23h17v5H34z\"/><path fill=\"#c0864e\" d=\"M35 23h2v4h-2zm5 0h2v4h-2zm5 0h2v4h-2z\"/><path fill=\"#5e6962\" d=\"M19 21h13v7H19z\"/><path fill=\"none\" stroke=\"#9a9e8e\" stroke-width=\"2\" d=\"M21 29v4h6l2-5\"/></g>",
  "<g transform=\"rotate(-29 32 25)\"><path fill=\"#57623d\" d=\"M4 16h49v14H4z\"/><path fill=\"#889453\" d=\"M5 16h45v4H5z\"/><path fill=\"#3e4d35\" d=\"M9 26h43v4H9z\"/><path fill=\"#a1a771\" d=\"M3 14h5v17H3z\"/><path fill=\"#364339\" d=\"M49 14h7v17h-7z\"/><path fill=\"#adb586\" d=\"M55 13h5v19h-5z\"/><path fill=\"#536052\" d=\"M58 16h3v13h-3z\"/><path fill=\"#a79157\" d=\"M19 16h5v13h-5z\"/><path fill=\"#6f7953\" d=\"M27 15h3v15h-3z\"/><path fill=\"#485247\" d=\"M29 29h6v8h-6zm11-15v-5h6v6z\"/><path fill=\"#a0ac93\" d=\"M38 9h8v4h-8z\"/></g>",
  "<g transform=\"rotate(-9 32 25)\"><path fill=\"none\" stroke=\"#342f27\" stroke-width=\"4\" d=\"M31 19v-7h8V6h5\"/><path fill=\"none\" stroke=\"#c9b78b\" stroke-width=\"2\" d=\"M30 19v-8h8V5h5\"/><path fill=\"#933b32\" d=\"M10 19l9-5 32 2v25l-8 5-33-4z\"/><path fill=\"#d5624a\" d=\"M10 19h9v22h-9zm12 1h9v23h-9zm12 1h9v23h-9z\"/><path fill=\"#f1926f\" d=\"M10 18l8-4 8 1-7 4zm12 1 7-4 9 1-7 4zm12 1 7-4 9 1-7 4z\"/><path fill=\"#bda476\" d=\"M9 27l35 3 8-4v8l-8 4-35-4z\"/><path fill=\"#e9d5a6\" d=\"M17 26l21 2v11l-21-2z\"/><text x=\"19\" y=\"35\" font-family=\"monospace\" font-size=\"9\" font-weight=\"bold\" fill=\"#883f31\">TNT</text></g>"
]

export const icons = {
  sound:'<path d="M3 9v6h4l5 4V5L7 9z"/><path d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  muted:'<path d="M3 9v6h4l5 4V5L7 9z"/><path d="m17 9 5 6m0-6-5 6"/>',
  full:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  pause:'<path d="M8 5v14m8-14v14" stroke-width="4"/>'
}
export function icon(key:keyof typeof icons){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[key]+'</svg>'}
export function mountInventory(choose:(index:number)=>void){
  const parent=document.querySelector<HTMLElement>('#slots')!
  sprites.forEach((sprite,index)=>{
    const button=document.createElement('button')
    button.className='slot'
    button.setAttribute('aria-label','Equip '+toolNames[index])
    button.title=toolNames[index]+' ('+(index+1)+')'
    button.innerHTML='<span class="slot-key">0'+(index+1)+'</span><svg viewBox="0 0 64 52" aria-hidden="true">'+sprite+'</svg>'
    button.addEventListener('click',()=>choose(index))
    parent.append(button)
  })
}
export function markEquipped(index:number,charges=0){
  document.querySelectorAll('.slot').forEach((element,i)=>{
    element.classList.toggle('active',i===index)
    element.setAttribute('aria-pressed',String(i===index))
  })
  document.querySelector<HTMLElement>('#equipped')!.textContent=toolNames[index]+(index===ToolSlot.TNT&&charges?' · '+charges+' armed':'')
}
