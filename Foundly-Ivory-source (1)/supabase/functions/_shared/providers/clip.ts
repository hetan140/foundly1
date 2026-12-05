// Optional future integration. The five-component registry does not invoke CLIP.
import {env, vector} from '../modelConfig.ts'
import {post} from '../transport.ts'
export async function clipImageEmbedding(imageBase64:string,reserve:()=>Promise<void>){
 if(env('CLIP_ENABLED')==='false')throw Error('CLIP disabled')
 const url=env('CLIP_API_URL'),model=env('CLIP_MODEL')||'openai/clip-vit-base-patch32',token=env('CLIP_API_KEY')
 if(!url.startsWith('https://')||!model||!token||!imageBase64)throw Error('Missing CLIP configuration or input')
 const body=await post(url,{Authorization:'Bearer '+token},{inputs:imageBase64},reserve,model)
 return {model,vector:vector(Array.isArray(body[0])?body[0]:body,512)}
}
