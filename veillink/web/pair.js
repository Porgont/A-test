// The first exchange negotiates ONLY an ordered WebRTC data channel. Camera
// and microphone capabilities are negotiated later, on that channel. No STUN,
// TURN, accounts, pairing server, third-party scripts or SDP in query strings.
const iceChars = /^[a-zA-Z0-9+/]{4,256}$/;
const bad = () => { throw Error("配对信息不完整。请复制整段文字或重新扫码。"); };
const b64 = s => btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
function un64(s) {
  if (!/^[a-zA-Z0-9_-]+$/.test(s)) bad();
  try { return atob(s.replace(/-/g,"+").replace(/_/g,"/")); } catch { bad(); }
}
function localAddress(host) {
  // WebKit and Chromium normally conceal the interface behind an mDNS name.
  if (/^[a-z0-9][-a-z0-9]{0,62}\.local$/i.test(host)) return true;
  if (/^(?:f[cd][a-f\d]{2}|fe[89ab][a-f\d]):[a-f\d:]+$/i.test(host)) {
    try { return !!new URL("http://[" + host + "]/").hostname; } catch { return false; }
  }
  const parts=host.split(".");
  if (parts.length!==4 || !parts.every(x=>/^(0|[1-9]\d{0,2})$/.test(x) && +x<=255)) return false;
  const [a,b]=parts.map(Number);
  return a===10 || (a===172 && b>=16 && b<=31) || (a===192 && b===168) || (a===169 && b===254);
}
function candidate(line) {
  const m=/^a=candidate:\S+ 1 udp (\d+) (\S+) (\d+) typ host(?: |$)/i.exec(line);
  if (!m || !localAddress(m[2]) || +m[3]<1024 || +m[3]>65535) return null;
  return [m[2],+m[3],+m[1]];
}
const field=(sdp,key)=>sdp.split(/\r?\n/).find(l=>l.startsWith("a="+key+":"))?.slice(key.length+3) || "";
const fingerprint=sdp=>field(sdp,"fingerprint").toUpperCase();
export function newId() { return b64(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12)))); }

export function pack(desc,id,lanIP="") {
  const sdp=desc.sdp;
  const fp=fingerprint(sdp);
  if (!/^SHA-256 ([A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(fp)) bad();
  const bytes=fp.slice(8).split(":").map(x=>parseInt(x,16));
  let endpoints=sdp.split(/\r?\n/).map(candidate).filter(Boolean).sort((a,b)=>b[2]-a[2]).slice(0,12);
  if(lanIP && desc.type==="offer"){
    if(!/^[0-9.]{7,15}$/.test(lanIP) || !localAddress(lanIP) || lanIP.endsWith(".255"))
      throw Error("请填入本机的内网 IPv4 地址，不含端口。也可以清空后自动连接。");
    // mDNS can be unavailable across Wi-Fi and Ethernet. Retain only the
    // receiver's own ICE ports and supplement masked entries with its LAN IP.
    if(!endpoints.some(([address])=>address===lanIP)){
      const masked=endpoints.filter(([address])=>address.toLowerCase().endsWith(".local"));
      const local=masked.slice(0,6).map(([,port,priority])=>[lanIP,port,priority]);
      endpoints=local.concat(endpoints).slice(0,12);
    }
  }
  // Some mobile browsers mask all sender addresses before camera consent.
  // An answerer can still initiate connectivity checks against the offer.
  if (!endpoints.length && desc.type==="offer") throw Error("浏览器没有提供局域网地址。请允许本地网络访问，检查 Wi-Fi 和 VPN，或换用 Chrome、Edge 或 Safari。");
  const data=[id, field(sdp,"mid"), field(sdp,"ice-ufrag"),field(sdp,"ice-pwd"),
    b64(String.fromCharCode(...bytes)),field(sdp,"setup"),+field(sdp,"sctp-port"),endpoints];
  const kind=desc.type==="offer"?"I":"R";
  const token="VLW1."+kind+"."+b64(JSON.stringify(data));
  unpack(token,kind,id);
  return token;
}

export function unpack(input,kind,id) {
  let token=input.trim();
  if (token.length>4096) bad();
  if (/^https?:\/\//i.test(token)) token=token.slice(token.indexOf("#")+1);
  const m=/^VLW1\.([IR])\.([a-zA-Z0-9_-]+)$/.exec(token);
  if (!m) bad();
  if (m[1]!==kind) throw Error(kind==="I"?"这里需要接收端生成的邀请。":"这是邀请。请粘贴发送端生成的回执。");
  let fields;
  try { fields=JSON.parse(un64(m[2])); } catch { bad(); }
  if (!Array.isArray(fields) || fields.length!==8) bad();
  const [sid,mid,ufrag,pwd,hash,setup,port,endpoints]=fields;
  if (![sid,mid,ufrag,pwd,hash,setup].every(x=>typeof x==="string") ||
      !/^[\w-]{16}$/.test(sid) || !/^[a-z0-9_-]{1,20}$/i.test(mid) || !iceChars.test(ufrag) ||
      !iceChars.test(pwd) || pwd.length<22 || hash.length!==43 || un64(hash).length!==32 ||
      !(kind==="I"?setup==="actpass":["active","passive"].includes(setup)) ||
      !Number.isInteger(port) || port<1 || port>65535 ||
      !Array.isArray(endpoints) || (kind==="I" && !endpoints.length) || endpoints.length>12) bad();
  if (id && sid!==id) throw Error("回执与当前邀请不匹配。请用发送端重新扫描这次的邀请。");
  const fp=Array.from(un64(hash),c=>c.charCodeAt(0).toString(16).padStart(2,"0")).join(":").toUpperCase();
  // Rebuild a small, strictly validated, single-m-line SDP. No untrusted SDP
  // text is passed from a QR code or the clipboard to the browser's parser.
  const lines=["v=0","o=- 1 2 IN IP4 127.0.0.1","s=-","t=0 0","a=group:BUNDLE "+mid,
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel","c=IN IP4 0.0.0.0",
    "a=mid:"+mid,"a=ice-ufrag:"+ufrag,"a=ice-pwd:"+pwd,"a=fingerprint:sha-256 "+fp,
    "a=setup:"+setup,"a=sctp-port:"+port,"a=max-message-size:65536"];
  for (const [i,ep] of endpoints.entries()) {
    if (!Array.isArray(ep) || ep.length!==3) bad();
    const [host,p,priority]=ep;
    if (typeof host!=="string" || !localAddress(host) || !Number.isInteger(p) || p<1024 || p>65535 ||
        !Number.isInteger(priority) || priority<1 || priority>2147483647) bad();
    lines.push("a=candidate:"+(i+1)+" 1 udp "+priority+" "+host+" "+p+" typ host");
  }
  if(endpoints.length)lines.push("a=end-of-candidates");
  lines.push("");
  return {id:sid,description:{type:kind==="I"?"offer":"answer",sdp:lines.join("\r\n")}};
}

export async function gather(pc,desc) {
  await pc.setLocalDescription(desc);
  if (pc.iceGatheringState!=="complete") await new Promise(resolve=>{
    const finish=()=>{
      clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange",change);
      resolve();
    };
    const change=()=> { if (pc.iceGatheringState==="complete" || pc.signalingState==="closed") finish(); };
    const timer=setTimeout(finish,4500);
    pc.addEventListener("icegatheringstatechange",change);
    change();
  });
  if (!pc.localDescription || pc.signalingState==="closed") throw Error("连接已取消");
  return pc.localDescription;
}

// The existing ICE/DTLS transport is reused for media. Retain only local UDP
// host candidates. A remote message must never change the paired fingerprint.
export function mediaSDP(sdp,old) {
  if (typeof sdp!=="string" || !sdp.length || sdp.length>60000) bad();
  const expected=fingerprint(old);
  const lines=sdp.split(/\r?\n/);
  if (!expected || fingerprint(sdp)!==expected ||
      lines.some(l=>/^a=fingerprint:/i.test(l) && l.slice(14).toUpperCase()!==expected)) bad();
  return lines.filter(l=>!/^a=candidate:/i.test(l) || candidate(l)).join("\r\n");
}

export async function checkCode(pc) {
  const fps=[fingerprint(pc.localDescription.sdp),fingerprint(pc.remoteDescription.sdp)].sort().join("\n");
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(fps));
  return Array.from(new Uint8Array(bytes,0,4),x=>x.toString(16).padStart(2,"0")).join("").toUpperCase().replace(/^(.{4})/,"$1 ");
}

export function stereoSDP(sdp) {
  const pt=/^a=rtpmap:(\d+) opus\/48000\/2/im.exec(sdp)?.[1];
  if (!pt) return sdp;
  const key="a=fmtp:"+pt+" ";
  const lines=sdp.split("\r\n");
  let i=lines.findIndex(l=>l.startsWith(key));
  if (i<0) {
    i=lines.findIndex(l=>l.startsWith("a=rtpmap:"+pt+" "))+1;
    lines.splice(i,0,key);
  }
  const params=lines[i].slice(key.length).split(";").filter(x=>x && !/^\s*(?:sprop-)?stereo=/i.test(x));
  lines[i]=key+params.concat("stereo=1","sprop-stereo=1").join(";");
  return lines.join("\r\n");
}
