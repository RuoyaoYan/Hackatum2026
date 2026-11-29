// Fixture only. Outcomes update the preview; no call service is invoked.
export class CallPreview {
  visible: boolean = false;
  answered: boolean = false;
  result: string = '';
  incident: number = 0;
  private deadline: number = -1;
  private controlsVisible: boolean = false;
  private hostReady: boolean = false;

  show(): void {
    this.incident++;
    this.visible = true;
    this.answered = false;
    this.controlsVisible = false;
    this.hostReady = false;
    this.deadline = -1;
    this.result = '';
  }

  readiness(id: number, controlsVisible: boolean, hostReady: boolean, now: number): void {
    if (!this.visible || id !== this.incident) return;
    this.controlsVisible = controlsVisible;
    this.hostReady = hostReady;
    if (controlsVisible && hostReady && this.deadline < 0) {
      this.deadline = now + 5000 + (this.answered ? 3000 : 0);
    } else if ((!controlsVisible || !hostReady) && this.deadline >= 0) {
      this.close(id, 'Warning closed.');
    }
  }

  answer(id: number): void {
    if (!this.visible || id !== this.incident || this.answered) return;
    this.answered = true;
    if (this.deadline >= 0) this.deadline += 3000;
  }

  remaining(now: number): number {
    return this.visible && this.deadline >= 0 ? Math.max(0, this.deadline - now) : -1;
  }

  expire(id: number, now: number): void {
    if (id === this.incident && this.remaining(now) === 0) {
      this.close(id, this.answered ? 'Simulated call remains connected.' : 'Simulated unanswered call ended.');
    }
  }

  choose(id: number, keep: boolean): void {
    if (this.controlsVisible && this.hostReady) {
      this.close(id, keep ? 'Simulated call kept.' : 'Simulated call ended by you.');
    }
  }

  close(id: number, result: string): void {
    if (!this.visible || id !== this.incident) return;
    this.visible = false;
    this.deadline = -1;
    this.result = result;
  }
}
