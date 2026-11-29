import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

test('background Wi-Fi uses real model gates, exact enrolled AP, OS callbacks, owner consent and scoped teardown', async () => {
  const wifi = new Map<string, (value: number) => void>();
  const net = new Map<string, () => void>();
  const stores = new Map<string, Map<string, string>>();
  const ap = '72:11:22:33:44:55';
  const other = '72:11:22:33:44:66';
  let radio = true, unlocked = true, enabled = false, gen = 1, now = 10000, bearer = 1, conn = 4;
  let defaultPresent = true, lookupFails = false;
  let nearby: string[] = [], netRemoved = 0, launched = 0, shown = 0, lost = 0, reads = 0;
  let registered: ((e: {code:number}) => void) | undefined;
  type Card = { id: string, choices: string[], current: () => boolean, choose: (choice:string) => Promise<string>, closed: () => void };
  let card: Card | undefined;
  const context = {};
  const os = new Map<string,unknown>([
    ['@ohos.wifiManager',{ isWifiActive: () => radio, ConnState:{CONNECTED:4,DISCONNECTED:6},
      getLinkedInfoSync: () => ({connState:conn, bssid:ap}),
      getScanInfoList: () => { reads++; return nearby.map(bssid => ({bssid})); },
      on:(name:string,cb:(v:number)=>void)=>wifi.set(name,cb),
      off:(name:string,cb:(v:number)=>void)=>{if(wifi.get(name)===cb)wifi.delete(name);} }],
    ['@ohos.net.connection',{ NetBearType:{BEARER_CELLULAR:0,BEARER_WIFI:1}, hasDefaultNetSync:()=>{if(lookupFails)throw Error();return defaultPresent;}, getDefaultNetSync:()=>({netId:5}),
      getNetCapabilitiesSync:()=>({bearerTypes:[bearer]}),createNetConnection:()=>({
        on:(name:string,cb:()=>void)=>net.set(name,cb), register:(cb:(e:{code:number})=>void)=>{registered=cb;},
        unregister:()=>{netRemoved++;} }) }],
    ['@ohos.data.preferences',{removePreferencesFromCacheSync(){},getPreferencesSync:(_ctx: unknown,opts:{name:string})=>{
      if(!stores.has(opts.name)) stores.set(opts.name,new Map());
      const data=stores.get(opts.name)!;
      return {getSync:(k:string,v:unknown)=>data.get(k)??v,putSync:(k:string,v:string)=>data.set(k,v),
        deleteSync:(k:string)=>data.delete(k),flushSync(){}};
    }}],
    ['@ohos.security.cryptoFramework',{createMd:()=>{const h=createHash('sha256');return {
      updateSync:(v:{data:Uint8Array})=>h.update(v.data),digestSync:()=>({data:h.digest()})};}}],
    ['@ohos.util',{generateRandomUUID:randomUUID}],['@ohos.systemDateTime',{TimeType:{STARTUP:0},getUptime:()=>now}],
    ['@ohos.deviceInfo',{productModel:'ohos'}],['@ohos.power',{isActive:()=>true}],['@ohos.screenLock',{isLocked:()=>!unlocked}],
    ['state',{generation:()=>gen,enabled:()=>enabled,loadProtections(){},autoBrowserEnabled:()=>false,autoBrowserGeneration:()=>0}],
    ['host',{presentBackgroundDecision:async (_ctx:unknown,d:{incidentId:string,choices:string[]},current:()=>boolean,
      choose:(s:string)=>Promise<string>, closed:()=>void, confirm:()=>Promise<boolean>)=>{
        if(await confirm() && current()){shown++;card={id:d.incidentId,choices:d.choices,current,choose,closed};}
      },endIncident:(_f:string,id:string)=>{if(card?.id===id){lost++;card.closed();card=undefined;}}}]
  ]);
  const base=new URL('../../native/entry/src/main/ets/platform/',import.meta.url);
  Reflect.set(globalThis,'bgWifiSdk',os);
  Reflect.set(globalThis,'AppStorage',{setOrCreate(){}});
  const hooks=registerHooks({
    resolve(s,ctx,next){
      if(os.has(s)||s==='@kit.AbilityKit'||s==='./ProtectionState'||s==='../warning/WarningHost')return {url:'mock:'+s,shortCircuit:true};
      if(s==='../integrated/CalmGuardModel') return {url:new URL('../profile/ets/CalmGuardModel.ets',import.meta.url).href,shortCircuit:true};
      if(s==='./WifiVisits')return {url:new URL('WifiVisits.ts',base).href,shortCircuit:true};
      if(s==='./WifiAnchor'||s==='./OwnerModel') return {url:new URL(s+'.ets',base).href,shortCircuit:true};
      return next(s,ctx);
    },
    load(url,ctx,next){
      if(url==='mock:@kit.AbilityKit')return {format:'module',source:'export const common={}',shortCircuit:true};
      if(url==='mock:./ProtectionState')return {format:'module',source:
        'export const {generation,enabled,loadProtections,autoBrowserEnabled,autoBrowserGeneration}=globalThis.bgWifiSdk.get("state"); export const features=["wifi"]; export function notifyOwnerChoice() {}',shortCircuit:true};
      if(url==='mock:../warning/WarningHost')return {format:'module',source:'export const warningHost=globalThis.bgWifiSdk.get("host");',shortCircuit:true};
      if(url.startsWith('mock:'))return {format:'module',source:'export default globalThis.bgWifiSdk.get('+JSON.stringify(url.slice(5))+')',shortCircuit:true};
      if(new URL(url).pathname.endsWith('.ets'))return {format:'module',source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8')),shortCircuit:true};
      return next(url,ctx);
    }
  });
  const anchor = await import(new URL('WifiAnchor.ets',base).href);
  const owner = await import(new URL('OwnerModel.ets',base).href);
  const {BackgroundWifi} = await import(new URL('BackgroundWifi.ets',base).href);
  hooks.deregister();
  const service=new BackgroundWifi(context,()=>enabled,async()=>{launched++;return 'Opened WLAN';});
  const settle=()=>new Promise(resolve=>setTimeout(resolve,390));
  const scan=async()=>{wifi.get('wifiScanStateChange')!(1);await settle();};
  try {
    service.start(); assert.equal(wifi.size,0);
    enabled=true;unlocked=false;owner.loadOwnerModel(context);service.start();service.start();registered!({code:0});
    assert.equal(wifi.size,3,'durable registration also starts when the screen is locked');
    unlocked=true;
    nearby=[ap];await scan();assert.equal(shown,0,'no implicitly enrolled AP');
    assert.match(anchor.rememberAccessPoint(context),/Remembered/);
    assert.ok(!JSON.stringify([...stores.values()].map(s=>[...s])).includes(ap),'no raw AP address on disk');
    assert.match(anchor.rememberAccessPoint(context),/already/);
    bearer=0;conn=6;nearby=[other];await scan();assert.equal(shown,0,'another AP cannot qualify');
    nearby=[ap];conn=1;await scan();assert.equal(shown,0,'already reconnecting');
    conn=6;unlocked=false;await scan();assert.equal(shown,0);
    unlocked=true;for(let i=0;i<15;i++)net.get('netCapabilitiesChange')!();
    await settle();assert.equal(shown,1);assert.equal(launched,0,'no automatic action');
    let active=card!;assert.deepEqual(active.choices,['useKnownWifi','keepMobileData']);
    conn=1;assert.match(await active.choose('useKnownWifi'),/changed/);assert.equal(launched,0);
    net.get('netAvailable')!();await settle();assert.equal(lost,1);
    now+=301000;conn=6;await scan();active=card!;assert.equal(await active.choose('useKnownWifi'),'Opened WLAN');
    assert.equal(launched,1);active.closed();card=undefined;
    now+=301000;await scan();active=card!;assert.match(await active.choose('keepMobileData'),/Kept/);active.closed();card=undefined;
    service.stop();assert.equal(wifi.size,0);assert.equal(netRemoved,1);
    owner.loadOwnerModel(context);service.start();registered!({code:0});await scan();
    assert.equal(shown,3,'decline survives service restart');
    bearer=1;conn=4;net.get('netAvailable')!();await settle();
    bearer=0;conn=6;radio=false;net.get('netAvailable')!();await settle();
    assert.equal(shown,3,'radio-off alone cannot claim a saved place');
    await scan();assert.equal(shown,4);assert.deepEqual(card!.choices,['turnOnWifi','keepMobileData']);
    anchor.forgetAccessPoint(context);assert.equal(card!.current(),false);await scan();assert.equal(lost,2);
    // Offline is confirmed twice by NetManager. A failure, Ethernet or a stale scan cannot stand in for it.
    radio=true;bearer=1;conn=4;anchor.rememberAccessPoint(context);conn=6;
    now+=301000;defaultPresent=false;lookupFails=true;await scan();assert.equal(shown,4);
    lookupFails=false;net.get('netLost')!();await settle();assert.equal(shown,4,'no fresh offline scan');
    defaultPresent=true;bearer=3;await scan();assert.equal(shown,4,'Ethernet is a real bearer');
    defaultPresent=false;nearby=[other];await scan();assert.equal(shown,4);
    nearby=[ap];await scan();assert.equal(shown,5);active=card!;
    assert.deepEqual(active.choices,['useKnownWifi','stayOffline']);
    defaultPresent=true;assert.match(await active.choose('useKnownWifi'),/changed/);assert.equal(launched,1);
    net.get('netAvailable')!();await settle();
    now+=301000;defaultPresent=false;await scan();active=card!;assert.equal(await active.choose('useKnownWifi'),'Opened WLAN');
    assert.equal(launched,2);active.closed();card=undefined;
    now+=301000;await scan();active=card!;assert.match(await active.choose('stayOffline'),/Staying offline/);
    active.closed();card=undefined;now+=301000;await scan();assert.equal(shown,7,'Stay offline survives new scans');
    const late=wifi.get('wifiScanStateChange')!;
    enabled=false;gen++;late(1);assert.equal(wifi.size,0);const n=reads;late(1);await settle();assert.equal(reads,n);
    enabled=true;service.start();const callback=registered!;const before=netRemoved;
    service.stop();callback({code:0});assert.equal(netRemoved,before+1,'late registration removed exactly once');
  } finally {service.stop();Reflect.deleteProperty(globalThis,'bgWifiSdk');}
});
