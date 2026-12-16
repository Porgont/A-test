// Manual timing is shared by the browser draft and both service modes.
import {clamp,cleanTrack,safeText,progress} from './core.mjs';
export class Playback {
  constructor(emit){
    this.emit=emit;this.mode='manual';this.status='未载入歌曲';
    this.track=null;this.serial=0;this.lookup=true;
  }
  view(){
    const track=this.track;
    return {mode:this.mode,status:this.status,lookup:this.lookup,
      track:track?{...track,sampleTime:undefined,samplePos:undefined}:null};
  }
  update(status){if(status!==undefined)this.status=status;this.emit(this.view())}
  stop(){this.serial++}
  clear(){
    this.stop();this.track=null;this.mode='manual';this.update('未载入歌曲');
  }
  manual(track){
    const clean=cleanTrack(track);
    if(!clean.title)throw new Error('请先输入歌名');
    this.stop();this.mode='manual';
    clean.position=Math.min(clean.position,clean.duration||86400);
    this.track=clean;
    this.update('手动计时');
  }
  control(op,value){
    const t=this.track;
    if(!t)throw new Error('请先载入歌曲');
    const pos=progress(t);
    if(op==='lyrics'){
      t.lyrics=safeText(value,60000);
      this.serial++; // prevent a late search result from overriding a custom LRC
      this.update(t.lyrics?'已载入自定义歌词':'已清空歌词');
      return;
    }
    if(!['seek','pause','play','reset'].includes(op))throw new Error('未知计时操作');
    if(this.mode!=='manual'){
      if(t.timing==='smtc'&&op!=='reset')throw new Error('进度由系统同步，请用播放器控制或切换手动计时');
      if(op==='reset'||op==='pause'||op==='play'){
        this.stop();this.mode='manual'; t.timing='timer';t.rate=1;
      }
    }
    t.stamp=Date.now();
    t.position=op==='seek'?clamp(+value||0,0,t.duration||86400):op==='reset'?0:pos;
    if(op==='pause')t.playing=false;
    if(op==='play'){
      if(t.duration&&pos>=t.duration)t.position=0;
      t.playing=true;
    }
    this.update(this.mode==='manual'?'手动计时':'计时器已校准');
  }
}
