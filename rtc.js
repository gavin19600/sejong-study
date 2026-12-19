/* 화면 공유 연결(WebRTC). send(to, data)로 신호를 주고받는다. ch: 'up' 학생→교사, 'down' 교사→학생
   신호 횟수를 줄이려고 연결 후보를 모두 모은 뒤 제안/응답을 한 번씩만 보낸다. */
function createRtc(send){
  var CFG={iceServers:[{urls:'stun:stun.l.google.com:19302'}]},streams={},pub={},view={},noop=function(){};
  function close(map,key){var pc=map[key];if(pc){delete map[key];try{pc.close()}catch(e){}}}
  function gathered(pc){
    return new Promise(function(res){
      if(pc.iceGatheringState==='complete')return res();
      var t=setTimeout(done,2500);
      function done(){clearTimeout(t);pc.removeEventListener('icegatheringstatechange',chk);res()}
      function chk(){if(pc.iceGatheringState==='complete')done()}
      pc.addEventListener('icegatheringstatechange',chk);
    });
  }
  function desc(pc){var d=pc.localDescription;return {type:d.type,sdp:d.sdp}}
  var api={
    maxBitrate:500000,
    onstream:noop,
    publish:function(ch,s){streams[ch]=s},
    unpublish:function(ch){delete streams[ch];Object.keys(pub).forEach(function(k){if(k.indexOf(ch+'|')===0){send(k.slice(ch.length+1),{k:'bye',ch:ch});close(pub,k)}})},
    want:function(ch,peer){send(peer,{k:'want',ch:ch})},
    unwant:function(ch,peer){send(peer,{k:'unwant',ch:ch});close(view,ch+'|'+peer)},
    reset:function(){Object.keys(pub).forEach(function(k){close(pub,k)});Object.keys(view).forEach(function(k){close(view,k)})},
    handle:function(from,d){
      if(!d||typeof d.ch!=='string')return;
      var key=d.ch+'|'+from,pc;
      if(d.k==='want'){
        var s=streams[d.ch];if(!s)return;
        close(pub,key);pc=pub[key]=new RTCPeerConnection(CFG);
        s.getTracks().forEach(function(t){pc.addTrack(t,s)});
        pc.createOffer().then(function(o){return pc.setLocalDescription(o)}).then(function(){
          pc.getSenders().forEach(function(sd){
            if(!sd.track||sd.track.kind!=='video')return;
            var p=sd.getParameters();if(!p.encodings||!p.encodings.length)p.encodings=[{}];
            p.encodings[0].maxBitrate=api.maxBitrate;sd.setParameters(p).catch(noop);
          });
          return gathered(pc);
        }).then(function(){if(pub[key]===pc)send(from,{k:'offer',ch:d.ch,sdp:desc(pc)})}).catch(noop);
      }else if(d.k==='unwant')close(pub,key);
      else if(d.k==='offer'){
        close(view,key);pc=view[key]=new RTCPeerConnection(CFG);
        pc.ontrack=function(e){if(view[key]===pc)api.onstream(d.ch,from,e.streams[0])};
        pc.onconnectionstatechange=function(){if(pc.connectionState==='failed'&&view[key]===pc)api.onstream(d.ch,from,null)};
        pc.setRemoteDescription(d.sdp).then(function(){return pc.createAnswer()}).then(function(a){return pc.setLocalDescription(a)})
          .then(function(){return gathered(pc)}).then(function(){if(view[key]===pc)send(from,{k:'answer',ch:d.ch,sdp:desc(pc)})}).catch(noop);
      }else if(d.k==='answer'){pc=pub[key];if(pc)pc.setRemoteDescription(d.sdp).catch(noop)}
      else if(d.k==='bye'){close(view,key);api.onstream(d.ch,from,null)}
    }
  };
  return api;
}
