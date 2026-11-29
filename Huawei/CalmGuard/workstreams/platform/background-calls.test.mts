import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { cardTitle } from '../warnings/ets/CardCopy.ts';

const base = new URL('../../native/entry/src/main/ets/platform/', import.meta.url);
const api = new Map<string, unknown>();
const prefs = new Map<string, unknown>();
let granted = true, idle = true, uptime = 10000;
const enabled = new Map([['outgoingCall', true], ['familyCallback', true]]);
let rev = 0;
const listeners = new Map<string, (event: any) => void>();
const on = (s: string, cb: (event: any) => void) => listeners.set(s, cb);
const off = (s: string, cb: (event: any) => void) => { assert.equal(listeners.get(s), cb); listeners.delete(s); };
api.set('call', { DetailedCallState: { CALL_STATUS_DIALING: 1, CALL_STATUS_ALERTING: 2, CALL_STATUS_ACTIVE: 0,
  CALL_STATUS_INCOMING: 4, CALL_STATUS_DISCONNECTED: 6, CALL_STATUS_DISCONNECTING: 7 },
  ConferenceState: { TEL_CONFERENCE_IDLE: 0 }, CallType: { TYPE_CS: 0, TYPE_IMS: 1 },
  on, off, hasCall: async () => !idle, isEmergencyPhoneNumber: async (number: string) => number === '112' });
api.set('sensor', { SensorId: { PROXIMITY: 'near', ACCELEROMETER: 'motion' }, on, off });
api.set('deviceInfo', { productModel: 'ohos' });
api.set('systemDateTime', { TimeType: { STARTUP: 0 }, getUptime: () => uptime });
api.set('data.preferences', { removePreferencesFromCacheSync() {}, getPreferencesSync: () => ({
  getSync: (k: string, fallback: unknown) => prefs.get(k) ?? fallback, putSync: (k: string, v: unknown) => prefs.set(k, v),
  deleteSync: (k: string) => prefs.delete(k), flushSync() {} }) });
api.set('security.cryptoFramework', {createRandom: () => ({generateRandomSync: () => ({data: randomBytes(24)})}),
  createMd: () => { const md = createHash('sha256'); return { updateSync: (x: {data: Uint8Array}) => md.update(x.data),
    digestSync: () => ({data: md.digest()}) }; }});
api.set('util', { Base64Helper: class { encodeToStringSync(v: Uint8Array) { return Buffer.from(v).toString('base64'); } },
  TextEncoder: class { encodeInto(s: string) { return Buffer.from(s); } } });
let response: number[][] = [], queries = 0, releases = 0;
class Predicates {
  entries: [string, unknown][] = [];
  and() { return this; }
  equalTo(k:string,v:unknown) { this.entries.push([k,v]); return this; }
  greaterThanOrEqualTo(k:string,v:unknown) { this.entries.push([k,v]); return this; }
  lessThanOrEqualTo(k:string,v:unknown) { this.entries.push([k,v]); return this; }
}
api.set('data.dataSharePredicates', { DataSharePredicates: Predicates });
api.set('data.dataShare', { createDataShareHelper: async () => ({ close: async () => { releases++; },
  query: async (_uri: string, p: Predicates, cols: string[]) => {
    queries++;
    assert.deepEqual(cols, ['answer_state','begin_time','talk_duration']);
    assert.deepEqual(p.entries.map(([k]) => k), ['phone_number','slot_id','call_direction','create_time','create_time','end_time','end_time']);
    return { rowCount: response.length, goToFirstRow: () => true, getLong: (i: number) => response[0][i], close() {} };
  } })});
api.set('access', {GrantStatus:{PERMISSION_GRANTED:0},createAtManager:()=>({checkAccessTokenSync:()=>granted?0:-1})});
let decision: any, current: (()=>boolean)|undefined;
api.set('host',{endIncident: (_: string, id: string) => { if (decision?.incidentId === id) { decision=undefined; current=undefined; } }});
Reflect.set(globalThis,'callDoubles',api);
const hooks = registerHooks({
  resolve(s,c,next) {
    if(s.startsWith('@ohos.'))return {url:'double:'+s.slice(6).replace('telephony.call','call'),shortCircuit:true};
    if(s==='@kit.AbilityKit'||s==='../warning/WarningHost'||s==='./OwnerModel')return {url:'double:'+s,shortCircuit:true};
    if(s==='../integrated/CalmGuardModel')return {url:new URL('../profile/ets/CalmGuardModel.ets',import.meta.url).href,shortCircuit:true};
    if(['./CallOwnerState','./FamilyCallRecord'].includes(s))return {url:new URL(s+'.ets',base).href,shortCircuit:true};
    return next(s,c);
  },
  load(url,c,next) {
    if(url.startsWith('double:')){
      const key=url.slice(7); let source='export default globalThis.callDoubles.get('+JSON.stringify(key)+')';
      if(key==='@kit.AbilityKit')source='export const common={}; export const abilityAccessCtrl=globalThis.callDoubles.get("access")';
      if(key==='../warning/WarningHost')source='export const warningHost=globalThis.callDoubles.get("host")';
      if(key==='./OwnerModel')source='export const ownerDecision=o=>globalThis.callDoubles.get("evaluate")(o)';
      return {format:'module',source,shortCircuit:true};
    }
    if(url.endsWith('.ets'))return {format:'module',source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8')),shortCircuit:true};
    return next(url,c);
  }
});
const model=await import(new URL('../profile/ets/CalmGuardModel.ets',import.meta.url).href);
api.set('evaluate',(o: object)=>new model.CalmGuardModel().decide(o).decision);
const bg=await import(new URL('BackgroundCalls.ets',base).href);
const opts=await import(new URL('CallOwnerState.ets',base).href);
hooks.deregister();
const ctx={applicationInfo:{accessTokenId:1}};
const tick=()=>new Promise<void>(r=>setImmediate(r));
const emit=(state:number, number='+12025550101', id=9, ecc=false)=>{if(state===4) uptime+=4100; listeners.get('callDetailsChange')!({
  callId:id,accountId:0,conferenceState:0,callType:0,isEcc:ecc,accountNumber:number,callState:state}); };
async function start(){
  decision=undefined;current=undefined;
  bg.startBackgroundCalls(ctx,(f:string)=>enabled.get(f)===true,()=>rev,async(d:object,c:()=>boolean)=>{decision=d;current=c;});
  await tick();
}

test('native outgoing listener is idle between calls; advisory requires owner routine and two fresh signals',async()=>{
  await start();
  try {
    assert.deepEqual([...listeners.keys()],['callDetailsChange']);
    emit(1);await tick();assert.equal(listeners.size,1);emit(6);
    opts.setUsuallyFaceUp(ctx,true);
    emit(1,'112');await tick();assert.equal(listeners.size,1);emit(6,'112');
    emit(1,'+12025550101',9,true);await tick();assert.equal(listeners.size,1);emit(6);
    emit(1);await tick();listeners.get('near')!({distance:0});assert.equal(decision,undefined);
    listeners.get('motion')!({x:0,y:0,z:-9.81});
    assert.deepEqual(decision.choices,['keepCall','openCallControls']);
    assert.equal(decision.mode,'advisory');assert.equal(current!(),true);
    uptime+=3000;assert.equal(current!(),false);
    emit(0);assert.equal(decision,undefined);assert.equal(listeners.size,1);emit(6);
    emit(1);await tick();emit(4,'+12025550111',10);
    assert.equal(listeners.size,1);emit(6,'+12025550111',10);emit(6);
  }finally {bg.stopBackgroundCalls();assert.equal(listeners.size,0);}
});

test('only an unambiguous selected unanswered incoming record offers a distinct family callback',async()=>{
  opts.setSelectedFamily(ctx,'+1 (202) 555-0101');
  assert.ok(!JSON.stringify([...prefs.values()]).includes('555'));
  await start();
  try {
    const before=queries;
    emit(4,'+12025550111');emit(6,'+12025550111');await tick();assert.equal(queries,before);
    emit(4);emit(0);emit(6);await tick();assert.equal(queries,before);
    for(const rows of [[[2,0,0]],[[8,0,0]],[[6,0,0]],[[7,0,0]],[[0,100,0]],[[0,0,0],[0,0,0]]]){
      response=rows;emit(4);emit(6);await tick();assert.equal(decision,undefined);
    }
    response=[[0,0,0]];emit(4);emit(6);await tick();
    assert.ok(decision.reasons.includes('missedFamilyCall'));
    assert.equal(cardTitle('familyCallback',decision.reasons),'You missed a call from your selected family contact.');
    assert.deepEqual(decision.choices,['callBack','dismiss']);assert.ok(current!());
    granted=false;assert.equal(current!(),false);granted=true;
    opts.setSelectedFamily(ctx,'+12025550111');opts.setSelectedFamily(ctx,'+12025550101');
    assert.equal(current!(),false,'a replacement selection supersedes the original episode');
    assert.equal(queries,releases);
  }finally{bg.stopBackgroundCalls();opts.setSelectedFamily(ctx,'');}
});
