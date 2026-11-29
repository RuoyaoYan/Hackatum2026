export interface WarningDecision {
  version: number;
  kind: string;
  feature: string;
  incidentId: string;
  generation: number;
  mode: string;
  choices: readonly string[];
}

export interface WarningGuidance {
  message: string;
  firstLabel: string;
  // Optional; when absent the second choice keeps its default label.
  secondLabel?: string;
}

const labels: Map<string, string> = new Map([
  ['keepCall', 'Keep call'], ['endCall', 'End call'], ['openCallControls', 'Open call controls'],
  ['turnOnWifi', 'Open Wi-Fi settings'], ['useKnownWifi', 'Open Wi-Fi settings'],
  ['keepMobileData', 'Keep mobile data'], ['goHome', 'Go to Home'], ['keepGoing', 'Keep going'],
  ['verifySeparately', 'Verify separately'], ['dismiss', 'Dismiss'], ['callBack', 'Call back']
]);

const titles: Map<string, string> = new Map([
  ['outgoingCall', 'Did you mean to make this call?'], ['wifi', 'You usually use Wi-Fi here'],
  ['stuck', 'Would you like to go to Home?'], ['scam', 'Check this request before acting'],
  ['familyCallback', 'Did you mean to decline this family call?']
]);

const messages: Map<string, string> = new Map([
  ['outgoingCall', 'Keep the call or use your call controls.'],
  ['wifi', 'Open Wi-Fi settings to choose a network, or stay on mobile data.'],
  ['stuck', 'You can go to Home or stay on this screen.'],
  ['scam', 'Verify the request through a contact method you already trust.'],
  ['familyCallback', 'Open Phone to call back, or dismiss this warning.']
]);

export function cardTitle(feature: string): string { return titles.get(feature) ?? ''; }
export function cardMessage(feature: string): string { return messages.get(feature) ?? ''; }
export function choiceLabel(choice: string): string { return labels.get(choice) ?? ''; }
