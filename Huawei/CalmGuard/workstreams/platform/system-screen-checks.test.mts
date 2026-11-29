import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import test, { type TestContext } from 'node:test';

// Run the production ArkTS adapter, navigation rules, scam extractor and prediction model.
// Double only the accessibility, clock, owner-settings and window boundaries.
const platform = new URL('../../native/entry/src/main/ets/platform/', import.meta.url);
const sdk = new Map<string, unknown>();
const types = {
  TYPE_PAGE_OPEN: 1, TYPE_PAGE_STATE_UPDATE: 2, TYPE_WINDOW_ACTIVE: 3,
  TYPE_PAGE_CONTENT_UPDATE: 4, TYPE_CLICK: 5, TYPE_WINDOW_UPDATE: 6, TYPE_PAGE_CLOSE: 7,
};
sdk.set('events', types);
Reflect.set(globalThis, 'systemChecksSdk', sdk);
const hooks = registerHooks({
  resolve(spec, context, next) {
    if (spec.startsWith('@') || ['./ProtectionState', './OwnerModel', '../warning/WarningHost'].includes(spec)) {
      return { url: 'double:' + spec, shortCircuit: true };
    }
    const deps: Record<string,string> = {
      './NavigationSignals': new URL('NavigationSignals.ets', platform).href,
      '../integrated/CalmGuardModel': new URL('../profile/ets/CalmGuardModel.ets', import.meta.url).href,
      '../integrated/ScamCheck': new URL('../scam/ets/ScamCheck.ets', import.meta.url).href,
    };
    return deps[spec] ? {url:deps[spec],shortCircuit:true} : next(spec,context);
  },
  load(url, context, next) {
    if (url.startsWith('double:')) {
      const lookup='globalThis.systemChecksSdk';
      const mocks: Record<string,string> = {
        '@kit.AccessibilityKit':'export const AccessibilityEventType='+lookup+'.get("events")',
        '@kit.PerformanceAnalysisKit':'export const hilog={info(){},warn(){}}',
        './ProtectionState':'export const enabled=f=>'+lookup+'.get("enabled")(f), generation=()=>'+lookup+'.get("rev"), autoBrowserEnabled=()=>enabled("scam"), autoBrowserGeneration=generation, serviceChoiceCurrent=(ctx,f)=>enabled(f);',
        './OwnerModel':'export const ownerDecision=(o,...args)=>'+lookup+'.get("decide")(o,...args);',
        '../warning/WarningHost':'export const warningHost={presentBackgroundDecision:(...args)=>'+lookup+'.get("present")(...args),endIncident:(...args)=>'+lookup+'.get("close")(...args)};',
      };
      return { format:'module',source:mocks[url.slice(7)] ?? 'export default '+lookup+'.get('+JSON.stringify(url.slice(7))+')',shortCircuit:true };
    }
    if (url.endsWith('.ets')) return {format:'module',source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8')),shortCircuit:true};
    return next(url,context);
  }
});
let locked=false, awake=true, uptime=10000;
sdk.set('@ohos.deviceInfo',{productModel:'ohos'});
sdk.set('@ohos.power',{isActive:()=>awake});
sdk.set('@ohos.screenLock',{isLocked:()=>locked});
sdk.set('@ohos.systemDateTime',{TimeType:{STARTUP:0},getUptime:()=>uptime});
const { SystemScreenChecks, STOCK_BROWSER: browser, SYSTEM_SETTINGS: settings } =
  await import(new URL('SystemScreenChecks.ets',platform).href);
const { CalmGuardModel }=await import(new URL('../profile/ets/CalmGuardModel.ets',import.meta.url).href);
const { SETTLE_MS, SAFE_NEXT_STEP }=await import(new URL('../scam/ets/ScamCheck.ets',import.meta.url).href);
hooks.deregister();

const urgent='Urgent final notice! Buy a gift card immediately to pay your invoice.';
const routine='Please pay your electricity bill by the agreed date.';
type Attr = {bundleName?:string; windowId?:number; pageId?:number; text?:string; description?:string;
  accessibilityText?:string; inspectorKey?:string; componentType?:string; isPassword?:boolean; editable?:boolean; isVisible?:boolean; contents?:string[]};
const immediate=()=>new Promise<void>(resolve=>setImmediate(resolve));
function harness(t:TestContext){
  t.mock.timers.enable({apis:['setTimeout']});
  uptime=10000;locked=false;awake=true;
  const h={
    root:{bundleName:browser,windowId:14,pageId:40} as Attr,
    nodes:[] as Attr[], reads:[] as number[], roots:0,
    scam:true, stuck:true, rev:1, pending:undefined as Promise<void>|undefined,
    observations:[] as {feature:string;facts:Record<string,string>}[],
    cards:[] as {decision:any; current:()=>boolean; choice:(id:string)=>Promise<string>; foreground?:()=>Promise<boolean>}[],
    closes:[] as unknown[][], starts:[] as unknown[],
  };
  const model=new CalmGuardModel();
  sdk.set('enabled',(f:string)=>f==='scam'?h.scam:f==='stuck'&&h.stuck);
  sdk.set('rev',h.rev);
  sdk.set('decide',(o:any)=>{h.observations.push(o);return model.decide(o).decision;});
  sdk.set('close',(...args:unknown[])=>h.closes.push(args));
  sdk.set('present',async(_ctx:unknown,decision:any,current:()=>boolean,choice:(id:string)=>Promise<string>,
    _onClosed?:()=>void, foreground?:()=>Promise<boolean>)=>{
    if(current() && (!foreground || await foreground())) h.cards.push({decision,current,choice,foreground});
  });
  const checks=new SystemScreenChecks({
    async getRootInActiveWindow(){ h.roots++;return {...h.root}; },
    async getElements(win:number){h.reads.push(win);if(h.pending)await h.pending;return h.nodes;},
    async startAbility(want:unknown){h.starts.push(want);},
  });
  t.after(()=>checks.cancel());
  const fire=(type:number,bundle=browser,page=40,extra:Attr={})=>{
    uptime+=400;
    checks.event({eventType:type,target:{bundleName:bundle,windowId:h.root.windowId,pageId:page,...extra}});
  };
  const advance=async(n:number=SETTLE_MS)=>{t.mock.timers.tick(n);await immediate();};
  return {h,checks,fire,advance};
}

test('stock browser settles a burst once, emits only coarse cues, and presents the real two-action model decision',async t=>{
  const {h,fire,advance}=harness(t);
  h.nodes=[{bundleName:browser,windowId:14,text:urgent,isVisible:true}];
  fire(types.TYPE_PAGE_OPEN);await advance(SETTLE_MS-1);assert.equal(h.reads.length,0);
  fire(types.TYPE_PAGE_CONTENT_UPDATE);await advance(SETTLE_MS-1);assert.equal(h.reads.length,0);
  await advance(1);
  assert.deepEqual(h.reads,[14]);assert.equal(h.cards.length,1);
  assert.deepEqual(h.cards[0].decision.choices,['verifySeparately','dismiss']);
  assert.deepEqual(h.observations[0].facts,{method:'text',urgency:'yes',credentialRequest:'no',unusualPayment:'yes',nativeWarning:'unknown'});
  assert.ok(!JSON.stringify(h.observations).includes('gift card'));
  assert.equal(await h.cards[0].choice('verifySeparately'),SAFE_NEXT_STEP);
  fire(types.TYPE_PAGE_OPEN,settings);
  assert.equal(h.cards[0].current(),false);assert.equal(h.closes.length,1);
});

test('foreign and protected inputs cannot add a payment cue to an ordinary browser page',async t=>{
  const {h,fire,advance}=harness(t);
  h.nodes=[{bundleName:browser,text:routine}, {bundleName:'other.app',text:urgent},
    {bundleName:browser,isPassword:true,text:urgent}, {bundleName:browser,editable:true,text:urgent},
    {bundleName:browser,isVisible:false,description:urgent}, {text:urgent},
    {bundleName:browser,contents:[urgent]}];
  fire(types.TYPE_PAGE_OPEN);await advance();assert.equal(h.cards.length,0);
  assert.equal(h.observations[0].facts.urgency,'no');
  const reads=h.reads.length;
  fire(types.TYPE_PAGE_OPEN,'other.app');await advance();
  h.scam=false;fire(types.TYPE_PAGE_OPEN);await advance();
  h.scam=true;locked=true;fire(types.TYPE_PAGE_OPEN);await advance();
  locked=false;awake=false;fire(types.TYPE_PAGE_OPEN);await advance();
  assert.equal(h.reads.length,reads);
});

test('changing consent or foreground during an asynchronous accessibility read discards its result',async t=>{
  const {h,fire,advance}=harness(t);h.nodes=[{bundleName:browser,text:urgent}];
  for(const change of ['consent','foreground','window'] as const){
    h.root={bundleName:browser,windowId:14,pageId:40};
    let release!:()=>void;h.pending=new Promise<void>(resolve=>{release=resolve;});
    fire(types.TYPE_PAGE_OPEN);await advance();
    if(change==='consent') sdk.set('rev',++h.rev);
    if(change==='foreground') h.root.bundleName='unrelated.app';
    if(change==='window') {h.root.windowId=15;h.root.pageId=41;}
    release();await immediate();
    assert.equal(h.cards.length,0,change+' invalidates the old browser page');
    assert.equal(h.observations.length,0,change+' is checked before scoring');
  }
});

test('Settings A-B-A-B-A cycle needs two separate native backs, keeps slow reading quiet, and gates Home on the live foreground',async t=>{
  const {h,fire}=harness(t);
  h.root={bundleName:settings,windowId:19,pageId:1};
  const page=(n:number)=>{h.root.pageId=n;fire(types.TYPE_PAGE_OPEN,settings,n);};
  const back=()=>fire(types.TYPE_CLICK,settings,h.root.pageId,{inspectorKey:'backButton',componentType:'Button'});
  for(const id of [1,2,1,2,1])page(id);
  await immediate();assert.equal(h.cards.length,0);
  back();await immediate();assert.equal(h.cards.length,0);
  back();await immediate();assert.equal(h.cards.length,1);
  assert.deepEqual(h.cards[0].decision.choices,['goHome','keepGoing']);
  assert.match(await h.cards[0].choice('keepGoing'),/kept/i);assert.deepEqual(h.starts,[]);
  // A scoped accessibility service may miss the transition to an unrelated package.
  h.root={bundleName:'unrelated.app',windowId:22,pageId:9};
  await h.cards[0].choice('goHome');assert.deepEqual(h.starts,[],'do not start Home over an unrelated app');
});

test('a browser page can label ordinary content Back without generating native navigation evidence',async t=>{
  const {h,fire}=harness(t);
  h.scam=false;
  const page=(n:number)=>{h.root.pageId=n;fire(types.TYPE_PAGE_OPEN,browser,n);};
  page(1);page(2);
  fire(types.TYPE_CLICK,browser,2,{accessibilityText:'Back',componentType:'Web'});
  page(1);page(2);
  fire(types.TYPE_CLICK,browser,2,{description:'Back',componentType:'Web'});
  page(1);await immediate();
  assert.deepEqual(h.cards,[]);
});

test('unreadable and inaccessible browser data does not generate an alert or fall back to a capture',async t=>{
  const {h,fire,advance}=harness(t);
  h.nodes=[{bundleName:browser,text:'123 🟠'}];
  fire(types.TYPE_PAGE_OPEN);await advance();
  assert.equal(h.cards.length,0);assert.equal(h.observations.length,0);
  let reject!:()=>void;
  h.pending=new Promise<void>((_,r)=>{reject=()=>r(new Error('access denied'));});
  fire(types.TYPE_PAGE_CONTENT_UPDATE);await advance();reject();await immediate();
  assert.equal(h.cards.length,0);assert.equal(h.observations.length,0);
});

test('a native Home choice from the current Settings episode starts the normal Home intent',async t=>{
  const {h,fire}=harness(t);
  h.root={bundleName:settings,windowId:19,pageId:1};
  for(const page of [1,2,1,2,1]){
    h.root.pageId=page;fire(types.TYPE_PAGE_OPEN,settings,page);
    if(page===2)fire(types.TYPE_CLICK,settings,page,{inspectorKey:'backButton',componentType:'Button'});
  }
  await immediate();
  assert.equal(h.cards.length,1);
  await h.cards[0].choice('goHome');
  assert.deepEqual(h.starts,[{action:'ohos.want.action.home',entities:['entity.system.home']}]);
});

test('an idle visible stock-browser advisory has a bounded life and expires its exact incident',async t=>{
  const {h,fire,advance}=harness(t);
  h.nodes=[{bundleName:browser,text:urgent}];
  fire(types.TYPE_PAGE_OPEN);await advance();
  assert.equal(h.cards.length,1);
  const shown=h.cards[0];
  assert.ok(shown.current());
  await advance(30001);
  assert.equal(shown.current(),false);
  assert.deepEqual(h.closes,[['scam',shown.decision.incidentId,shown.decision.generation]]);
});
