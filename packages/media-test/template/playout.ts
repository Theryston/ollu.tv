// A room heartbeat only proves that the template is alive. Each player
// must independently advance media time and, for audio, receive new RTP.
export class Playout {
  private last = -Infinity;
  private position = -1;
  private packets = 0;
  private advances = 0;
  private readonly warmup: number;

  constructor(warmup: number) {
    this.warmup = warmup;
  }

  advance(now: number, position: number, packets?: number) {
    if (position <= this.position || (packets !== undefined && packets <= this.packets)) return;
    if (now - this.last >= 1_000) this.advances = 0;
    this.last = now;
    this.position = position;
    if (packets !== undefined) this.packets = packets;
    this.advances++;
  }

  ready(now: number) {
    return this.advances >= this.warmup && now - this.last < 1_000;
  }
}
