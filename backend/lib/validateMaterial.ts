import { inflateRawSync } from 'node:zlib';

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_EXPANDED = 32 * 1024 * 1024;
const invalid = () => { throw Object.assign(new Error('Invalid or unsafe material. Check its format and size.'), { status: 415 }); };
const decoder = new TextDecoder('utf-8', {fatal:true});

// Limit the actual inflated bytes as well as the declared size. Never write archive entries to disk.
function checkDocx(bytes: Buffer) {
  const end = bytes.lastIndexOf(Buffer.from('504b0506','hex'));
  if (end < 0 || end + 22 !== bytes.length || bytes.readUInt32LE(end + 4) !== 0) invalid();
  const count = bytes.readUInt16LE(end + 10);
  let offset = bytes.readUInt32LE(end + 16);
  if (!count || count > 512 || count !== bytes.readUInt16LE(end+8) || offset + bytes.readUInt32LE(end+12) !== end) invalid();
  const central = offset;
  const names = new Set<string>();
  let expanded = 0;
  for (let i = 0; i < count; i++) {
    if (bytes.readUInt32LE(offset) !== 0x02014b50) invalid();
    const flags = bytes.readUInt16LE(offset+8), method = bytes.readUInt16LE(offset+10);
    const size = bytes.readUInt32LE(offset+20), raw = bytes.readUInt32LE(offset+24);
    const len = bytes.readUInt16LE(offset+28), local = bytes.readUInt32LE(offset+42);
    const name = decoder.decode(bytes.subarray(offset+46,offset+46+len));
    if (!name || names.has(name) || /(^\/|\\|:|\0|(?:^|\/)\.\.(?:\/|$)|vbaProject|embeddings\/|activeX\/)/i.test(name) ||
        (flags & 1) || ![0,8].includes(method) || raw > 8*1024*1024 || raw + expanded > MAX_EXPANDED ||
        local >= central || bytes.readUInt32LE(local)!==0x04034b50 || bytes.readUInt16LE(local+8)!==method ||
        bytes.readUInt16LE(local+6)!==flags || bytes.readUInt16LE(local+26)!==len ||
        !bytes.subarray(offset+46,offset+46+len).equals(bytes.subarray(local+30,local+30+len))) invalid();
    names.add(name);
    const start=local+30+len+bytes.readUInt16LE(local+28);
    if (start+size > central) invalid();
    const data = bytes.subarray(start,start+size);
    const plain = method===8 ? inflateRawSync(data,{maxOutputLength:Math.max(1,raw)}) : data;
    if (plain.length!==raw || (/\.(xml|rels)$/i.test(name) && /<!DOCTYPE|<!ENTITY/i.test(decoder.decode(plain)))) invalid();
    expanded+=plain.length;
    offset+=46+len+bytes.readUInt16LE(offset+30)+bytes.readUInt16LE(offset+32);
  }
  if (offset!==end || !names.has('[Content_Types].xml') || !names.has('word/document.xml')) invalid();
}

export function validateMaterial(name: string, mime: string, bytes: Buffer) {
  try {
    if (!bytes.length || bytes.length>MAX_BYTES) invalid();
    const ext=name.toLowerCase().split('.').pop();
    if (ext==='pdf' && mime==='application/pdf') {
      if (bytes.toString('ascii',0,5)!=='%PDF-' || !bytes.subarray(-2048).includes('%%EOF')) invalid();
    } else if (ext==='docx' && mime==='application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      checkDocx(bytes);
    } else if (ext && ['txt','md','csv','json'].includes(ext) && (mime.startsWith('text/') || (ext==='json' && mime==='application/json'))) {
      if (bytes.includes(0) || bytes.length>2_000_000) invalid();
      const text = decoder.decode(bytes);
      if (!text.trim()) invalid();
      if (ext==='json') JSON.parse(text);
    } else invalid();
  } catch { invalid(); }
}
