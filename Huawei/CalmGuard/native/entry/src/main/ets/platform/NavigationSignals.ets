import systemDateTime from '@ohos.systemDateTime';
import { enabled } from './ProtectionState';

class Visit {
  route: string;
  time: number;
  constructor(route: string, time: number) { this.route = route; this.time = time; }
}

export class NavigationSignals {
  private pages: Visit[] = [];
  private backs: number[] = [];
  private lastPrompt: number = -300000;

  open(route: string): void {
    if (!enabled('stuck')) return;
    const now = systemDateTime.getUptime(systemDateTime.TimeType.STARTUP);
    const previous = this.pages[this.pages.length - 1];
    if (previous && previous.route === route) return;
    this.pages.push(new Visit(route, now));
    if (this.pages.length > 5) this.pages.shift();
  }

  back(): void {
    if (!enabled('stuck')) return;
    const now = systemDateTime.getUptime(systemDateTime.TimeType.STARTUP);
    if (this.backs.length && now - this.backs[this.backs.length - 1] < 350) return;
    this.backs.push(now);
    if (this.backs.length > 2) this.backs.shift();
  }

  // Only distinct app page lifecycle events and actual Back gestures enter this episode.
  takeLoop(): boolean {
    const now = systemDateTime.getUptime(systemDateTime.TimeType.STARTUP);
    if (!enabled('stuck') || now - this.lastPrompt < 300000 || this.backs.length !== 2 ||
      now - this.backs[0] > 30000 || this.pages.length !== 5 || now - this.pages[0].time > 30000) return false;
    const p = this.pages;
    if (p[0].route !== p[2].route || p[2].route !== p[4].route || p[1].route !== p[3].route) return false;
    this.lastPrompt = now;
    this.reset();
    return true;
  }

  reset(): void { this.pages = []; this.backs = []; }
}

export const navigationSignals = new NavigationSignals();
