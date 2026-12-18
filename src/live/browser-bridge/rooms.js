// Shared by the extension popup and its worker. No access to other Bilibili pages.
function liveRoomId(input){
  try{
    const url=new URL(input);
    if(url.origin!=='https://live.bilibili.com'||url.username||url.password)return;
    const direct=url.pathname.match(/^\/(?:(?:blanc|h5|room)\/)?([1-9]\d{0,15})(?:\/|$)/i);
    if(direct)return direct[1];
    if(!/^\/(?:blackboard|activity|h5|room)(?:\/|$)/.test(url.pathname))return;
    for(const name of ['room_id','roomid','roomId','live_room_id']){
      const id=url.searchParams.get(name);
      if(/^[1-9]\d{0,15}$/.test(id))return id;
    }
  }catch{ /* No URL permission on this tab. */ }
}
