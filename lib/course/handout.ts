export const handoutBucket='lesson-handouts';
export const maxHandoutBytes=4_000_000;
export function validPdf(bytes:Uint8Array){
 return bytes.length<=maxHandoutBytes && bytes.length>10 &&
 new TextDecoder().decode(bytes.slice(0,5))==='%PDF-' &&
 /%%EOF\s*$/.test(new TextDecoder().decode(bytes.slice(-1024)));
}
export function handoutPath(lesson:string,id:string){
 if(![lesson,id].every(x=>/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x))) throw Error('invalid identifier');
 return lesson+'/'+id+'.pdf';
}
