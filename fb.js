/* 세종반 학업 관리: Firebase 연결.
   화면 코드는 그대로 두고, 저장(apiFetch)과 실시간 연결(ApiSocket)만 Firestore로 바꿔 준다. */
(function(){
'use strict';
var CONFIG={apiKey:"AIzaSyBxRJUdL9ZlDD49MbDZaCXhz6DbzWfGkVg",authDomain:"sejong-study.firebaseapp.com",projectId:"sejong-study",storageBucket:"sejong-study.firebasestorage.app",messagingSenderId:"273368563445",appId:"1:273368563445:web:32d269abff29bb77bacfbc"};
firebase.initializeApp(CONFIG);
var auth=firebase.auth(),db=firebase.firestore(),noop=function(){};
var ready=new Promise(function(res){var off=auth.onAuthStateChanged(function(u){off();res(u)})});
var pad=function(n){return String(n).padStart(2,'0')};
var ymd=function(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
var addDays=function(s,n){var a=s.split('-').map(Number);return ymd(new Date(a[0],a[1]-1,a[2]+n))};
var today=function(){return ymd(new Date())};
var clone=function(o){return JSON.parse(JSON.stringify(o))};
var rid=function(){var a=new Uint8Array(8);crypto.getRandomValues(a);return Array.prototype.map.call(a,function(b){return pad(b.toString(16))}).join('')};
function reply(code,obj){return Promise.resolve({ok:code<300,status:code,json:function(){return Promise.resolve(clone(obj||{}))}})}
function fail(e){
  if(e&&e.code==='permission-denied')return reply(401,{error:'다시 들어와 주세요.'});
  if(e&&e.code==='resource-exhausted')return reply(500,{error:'오늘 사용량 한도를 넘었습니다. 내일 다시 시도해 주세요.'});
  return reply(500,{error:'저장하지 못했습니다. 다시 입력해 주세요.'});
}
var okCode=function(c){return typeof c==='string'&&/^[A-Za-z0-9가-힣]{4,20}$/.test(c)};
function newCode(){var ch='ABCDEFGHJKMNPQRSTUVWXYZ23456789',a=new Uint8Array(6),s='';crypto.getRandomValues(a);for(var i=0;i<6;i++)s+=ch[a[i]%ch.length];return s}
function defaults(){
  var st=[];for(var i=1;i<=20;i++)st.push({id:'s'+pad(i),name:'학생 '+i,cls:'',goal:'',memo:''});
  return {title:'세종반 학업 관리',code:newCode(),students:st,subjects:['국어','수학','영어','한국사','통합사회','통합과학'],
    exams:[{id:'e1',name:'1학기 중간',type:'n'},{id:'e2',name:'1학기 기말',type:'n'},{id:'e3',name:'2학기 중간',type:'n'},{id:'e4',name:'2학기 기말',type:'n'}]};
}
function pubOf(c){return {title:c.title||'',subjects:c.subjects||[],students:(c.students||[]).map(function(s){return {id:s.id,name:s.name||'',goal:s.goal||''}})}}
function entryOf(d){d=d||{};return {tasks:Array.isArray(d.tasks)?d.tasks:[],mins:d.mins==null?null:d.mins,note:d.note||'',comment:d.comment||'',ok:!!d.ok}}
var A=db.collection('admin'),P=db.collection('pub'),J=db.collection('join'),LIVE=P.doc('live');
function daysOf(sid){return db.collection('stu').doc(sid).collection('days')}
function mineOf(sid){return db.collection('stu').doc(sid).collection('mine').doc('main')}
var me=null,cfgCache=null;
function member(){
  return ready.then(function(){var u=auth.currentUser;if(!u)return null;
    return db.collection('members').doc(u.uid).get().then(function(s){me=s.exists?s.data():null;return me})});
}
function adminUser(){return ready.then(function(){var u=auth.currentUser;return u&&!u.isAnonymous?u:null})}

function studentApi(m,url,b){
  var x;
  if(url==='/api/login/student'){
    var code=String(b.code||'').trim(),name=String(b.name||'').trim();
    if(!okCode(code))return reply(401,{error:'반 코드나 이름을 다시 확인해 주세요.'});
    return ready.then(function(){return auth.currentUser||auth.signInAnonymously().then(function(c){return c.user})}).then(function(u){
      return J.doc(code).get().then(function(s){
        var st=s.exists?(s.data().students||[]).filter(function(q){return String(q.name).trim()===name})[0]:null;
        if(!st)return reply(401,{error:'반 코드나 이름을 다시 확인해 주세요.'});
        me={code:code,sid:st.id};
        return db.collection('members').doc(u.uid).set(me).then(function(){return reply(200,{token:'stu'})});
      });
    }).catch(function(){return reply(401,{error:'들어가지 못했습니다. 잠시 뒤 다시 시도해 주세요.'})});
  }
  return member().then(function(mm){
    if(!mm)return reply(401,{error:'다시 입장해 주세요.'});
    var sid=mm.sid,t=today();
    if(url==='/api/student/me'&&m==='GET'){
      return Promise.all([J.doc(mm.code).get(),daysOf(sid).where('date','>=',addDays(t,-45)).get(),mineOf(sid).get(),P.doc('notices').get(),P.doc('calendar').get()]).then(function(r){
        var j=r[0].exists?r[0].data():null,st=j?(j.students||[]).filter(function(q){return q.id===sid})[0]:null;
        if(!st)return reply(401,{error:'다시 입장해 주세요.'});
        var days={};r[1].forEach(function(d){days[d.id]=entryOf(d.data())});
        var mine=r[2].exists?r[2].data():{};
        return reply(200,{sid:sid,name:st.name,goal:st.goal||'',title:j.title,subjects:j.subjects||[],days:days,today:t,editFrom:addDays(t,-2),editTo:addDays(t,7),
          notices:r[3].exists?r[3].data().list||[]:[],calendar:r[4].exists?r[4].data().events||[]:[],mine:{memo:mine.memo||'',months:mine.months||{},events:mine.events||[]}});
      });
    }
    if(url==='/api/student/mine'&&m==='PUT')
      return mineOf(sid).set({memo:String(b.memo||'').slice(0,20000),months:b.months||{},events:Array.isArray(b.events)?b.events.slice(0,200):[]}).then(function(){return reply(200,{ok:true})});
    if((x=url.match(/^\/api\/student\/day\/(\d{4}-\d{2}-\d{2})$/))&&m==='PUT'){
      if(x[1]<addDays(t,-2)||x[1]>addDays(t,7))return reply(400,{error:'이 날짜는 고칠 수 없습니다.'});
      return daysOf(sid).doc(x[1]).set({date:x[1],tasks:(Array.isArray(b.tasks)?b.tasks:[]).slice(0,40),mins:b.mins==null?null:b.mins,note:String(b.note||'').slice(0,300)},{merge:true})
        .then(function(){return reply(200,{ok:true})});
    }
    return reply(404,{error:'없는 주소입니다.'});
  }).catch(fail);
}

function adminApi(m,url,b){
  var x;
  if(url==='/api/login/admin'){
    var u0=auth.currentUser,p=u0&&!u0.isAnonymous?Promise.resolve():auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
    return p.then(function(){return A.doc('cfg').get()}).then(function(){return reply(200,{token:'admin'})},function(e){
      if(e&&e.code==='permission-denied'){auth.signOut().catch(noop);return reply(401,{error:'관리자로 등록된 구글 계정이 아닙니다.'})}
      return reply(401,{error:'들어가지 못했습니다. 팝업이 막혀 있지 않은지 확인해 주세요.'});
    });
  }
  return adminUser().then(function(u){
    if(!u)return reply(401,{error:'다시 로그인해 주세요.'});
    var t=today();
    if(url==='/api/admin/state'){
      return A.doc('cfg').get().then(function(s){
        if(s.exists){cfgCache=s.data();return}
        cfgCache=defaults();var w=db.batch();w.set(A.doc('cfg'),cfgCache);w.set(J.doc(cfgCache.code),pubOf(cfgCache));return w.commit();
      }).then(function(){
        var st=cfgCache.students||[],from=addDays(t,-14);
        return Promise.all([A.doc('grades').get(),P.doc('notices').get(),P.doc('calendar').get(),
          Promise.all(st.map(function(q){return daysOf(q.id).where('date','>=',from).get()})),Promise.all(st.map(function(q){return mineOf(q.id).get()}))]).then(function(r){
          var days={},plans={};
          r[3].forEach(function(snap,i){snap.forEach(function(d){(days[d.id]=days[d.id]||{date:d.id,entries:{}}).entries[st[i].id]=entryOf(d.data())})});
          r[4].forEach(function(d,i){if(d.exists)plans[st[i].id]=d.data().months||{}});
          return reply(200,{cfg:cfgCache,grades:r[0].exists?r[0].data().scores||{}:{},days:days,today:t,notices:r[1].exists?r[1].data().list||[]:[],calendar:r[2].exists?r[2].data().events||[]:[],plans:plans});
        });
      });
    }
    if(url==='/api/admin/cfg'&&m==='PUT'){
      var old=cfgCache||{},next=clone(b);next.code=okCode(String(b.code||'').trim())?String(b.code).trim():old.code;
      var w=db.batch();w.set(A.doc('cfg'),next);w.set(J.doc(next.code),pubOf(next));
      if(old.code&&old.code!==next.code)w.delete(J.doc(old.code));
      return w.commit().then(function(){cfgCache=next;return reply(200,{ok:true,code:next.code})});
    }
    if(url==='/api/admin/notices'&&m==='PUT')return P.doc('notices').set({list:b.list||[]}).then(function(){return reply(200,{ok:true})});
    if(url==='/api/admin/calendar'&&m==='PUT')return P.doc('calendar').set({events:b.events||[]}).then(function(){return reply(200,{ok:true})});
    if(url==='/api/admin/grade'&&m==='PUT'){
      var sc={};sc[b.sid]={};sc[b.sid][b.ex]={};sc[b.sid][b.ex][b.sub]={s:b.cell&&b.cell.s!=null?b.cell.s:null,g:b.cell&&b.cell.g!=null?b.cell.g:null};
      return A.doc('grades').set({scores:sc},{merge:true}).then(function(){return reply(200,{ok:true})});
    }
    if((x=url.match(/^\/api\/admin\/day\/(\d{4}-\d{2}-\d{2})$/))&&m==='GET'){
      var st2=(cfgCache&&cfgCache.students)||[];
      return Promise.all(st2.map(function(q){return daysOf(q.id).doc(x[1]).get()})).then(function(r){
        var day={date:x[1],entries:{}};r.forEach(function(d,i){if(d.exists)day.entries[st2[i].id]=entryOf(d.data())});return reply(200,{day:day});
      });
    }
    if((x=url.match(/^\/api\/admin\/day\/(\d{4}-\d{2}-\d{2})\/([^/]+)$/))&&m==='PUT'){
      var e=entryOf(b.entry);e.date=x[1];
      return daysOf(decodeURIComponent(x[2])).doc(x[1]).set(e).then(function(){return reply(200,{ok:true})});
    }
    return reply(404,{error:'없는 주소입니다.'});
  }).catch(fail);
}
window.apiFetch=function(url,opt){
  opt=opt||{};var m=opt.method||'GET',b={};try{b=opt.body?JSON.parse(opt.body):{}}catch(e){}
  return url.indexOf('/api/admin/')===0||url==='/api/login/admin'?adminApi(m,url,b):studentApi(m,url,b);
};
window.apiLogout=function(){var u=auth.currentUser;if(u&&!u.isAnonymous)auth.signOut().catch(noop)};

/* ---------- 실시간: 공지·학사력·플래너 알림, 화면 공유 신호, 링크 보내기 ---------- */
var socks=[];
function ApiSocket(){var s=this;s.readyState=0;s._offs=[];s._id=rid();s._sharing=false;socks.push(s);setTimeout(function(){if(s.readyState===0){s.readyState=1;if(s.onopen)s.onopen()}},0)}
ApiSocket.prototype._emit=function(o){if(this.readyState===1&&this.onmessage)this.onmessage({data:JSON.stringify(o)})};
ApiSocket.prototype._listen=function(q,fn){var s=this;s._offs.push(q.onSnapshot(fn,function(e){s._end(e&&e.code==='permission-denied'?4001:1011)}))};
ApiSocket.prototype._end=function(code){
  var s=this;if(s.readyState===3)return;s.readyState=3;
  s._offs.forEach(function(f){try{f()}catch(e){}});s._offs=[];clearInterval(s._timer);
  if(s._role==='student')db.collection('presence').doc(s._id).delete().catch(noop);
  if(s._role==='admin'&&s._cast)LIVE.set({cast:{on:false,from:null}},{merge:true}).catch(noop);
  setTimeout(function(){if(s.onclose)s.onclose({code:code||1000})},0);
};
ApiSocket.prototype.close=function(){this._end(1000)};
ApiSocket.prototype._beat=function(){
  var u=auth.currentUser;if(!u||this.readyState!==1||!me)return;
  db.collection('presence').doc(this._id).set({uid:u.uid,sid:me.sid,sharing:this._sharing,at:Date.now()}).catch(noop);
};
ApiSocket.prototype._signals=function(){
  var s=this;
  s._listen(db.collection('signals').where('to','==',s._id),function(snap){
    snap.docChanges().forEach(function(c){
      if(c.type!=='added')return;var d=c.doc.data(),data=null;try{data=JSON.parse(d.data)}catch(e){}
      c.doc.ref.delete().catch(noop);if(data)s._emit({t:'sig',from:d.from,data:data});
    });
  });
};
ApiSocket.prototype._startStudent=function(){
  var s=this,t0=Date.now(),last={};
  member().then(function(mm){
    if(!mm||s.readyState!==1)return s._end(4001);
    s._emit({t:'hello',id:s._id});
    s._listen(P.doc('notices'),function(d){if(d.exists)s._emit({t:'notices',list:d.data().list||[]})});
    s._listen(P.doc('calendar'),function(d){if(d.exists)s._emit({t:'calendar',events:d.data().events||[]})});
    s._listen(LIVE,function(d){
      var v=d.exists?d.data():{},c=v.cast||{},key=(c.on?'1':'0')+(c.from||'');
      if(key!==last.cast){last.cast=key;s._emit({t:'cast',on:!!c.on,from:c.on?c.from:null})}
      if(v.link&&v.link.at>t0&&v.link.at!==last.link){last.link=v.link.at;s._emit({t:'link',url:v.link.url,desc:v.link.desc||''})}
      if(v.stopAt&&v.stopAt>t0&&v.stopAt!==last.stop){last.stop=v.stopAt;s._emit({t:'stop'})}
    });
    s._listen(daysOf(mm.sid).where('date','>=',addDays(today(),-2)),function(snap){
      snap.docChanges().forEach(function(c){if(c.type!=='removed'&&!c.doc.metadata.hasPendingWrites)s._emit({t:'day',date:c.doc.id,entry:entryOf(c.doc.data())})});
    });
    s._signals();s._beat();s._timer=setInterval(function(){s._beat()},180000);
  }).catch(function(){s._end(4001)});
};
ApiSocket.prototype._startAdmin=function(){
  var s=this,pres=[];
  function push(){
    var names={};((cfgCache&&cfgCache.students)||[]).forEach(function(q){names[q.id]=q.name});
    s._emit({t:'peers',list:pres.filter(function(p){return Date.now()-p.at<8*60000}).map(function(p){return {id:p.id,sid:p.sid,name:names[p.sid]||'',sharing:!!p.sharing,at:p.at}})});
  }
  adminUser().then(function(u){
    if(!u||s.readyState!==1)return s._end(4001);
    s._emit({t:'hello',id:s._id});
    s._listen(db.collection('presence'),function(snap){pres=[];snap.forEach(function(d){var v=d.data();pres.push({id:d.id,sid:v.sid,sharing:v.sharing,at:v.at||Date.now()})});push()});
    s._timer=setInterval(push,60000);
    s._signals();
    var from=addDays(today(),-1);
    ((cfgCache&&cfgCache.students)||[]).forEach(function(q){
      s._listen(daysOf(q.id).where('date','>=',from),function(snap){
        snap.docChanges().forEach(function(c){if(c.type!=='removed'&&!c.doc.metadata.hasPendingWrites)s._emit({t:'day',date:c.doc.id,sid:q.id,entry:entryOf(c.doc.data())})});
      });
      s._listen(mineOf(q.id),function(d){if(d.exists&&!d.metadata.hasPendingWrites)s._emit({t:'plan',sid:q.id,months:d.data().months||{}})});
    });
  }).catch(function(){s._end(4001)});
};
ApiSocket.prototype.send=function(raw){
  var s=this,m;try{m=JSON.parse(raw)}catch(e){return}
  if(m.t==='auth'){s._role=m.token==='admin'?'admin':'student';if(s._role==='admin')s._startAdmin();else s._startStudent();return}
  if(m.t==='sig'){db.collection('signals').add({to:String(m.to),from:s._id,data:JSON.stringify(m.data),at:Date.now()}).catch(noop);return}
  if(s._role==='student'){if(m.t==='share'){s._sharing=!!m.on;s._beat()}return}
  if(m.t==='cast'){s._cast=!!m.on;LIVE.set({cast:{on:!!m.on,from:m.on?s._id:null}},{merge:true}).catch(noop)}
  else if(m.t==='link'&&/^https?:\/\//i.test(m.url||''))LIVE.set({link:{url:String(m.url).slice(0,500),desc:String(m.desc||'').slice(0,100),at:Date.now()}},{merge:true}).catch(noop);
  else if(m.t==='stop-all')LIVE.set({stopAt:Date.now()},{merge:true}).catch(noop);
};
window.ApiSocket=ApiSocket;
window.addEventListener('pagehide',function(){socks.forEach(function(s){if(s.readyState===1)s._end(1001)})});
})();
