// Runs next to the sound of the microphone: gives it on in pieces of 50 ms, each with its loudness.
class Mic extends AudioWorkletProcessor {
  piece = new Int16Array(1200); at = 0; sum = 0;
  process([[sound]]) {
    for (const v of sound || []) {
      this.piece[this.at++] = Math.max(-1, Math.min(1, v)) * 32767; this.sum += v * v;
      if (this.at < this.piece.length) continue;
      this.port.postMessage({ piece: this.piece, level: Math.sqrt(this.sum / this.at) });
      this.piece = new Int16Array(1200); this.at = this.sum = 0;
    }
    return true;
  }
}
registerProcessor('mic', Mic);
