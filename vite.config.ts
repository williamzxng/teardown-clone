import {defineConfig} from 'vite'

// A player can double-click the finished HTML or upload the same file to a static host.
export default defineConfig({
  build:{
    assetsInlineLimit:1_000_000,
    modulePreload:false,
    rollupOptions:{output:{inlineDynamicImports:true}},
  },
  plugins:[{
    name:'portable-game',
    enforce:'post',
    generateBundle:{order:'post',handler(_,bundle){
      const page=bundle['index.html']
      if(!page||page.type!=='asset')throw new Error('Missing game page')
      let html=String(page.source)
      html=html.replace(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g,(tag,url:string)=>{
        const path=url.replace(/^\.?\//,'')
        const js=bundle[path]
        if(!js||js.type!=='chunk')return tag
        delete bundle[path]
        return '<script type="module">'+js.code.replace(/<\/script/gi,'<\\/script')+'</script>'
      })
      html=html.replace(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g,(tag,url:string)=>{
        const path=url.replace(/^\.?\//,'')
        const css=bundle[path]
        if(!css||css.type!=='asset')return tag
        delete bundle[path]
        return '<style>'+css.source+'</style>'
      })
      page.source=html
    }}
  }]
})
