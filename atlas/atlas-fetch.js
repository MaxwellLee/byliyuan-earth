export async function readJson(path){
 const response=await fetch(path);
 if(!response.ok)throw Error('资料未载入 '+path);
 return response.json();
}

// .pack is static gzip data, including on hosts which do not negotiate JSON compression.
export async function readPacked(path,fallback){
 if(typeof DecompressionStream==='function'){
  try{
   const response=await fetch(path);
   if(!response.ok)throw Error('pack');
   const bytes=await response.arrayBuffer();
   const header=new Uint8Array(bytes,0,2);
   if(header[0]!==31||header[1]!==139)return JSON.parse(new TextDecoder().decode(bytes));
   const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
   return await new Response(stream).json();
  }catch{/* Older browsers and interrupted transfers can use the canonical JSON files. */}
 }
 return fallback();
}
