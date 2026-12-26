// A tar of invented files, as `tar --format=ustar` would write it, for the uploads to Webs.
export function tar(entries) {
  const blocks=[];
  for(const {name,data="",type="0",link="",prefix=""} of entries) {
    const bytes=Buffer.from(data),h=Buffer.alloc(512);
    h.write(name,0,100);h.write("0000644\0",100);h.write("0000000\0",108);h.write("0000000\0",116);
    h.write(bytes.length.toString(8).padStart(11,"0")+"\0",124);h.write("00000000000\0",136);h.fill(32,148,156);h.write(type,156);h.write(link,157,100);h.write("ustar\0",257);h.write("00",263);h.write(prefix,345,155);
    const sum=h.reduce((a,b)=>a+b,0);h.write(sum.toString(8).padStart(6,"0")+"\0 ",148);
    blocks.push(h,bytes,Buffer.alloc((512-bytes.length%512)%512));
  }
  return Buffer.concat([...blocks,Buffer.alloc(1024)]);
}
