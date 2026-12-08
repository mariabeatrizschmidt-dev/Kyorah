class AuvrenPcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.phase = 0;
    this.samples = [];
    this.readIndex = 0;
  }

  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (!input) return true;

    const ratio = 16000 / sampleRate;
    for (let index = 0; index < input.length; index += 1) {
      this.phase += ratio;
      while (this.phase >= 1) {
        this.phase -= 1;
        this.samples.push(Math.max(-1, Math.min(1, input[index])));
      }
    }

    while (this.samples.length - this.readIndex >= 320) {
      const pcm = new ArrayBuffer(640);
      const view = new DataView(pcm);
      let energy = 0;
      for (let index = 0; index < 320; index += 1) {
        const sample = this.samples[this.readIndex + index];
        view.setInt16(index * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
        energy += sample * sample;
      }
      this.readIndex += 320;
      this.port.postMessage(
        { pcm, level: Math.sqrt(energy / 320) },
        [pcm],
      );
    }
    if (this.readIndex > 640) {
      this.samples = this.samples.slice(this.readIndex);
      this.readIndex = 0;
    }

    return true;
  }
}

registerProcessor("auvren-pcm-processor", AuvrenPcmProcessor);
