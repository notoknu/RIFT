// Inspect bounded headers BEFORE decoding, to reject small compressed pixel bombs.
export const THUMBNAIL_MAX_BYTES=500*1024,THUMBNAIL_MAX_SIDE=2048;
export function thumbnailDimensions(bytes,type){
 if(!(bytes instanceof Uint8Array)||bytes.length<16||bytes.length>THUMBNAIL_MAX_BYTES)throw Error('Thumbnail must be PNG/JPEG up to 500 KiB');
 const bounded=(width,height)=>{if(width<1||height<1||width>THUMBNAIL_MAX_SIDE||height>THUMBNAIL_MAX_SIDE)throw Error('Thumbnail must be at most 2048 × 2048 pixels');return {width,height}};
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(type==='image/png'){
  if(bytes.length<33||![137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b)||view.getUint32(8)!==13||String.fromCharCode(...bytes.slice(12,16))!=='IHDR')throw Error('Thumbnail content does not match PNG type');
  return bounded(view.getUint32(16),view.getUint32(20));
 }
 if(type!=='image/jpeg'||bytes[0]!==255||bytes[1]!==216)throw Error('Thumbnail content does not match JPEG type');
 let offset=2;
 while(offset<bytes.length){
  if(bytes[offset++]!==255)throw Error('Invalid JPEG marker');while(bytes[offset]===255)offset++;
  if(offset>=bytes.length)break;const marker=bytes[offset++];
  if(marker===0xd9||marker===0xda)break;
  if(marker===0xd8||marker>=0xd0&&marker<=0xd7)continue;
  if(offset+2>bytes.length)break;const length=view.getUint16(offset);
  if(length<2||offset+length>bytes.length)throw Error('Invalid JPEG segment');
  if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
   if(length<8)throw Error('Invalid JPEG frame');return bounded(view.getUint16(offset+5),view.getUint16(offset+3));
  }
  offset+=length;
 }
 throw Error('JPEG dimensions unavailable');
}
