import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const lock=JSON.parse(readFileSync('package-lock.json','utf8'));
const version=lock.packages['node_modules/@mediapipe/tasks-vision'].version;
assert.match(version,/^\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?$/i);
const source=readFileSync('frontend/features/exam/vision.ts','utf8');
// Keep the public runtime bytes aligned with the exact bundled wrapper, not a
// stale/version-range CDN URL. Explicit operator overrides remain supported.
assert(source.includes("env.VITE_MEDIAPIPE_WASM_URL || 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@"+version+"/wasm'"),'MediaPipe WASM fallback must match package-lock');
for(const stem of ['vision_wasm_internal','vision_wasm_module_internal','vision_wasm_nosimd_internal']){
  const p='node_modules/@mediapipe/tasks-vision/wasm/'+stem;
  assert(readFileSync(p+'.js').length>0);
  assert.deepEqual([...readFileSync(p+'.wasm').subarray(0,4)],[0,97,115,109]);
}
console.log('MediaPipe fallback URL and six installed runtime assets match the locked version '+version+'.');
