// 10 ms per block. Preserve L/R and send no audio to the output node.
class VeilPcm extends AudioWorkletProcessor {
  constructor(options){
    super();
    this.channels=options.processorOptions.channels;
    this.chunk=new Int16Array(480*this.channels);
    this.offset=0;
  }
  process(inputs) {
    const input=inputs[0];
    if(!input?.length)return true;
    for(let i=0;i<input[0].length;i++){
      for(let c=0;c<this.channels;c++){
        const sample=(input[c]||input[0])[i];
        this.chunk[this.offset++]=Math.max(-32768,Math.min(32767,Math.round(sample*32768)));
      }
      if(this.offset===this.chunk.length){
        this.port.postMessage(this.chunk);
        this.offset=0;
      }
    }
    return true;
  }
}
registerProcessor("veil-pcm",VeilPcm);
