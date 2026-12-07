// Falling petals, rain or snow over the stage, drawn on one 2D canvas.
const KINDS = {
  petals: { count: 46, speed: [40, 90], size: [10, 18], drift: 60 },
  snow: { count: 120, speed: [30, 80], size: [3, 8], drift: 30 },
  rain: { count: 260, speed: [1300, 1800], size: [18, 34], drift: 0 },
};

export class Weather {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.kind = "";
    this.bits = [];
    this.last = 0;
    this.frame = (now) => this.draw(now);
  }

  set(kind, amount = 1) {
    if (!KINDS[kind]) kind = "";
    if (kind === this.kind && this.amount === amount) return;
    this.kind = kind;
    this.amount = amount;
    const spec = KINDS[kind];
    this.bits = spec ? Array.from({ length: Math.round(spec.count * amount) }, () => this.spawn(spec, true)) : [];
    if (!kind) this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    else if (!this.running) {
      this.running = true;
      this.last = performance.now();
      requestAnimationFrame(this.frame);
    }
  }

  spawn(spec, anywhere) {
    const r = (a, b) => a + Math.random() * (b - a);
    return {
      x: r(-50, this.canvas.width + 50),
      y: anywhere ? r(-this.canvas.height, this.canvas.height) : r(-120, -10),
      v: r(...spec.speed),
      s: r(...spec.size),
      a: r(0, Math.PI * 2),
      spin: r(-2, 2),
      phase: r(0, Math.PI * 2),
    };
  }

  draw(now) {
    if (!this.kind) {
      this.running = false;
      return;
    }
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const { ctx, canvas } = this;
    const spec = KINDS[this.kind];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const b of this.bits) {
      b.y += b.v * dt;
      b.phase += dt;
      b.x += Math.sin(b.phase) * spec.drift * dt + (this.kind === "rain" ? -b.v * 0.18 * dt : 0);
      b.a += b.spin * dt;
      if (b.y > canvas.height + 40) Object.assign(b, this.spawn(spec, false));
      if (this.kind === "petals") {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.a);
        ctx.scale(1, 0.55 + 0.45 * Math.sin(b.phase * 2));
        ctx.fillStyle = "rgba(255, 196, 214, 0.9)";
        ctx.beginPath();
        ctx.ellipse(0, 0, b.s, b.s * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (this.kind === "snow") {
        ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.s / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = "rgba(200, 220, 255, 0.45)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - b.s * 0.18, b.y + b.s);
        ctx.stroke();
      }
    }
    requestAnimationFrame(this.frame);
  }
}
