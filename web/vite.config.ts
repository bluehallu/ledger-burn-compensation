import {defineConfig} from 'vite'
import {readFileSync} from 'node:fs'

export default defineConfig({
  plugins:[{
    name:'bundle-licenses',
    generateBundle(){
      const source=['@fontsource-variable/inter','lucide'].map(name=>
        name+'\n'+readFileSync('node_modules/'+name+'/LICENSE','utf8')).join('\n\n')
      this.emitFile({type:'asset',fileName:'licenses.txt',source})
    }
  }]
})
