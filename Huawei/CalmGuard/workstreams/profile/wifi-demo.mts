// Run from the repository root:  node Huawei/CalmGuard/workstreams/profile/wifi-demo.mts
// Same observation, same place, same time band, three different owner histories.
import { CalmGuardModel } from './model.mts';
import { explain } from './explain.mts';
import { owners, wifiVisit } from './synthetic.mts';

export function wifiComparison() {
  const today = 10_000_000;
  const observation = wifiVisit('shared-visit', today); // cellular, Wi-Fi off, at the owner-saved place, morning
  const rows = [
    ['cold start (no history)', new CalmGuardModel()],
    ['Anna: usually turns Wi-Fi on here', owners.anna()],
    ['Ben: stays on mobile data, said "wrong" once', owners.ben()],
    ['Cara: used Wi-Fi 3x, then said "wrong" twice', owners.cara()],
  ] as const;
  return rows.map(([name, model]) => ({ name, evaluation: model.decide(observation) }));
}

if (import.meta.main) {
  console.log('One observation: on mobile data, Wi-Fi off, phone in use, at the owner-saved place, in the morning.\n');
  for (const { name, evaluation } of wifiComparison()) {
    console.log(name);
    for (const line of explain(evaluation)) console.log(line);
    console.log();
  }
}
