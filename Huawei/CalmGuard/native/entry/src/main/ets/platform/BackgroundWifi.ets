import { common } from '@kit.AbilityKit';
import connection from '@ohos.net.connection';
import wifiManager from '@ohos.wifiManager';
import systemDateTime from '@ohos.systemDateTime';
import deviceInfo from '@ohos.deviceInfo';
import power from '@ohos.power';
import screenLock from '@ohos.screenLock';
import util from '@ohos.util';
import { ObservationV1 } from '../integrated/CalmGuardModel';
import { warningHost } from '../warning/WarningHost';
import { generation } from './ProtectionState';
import { ownerDecision } from './OwnerModel';
import { timeBand } from './WifiVisits';
import { connectedToAnchor, declinedAccessPoint, loadAnchor, scannedAnchor, setDeclinedAccessPoint } from './WifiAnchor';

class WifiEpisode {
  id: string = 'wifi-auto-' + util.generateRandomUUID();
  generation: number = generation('wifi');
  anchor: string = '';
  radio: boolean = false;
  offline: boolean = false;
  expires: number = 0;
}

function now(): number {
  return systemDateTime.getUptime(systemDateTime.TimeType.STARTUP);
}

export class BackgroundWifi {
  private context: common.Context;
  private enabledNow: () => boolean;
  private openSettings: () => Promise<string>;
  private network?: connection.NetConnection;
  private registered: boolean = false;
  private timer: number = -1;
  private expiry: number = -1;
  private ticket: number = 0;
  private episode?: WifiEpisode;
  private offlineScan: number = -1;
  private scanWhileOff: number = -1;
  private scanEvent?: (state: number) => void;
  private wifiEvent?: (state: number) => void;

  constructor(context: common.Context, enabledNow: () => boolean, openSettings: () => Promise<string>) {
    this.context = context;
    this.enabledNow = enabledNow;
    this.openSettings = openSettings;
  }

  private interactive(): boolean {
    return this.enabledNow() && power.isActive() && !screenLock.isLocked();
  }

  start(): void {
    if (this.network) return;
    const ticket = ++this.ticket;
    try {
      if (!this.enabledNow()) return;
      const net = connection.createNetConnection();
      this.network = net;
      const changed = (): void => {
        if (this.ticket !== ticket) return;
        if (!this.enabledNow()) { this.stop(); return; }
        if (this.timer >= 0) return;
        this.timer = setTimeout(() => {
          this.timer = -1;
          if (this.ticket === ticket) this.evaluate();
        }, 350);
      };
      this.scanEvent = (state: number): void => {
        if (this.ticket !== ticket) return;
        try {
          this.offlineScan = -1;
          const active = wifiManager.isWifiActive();
          this.scanWhileOff = state === 1 && !active ? now() : -1;
          if (state === 1 && active && deviceInfo.productModel === 'ohos' && connection.hasDefaultNetSync() === false &&
            wifiManager.getLinkedInfoSync().connState === wifiManager.ConnState.DISCONNECTED) this.offlineScan = now();
          if (state !== 1) { this.close(); return; }
          changed();
        } catch { this.close(); }
      };
      this.wifiEvent = (): void => {
        if (this.ticket !== ticket) return;
        this.scanWhileOff = -1;
        this.offlineScan = -1;
        changed();
      };
      wifiManager.on('wifiScanStateChange', this.scanEvent);
      wifiManager.on('wifiStateChange', this.wifiEvent);
      wifiManager.on('wifiConnectionChange', this.wifiEvent);
      net.on('netAvailable', changed);
      net.on('netCapabilitiesChange', changed);
      net.on('netLost', changed);
      net.on('netUnavailable', changed);
      net.register((error) => {
        if (this.ticket !== ticket) {
          if (!error || !error.code) this.unregister(net);
          return;
        }
        if (error && error.code) this.stop();
        else this.registered = true;
      });
    } catch { this.stop(); }
  }

  private unregister(net: connection.NetConnection): void {
    try { net.unregister(() => {}); } catch { /* Registration can still be pending. */ }
  }

  stop(): void {
    this.ticket++;
    if (this.timer >= 0) clearTimeout(this.timer);
    this.timer = -1;
    this.scanWhileOff = -1;
    this.offlineScan = -1;
    if (this.scanEvent) {
      try { wifiManager.off('wifiScanStateChange', this.scanEvent); } catch { /* Service already gone. */ }
    }
    if (this.wifiEvent) {
      try { wifiManager.off('wifiStateChange', this.wifiEvent); } catch { /* Service already gone. */ }
      try { wifiManager.off('wifiConnectionChange', this.wifiEvent); } catch { /* Service already gone. */ }
    }
    this.scanEvent = undefined;
    this.wifiEvent = undefined;
    const net = this.network;
    this.network = undefined;
    if (net && this.registered) this.unregister(net);
    this.registered = false;
    this.close();
  }

  private close(): void {
    const episode = this.episode;
    this.episode = undefined;
    if (this.expiry >= 0) clearTimeout(this.expiry);
    this.expiry = -1;
    if (episode) warningHost.endIncident('wifi', episode.id, episode.generation);
  }

  private observation(e: WifiEpisode, recheck: boolean): ObservationV1 | undefined {
    if (!this.network || !this.interactive() || e.generation !== generation('wifi')) return undefined;
    const at = now();
    if (recheck && (at >= e.expires || this.episode !== e)) return undefined;
    const anchor = loadAnchor(this.context);
    if (!anchor || (recheck && e.anchor !== anchor.digest)) return undefined;
    const hasDefault = connection.hasDefaultNetSync();
    if (hasDefault !== true && hasDefault !== false) return undefined;
    const offline = !hasDefault;
    if (offline && (deviceInfo.productModel !== 'ohos' || this.offlineScan < 0 ||
      at < this.offlineScan || at - this.offlineScan > 20000)) return undefined;
    if (recheck && e.offline !== offline) return undefined;
    const net = hasDefault ? connection.getDefaultNetSync() : undefined;
    if (net && net.netId <= 0) return undefined;
    const types: connection.NetBearType[] = net ? connection.getNetCapabilitiesSync(net).bearerTypes : [];
    const radio = wifiManager.isWifiActive();
    if (recheck && e.radio !== radio) return undefined;
    const declined = declinedAccessPoint(this.context) === anchor.digest;
    if (!offline && types.length !== 1) return undefined;
    if (types[0] === connection.NetBearType.BEARER_WIFI && radio && declined) {
      // Successful return to the remembered AP ends the prior cellular episode.
      if (connectedToAnchor(anchor, wifiManager.getLinkedInfoSync())) setDeclinedAccessPoint(this.context, '');
      return undefined;
    }
    if ((!offline && types[0] !== connection.NetBearType.BEARER_CELLULAR) || (offline && !radio) || declined) return undefined;
    if (radio) {
      // Scanning, association, authentication, obtaining an address, connected and unknown all stay quiet.
      if (wifiManager.getLinkedInfoSync().connState !== wifiManager.ConnState.DISCONNECTED) return undefined;
    } else if (this.scanWhileOff < 0 || at < this.scanWhileOff || at - this.scanWhileOff > 20000) {
      return undefined;
    }
    if (!scannedAnchor(anchor) || connection.hasDefaultNetSync() !== hasDefault ||
      (net && net.netId !== connection.getDefaultNetSync().netId) ||
      radio !== wifiManager.isWifiActive()) return undefined;
    e.offline = offline;
    e.anchor = anchor.digest;
    e.radio = radio;
    const o = new ObservationV1();
    o.feature = 'wifi';
    o.origin = 'native';
    o.target = deviceInfo.productModel === 'ADY-AL00' ? 'pura70' : 'oniro';
    o.generation = e.generation;
    o.incidentId = e.id;
    o.atMs = at;
    o.context.bucketId = 'ctx-' + anchor.digest.slice(0, 16);
    o.context.localTimeBand = ['morning', 'afternoon', 'evening', 'night'][timeBand(new Date().getHours())];
    o.facts['transport'] = offline ? 'offline' : 'cellular';
    o.facts['wifiOn'] = radio ? 'yes' : 'no';
    o.facts['savedPlaceMatch'] = 'yes';
    o.facts['freshKnownNetwork'] = 'yes';
    o.facts['osReconnecting'] = 'no';
    o.facts['phoneInUse'] = 'yes';
    o.facts['declinedThisVisit'] = 'no';
    return o;
  }

  private eligible(e: WifiEpisode): boolean {
    try {
      const o = this.observation(e, true);
      return o !== undefined && ownerDecision(o, true).kind === 'warning';
    } catch { return false; }
  }

  private evaluate(): void {
    try {
      if (this.episode) {
        if (!this.eligible(this.episode)) this.close();
        return;
      }
      const e = new WifiEpisode();
      const o = this.observation(e, false);
      if (!o) return;
      const decision = ownerDecision(o);
      if (decision.kind !== 'warning') return;
      this.episode = e;
      e.expires = o.atMs + 20000;
      this.expiry = setTimeout(() => { if (this.episode === e) this.close(); }, 20000);
      const current = (): boolean => this.eligible(e);
      const choice = async (picked: string): Promise<string> => {
        if (!current()) return 'Wi-Fi changed. The reminder was closed.';
        if (picked === (e.offline ? 'stayOffline' : 'keepMobileData')) {
          setDeclinedAccessPoint(this.context, e.anchor);
          return e.offline ? 'Staying offline for this visit.' : 'Kept mobile data for this visit.';
        }
        if ((e.radio && picked === 'useKnownWifi') || (!e.radio && picked === 'turnOnWifi')) return this.openSettings();
        return 'Wi-Fi choice unavailable.';
      };
      const closed = (): void => {
        if (this.episode !== e) return;
        this.episode = undefined;
        if (this.expiry >= 0) clearTimeout(this.expiry);
        this.expiry = -1;
      };
      warningHost.presentBackgroundDecision(this.context, decision, current, choice, closed, async (): Promise<boolean> => current())
        .catch(() => { if (this.episode === e) this.close(); });
    } catch { this.close(); }
  }
}
