export type Flag = 'yes' | 'no' | 'unknown';
export type Transport = 'cellular' | 'wifi' | 'unknown';

export function timeBand(hour: number): number {
  if (hour >= 6 && hour < 12) return 0;
  if (hour >= 12 && hour < 18) return 1;
  if (hour >= 18 && hour < 22) return 2;
  return 3;
}

export class WifiVisits {
  counts: number[] = [0, 0, 0, 0];
  saved: boolean = false;
  counted: boolean = false;
  declined: boolean = false;

  hasPlace(): boolean {
    return this.saved;
  }

  record(transport: Transport, radio: Flag, band: number): string {
    if (transport !== 'wifi' || radio !== 'yes') return 'Connect to Wi-Fi at your chosen place, then save this visit.';
    if (this.counted) return 'This visit was already saved. After you leave, confirm your departure on mobile data.';
    this.counts[band] = Math.min(8, this.counts[band] + 1);
    this.counted = true;
    this.saved = true;
    return 'Saved your Wi-Fi visit. Confirmed visits in this time band: ' + this.counts[band] + '.';
  }

  leave(transport: Transport): string {
    if (!this.hasPlace()) return 'Save a Wi-Fi visit at your chosen place first.';
    if (transport !== 'cellular') return 'Confirm your departure when mobile data is the active connection.';
    this.counted = false;
    this.declined = false;
    return 'Visit ended. Save your next visit when you return and connect to Wi-Fi.';
  }

  encode(): number[] {
    return this.counts.concat([this.counted ? 1 : 0, this.declined ? 1 : 0]);
  }

  static decode(values: number[]): WifiVisits {
    if (values.length !== 6 || !values.every((n: number) => Number.isInteger(n) && n >= 0 && n <= 8) ||
        values[4] > 1 || values[5] > 1) throw new Error('Unreadable saved place.');
    const visits = new WifiVisits();
    visits.counts = values.slice(0, 4);
    visits.saved = visits.counts.some((count: number) => count > 0);
    visits.counted = values[4] === 1;
    visits.declined = values[5] === 1;
    return visits;
  }
}
