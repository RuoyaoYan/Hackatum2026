export interface WarningDecision {
  version: number;
  kind: string;
  feature: string;
  incidentId: string;
  generation: number;
  mode: string;
  choices: readonly string[];
  reasons?: readonly string[];
}

// Optional platform-provided advisory copy. It never changes the choice IDs.
export interface WarningGuidance {
  message: string;
  firstLabel: string;
  // Optional; when absent the second choice keeps its default label.
  secondLabel?: string;
}

// Labels shown for a decision; platform guidance may replace either label, never the choice IDs.
export function guidedLabels(choices: readonly string[], guidance?: WarningGuidance): string[] {
  return [guidance?.firstLabel ?? choiceLabel(choices[0] ?? ''), guidance?.secondLabel ?? choiceLabel(choices[1] ?? '')];
}

const labels: Map<string, string> = new Map([
  ['keepCall', 'Keep call'], ['endCall', 'End call'], ['openCallControls', 'Open call controls'],
  ['turnOnWifi', 'Open Wi-Fi settings'], ['useKnownWifi', 'Open Wi-Fi settings'],
  ['keepMobileData', 'Keep mobile data'], ['stayOffline', 'Stay offline'], ['goHome', 'Go to Home'], ['keepGoing', 'Keep going'],
  ['verifySeparately', 'Verify separately'], ['dismiss', 'Dismiss'], ['callBack', 'Call back']
]);

const titles: Map<string, string> = new Map([
  ['outgoingCall', 'Did you mean to make this call?'], ['wifi', 'You usually use Wi-Fi here'],
  ['stuck', 'Would you like to go to Home?'], ['scam', 'Check this request before acting'],
  ['familyCallback', 'This may have been an accidental decline.']
]);

const messages: Map<string, string> = new Map([
  ['outgoingCall', 'Keep the call or use your call controls.'],
  ['wifi', 'Open Wi-Fi settings to choose a network, or stay on mobile data.'],
  ['stuck', 'You can go to Home or stay on this screen.'],
  ['scam', 'Verify the request through a contact method you already trust.'],
  ['familyCallback', 'Open Phone to call back, or dismiss this warning.']
]);

export function cardTitle(feature: string, reasons?: readonly string[]): string {
  if (feature === 'wifi' && reasons?.includes('familiarWifiWhileOffline')) return 'Connect to your familiar Wi-Fi?';
  if (feature === 'familyCallback' && reasons?.includes('missedFamilyCall')) return 'You missed a call from your selected family contact.';
  return titles.get(feature) ?? '';
}
export function cardMessage(feature: string): string { return messages.get(feature) ?? ''; }
export function choiceLabel(choice: string): string { return labels.get(choice) ?? ''; }

// V6 emphasis. The suggested choice is easier to find; both choices stay equally available.
const suggested: Map<string, string> = new Map([
  ['outgoingCall', 'endCall|openCallControls'], ['wifi', 'turnOnWifi|useKnownWifi'], ['stuck', 'goHome'],
  ['scam', 'verifySeparately'], ['familyCallback', 'callBack']
]);

const tones: Map<string, string> = new Map([
  ['callBack', 'green'], ['keepCall', 'green'], ['endCall', 'red'], ['verifySeparately', 'red'],
  ['turnOnWifi', 'blue'], ['useKnownWifi', 'blue'], ['goHome', 'blue'], ['openCallControls', 'blue']
]);

// Index of the suggested choice, or -1 when neither choice should be emphasized.
export function suggestedIndex(feature: string, choices: readonly string[]): number {
  const ids = (suggested.get(feature) ?? '').split('|');
  for (let i = 0; i < choices.length; i++) {
    if (ids.indexOf(choices[i]) >= 0) return i;
  }
  return -1;
}
// 'blue', 'red', 'green' or 'secondary' (light gray with dark text).
export function choiceTone(choice: string): string { return tones.get(choice) ?? 'secondary'; }
