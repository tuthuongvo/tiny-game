/** Bước thời gian cố định: gom thời gian khung hình và gọi update theo nhịp đều. */
export class FixedStepper {
  private acc = 0;

  constructor(
    readonly step = 1 / 60,
    private readonly maxFrame = 0.25,
  ) {}

  /** Trả về số bước đã chạy. */
  advance(frameDt: number, update: (dt: number) => void): number {
    this.acc += Math.min(Math.max(frameDt, 0), this.maxFrame);
    let n = 0;
    while (this.acc >= this.step) {
      update(this.step);
      this.acc -= this.step;
      n++;
    }
    return n;
  }

  reset(): void {
    this.acc = 0;
  }
}
