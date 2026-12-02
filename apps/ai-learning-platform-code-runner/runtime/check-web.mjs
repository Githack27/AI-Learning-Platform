import { readFileSync } from 'node:fs'
import { HtmlValidate } from '/opt/tools/node_modules/html-validate/dist/esm/index.js'
import * as css from '/opt/tools/node_modules/css-tree/lib/index.js'
const [language,file] = process.argv.slice(2)
const source=readFileSync(file,'utf8')
let diagnostics=[]
try {
 if(language==='xml'){
  const validator=new HtmlValidate({extends:['html-validate:recommended'],rules:{'doctype-style':'off','doctype-html':'off','document-title':'off','element-required-attributes':'off','void-style':'off','no-inline-style':'off'}})
  const report=await validator.validateString(source,'main.html')
  diagnostics=report.results.flatMap(r=>r.messages.map(m=>({line:m.line||1,column:m.column||1,severity:m.severity===2?'error':'warning',message:m.message,source:'html-validate'})))
 }else{
  css.parse(source,{positions:true,onParseError(error){throw error}})
 }
}catch(error){diagnostics=[{line:error.line || error.loc?.line || 1,column:error.column || error.loc?.column || 1,severity:'error',message:error.message,source:language==='css'?'css-tree':'html-validate'}]}
console.log(JSON.stringify(diagnostics.slice(0,100)))
process.exitCode=diagnostics.some(d=>d.severity==='error')?1:0
