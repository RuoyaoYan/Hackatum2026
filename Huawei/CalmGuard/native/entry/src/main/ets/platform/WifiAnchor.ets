import { common } from '@kit.AbilityKit';
import preferences from '@ohos.data.preferences';
import cryptoFramework from '@ohos.security.cryptoFramework';
import wifiManager from '@ohos.wifiManager';
import connection from '@ohos.net.connection';
import util from '@ohos.util';

const STORE: preferences.Options = { name: 'calmguard_remembered_ap' };
const DECLINE: preferences.Options = { name: 'calmguard_ap_decline' };

export class WifiAnchor {
  salt: string = '';
  digest: string = '';
}

function validBssid(value: string): boolean {
  return typeof value === 'string' && /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(value) &&
    !/^(00:00:00:00:00:00|02:00:00:00:00:00|ff:ff:ff:ff:ff:ff)$/i.test(value);
}

// The SDK may return an app-randomized address. A rotated or redacted address must miss.
function fingerprint(salt: string, bssid: string): string {
  if (!validBssid(bssid)) return '';
  const material = salt + '/' + bssid.toLowerCase();
  const bytes = new Uint8Array(material.length);
  for (let i = 0; i < material.length; i++) bytes[i] = material.charCodeAt(i);
  const hash = cryptoFramework.createMd('SHA256');
  hash.updateSync({ data: bytes });
  const data = hash.digestSync().data;
  let hex = '';
  for (let i = 0; i < data.length; i++) hex += data[i].toString(16).padStart(2, '0');
  return hex;
}

function freshStore(context: common.Context, options: preferences.Options): preferences.Preferences {
  preferences.removePreferencesFromCacheSync(context, options);
  return preferences.getPreferencesSync(context, options);
}

export function loadAnchor(context: common.Context): WifiAnchor | undefined {
  const value = freshStore(context, STORE).getSync('ap', '');
  if (typeof value !== 'string' || !/^[0-9a-f]{32}:[0-9a-f]{64}$/.test(value)) return undefined;
  const anchor = new WifiAnchor();
  anchor.salt = value.slice(0, 32);
  anchor.digest = value.slice(33);
  return anchor;
}

export function rememberAccessPoint(context: common.Context): string {
  const net = connection.getDefaultNetSync();
  const bearers = connection.getNetCapabilitiesSync(net).bearerTypes;
  const link = wifiManager.getLinkedInfoSync();
  if (net.netId <= 0 || bearers.length !== 1 || bearers[0] !== connection.NetBearType.BEARER_WIFI ||
    link.connState !== wifiManager.ConnState.CONNECTED || !validBssid(link.bssid)) {
    return 'Connect to the Wi-Fi you want to remember, then try again.';
  }
  const old = loadAnchor(context);
  if (old && fingerprint(old.salt, link.bssid) === old.digest) return 'This access point is already remembered.';
  const salt = util.generateRandomUUID().replace(/-/g, '').toLowerCase();
  const digest = fingerprint(salt, link.bssid);
  const check = wifiManager.getLinkedInfoSync();
  if (!/^[0-9a-f]{32}$/.test(salt) || digest.length !== 64 || check.connState !== wifiManager.ConnState.CONNECTED ||
    check.bssid !== link.bssid || connection.getDefaultNetSync().netId !== net.netId) return 'Wi-Fi changed. Please try again.';
  const db = freshStore(context, STORE);
  db.putSync('ap', salt + ':' + digest);
  db.flushSync();
  return 'Remembered this access point for automatic Wi-Fi help.';
}

export function forgetAccessPoint(context: common.Context): string {
  const db = freshStore(context, STORE);
  db.deleteSync('ap');
  db.flushSync();
  setDeclinedAccessPoint(context, '');
  return 'Forgot the access point for automatic Wi-Fi help.';
}

export function declinedAccessPoint(context: common.Context): string {
  const value = freshStore(context, DECLINE).getSync('ap', '');
  return typeof value === 'string' ? value : '';
}

export function setDeclinedAccessPoint(context: common.Context, digest: string): void {
  const db = freshStore(context, DECLINE);
  db.putSync('ap', digest);
  db.flushSync();
}

// getScanInfoList exposes only the OS's recent scan cache (up to 30 seconds).
// No active scan, SSID collection, MAC permission or AP list is persisted.
export function scannedAnchor(anchor: WifiAnchor): boolean {
  const scan = wifiManager.getScanInfoList();
  for (let i = 0; i < Math.min(scan.length, 64); i++) {
    if (fingerprint(anchor.salt, scan[i].bssid) === anchor.digest) return true;
  }
  return false;
}

export function connectedToAnchor(anchor: WifiAnchor, link: wifiManager.WifiLinkedInfo): boolean {
  return link.connState === wifiManager.ConnState.CONNECTED && fingerprint(anchor.salt, link.bssid) === anchor.digest;
}
