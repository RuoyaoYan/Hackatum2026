import { common, Want } from '@kit.AbilityKit';
import deviceInfo from '@ohos.deviceInfo';
import systemDateTime from '@ohos.systemDateTime';
import { DecisionV1, ObservationV1 } from '../integrated/CalmGuardModel';
import { ownerDecision } from './OwnerModel';
import { readableLetters, MIN_LETTERS } from '../integrated/ScamCheck';
import { enabled, generation } from './ProtectionState';
import { scamTextCues } from './IvonnetGate';

export const TEXT_LIMIT = 4096;
const SEND_TEXT = 'ohos.want.action.sendData';
let pendingText = '';
let offered = false;
let serial = 0;
let wipePage: (() => void) | undefined;
let receiveOffer: ((offer: TextOffer) => void) | undefined;

// Only one explicitly shared, bounded plain-text item may wait for the consent page.
// Never put raw text in AppStorage, route parameters, diagnostics or persistent storage.
export function offerSharedText(want: Want): boolean {
  if (want.action !== SEND_TEXT || want.type !== 'text/plain') return false;
  clearSharedText();
  if (!enabled('scam')) return true;
  offered = true;
  const extras = want.parameters;
  if (!extras) return true;
  for (const key of ['text', 'shareText', 'ohos.extra.param.key.shareAbstract']) {
    const item = extras[key];
    if (typeof item === 'string' && item.length > 0 && item.length <= TEXT_LIMIT) {
      pendingText = item;
      break;
    }
  }
  return true;
}

export class TextOffer {
  text: string = '';
  shared: boolean = false;
}

export function takeSharedText(): TextOffer {
  const offer = new TextOffer();
  if (enabled('scam')) {
    offer.text = pendingText;
    offer.shared = offered;
  }
  pendingText = '';
  offered = false;
  return offer;
}

export function attachTextPage(wipe: () => void, receive: (offer: TextOffer) => void): void {
  wipePage = wipe;
  receiveOffer = receive;
}

// An already visible check page can take a new share without being recreated.
export function deliverSharedText(): boolean {
  const receive = receiveOffer;
  if (!receive) return false;
  const offer = takeSharedText();
  if (offer.shared) receive(offer);
  return true;
}

export function detachTextPage(wipe: () => void): void {
  if (wipePage === wipe) {
    wipePage = undefined;
    receiveOffer = undefined;
  }
}

export function clearSharedText(): void {
  pendingText = '';
  offered = false;
  if (wipePage) wipePage();
}

// The shared #23 extractor passes three cue categories to the model. No matched text is retained.
export async function checkManualText(context: common.Context, text: string,
    pageCurrent: () => boolean): Promise<DecisionV1 | null> {
  const consent = generation('scam');
  const current = (): boolean => pageCurrent() && enabled('scam') && generation('scam') === consent;
  if (!current() || text.length > TEXT_LIMIT || readableLetters(text) < MIN_LETTERS) return null;
  const observation = new ObservationV1();
  observation.feature = 'scam';
  observation.incidentId = 'text-' + (++serial);
  observation.generation = consent;
  observation.atMs = systemDateTime.getUptime(systemDateTime.TimeType.STARTUP);
  observation.target = deviceInfo.productModel === 'ADY-AL00' ? 'pura70' : 'oniro';
  observation.origin = 'native';
  observation.facts['method'] = 'text';
  const pending = scamTextCues(context, text, current);
  text = '';
  const cues = await pending;
  if (!current()) return null;
  observation.facts['urgency'] = cues.urgency;
  observation.facts['credentialRequest'] = cues.credentialRequest;
  observation.facts['unusualPayment'] = cues.unusualPayment;
  observation.facts['nativeWarning'] = 'unknown';
  return ownerDecision(observation);
}
