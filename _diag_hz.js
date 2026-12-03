// 诊断真横屏：探测 canvas 尺寸/fitScale/sx-w/画面元素层级
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9422;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:8922/index.html?nosw=1&kiosk=hz01';
const M={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.json':'application/json','.woff2':'font/woff2','.wav':'audio/wav'};
const SRV=http.createServer((q,r)=>{try{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(DIR,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}r.writeHead(200,{'Content-Type':M[path.extname(f)]||'application/octet-stream','Accept-Ranges':'bytes','Cache-Control':'no-store','Cache-Control':'no-store'});fs.createReadStream(f).pipe(r);}catch(e){r.writeHead(500);r.end();}});
SRV.listen(8922,'127.0.0.1');
const gj=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d));}catch(e){rej(e);}});}).on('error',rej);});
(async()=>{
  const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--no-proxy-server','--mute-audio',
    '--remote-debugging-port='+PORT,'--user-data-dir='+path.join(DIR,'cdp_hzdiag'),
    '--window-size=1920,1080','--autoplay-policy=no-user-gesture-required',URL],{stdio:'ignore'});
  setTimeout(()=>{ch.kill();try{SRV.close();}catch(e){}process.exit(2);},90000);
  let ws,send,ev;
  for(let i=0;i<120;i++){try{const t=await gj('/json');const pg=t.find(x=>x.type==='page'&&x.url.indexOf('8922')>=0);
    if(pg){ws=new WebSocket(pg.webSocketDebuggerUrl);let id=0;const pd=new Map();
      ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);}});
      await new Promise(r=>ws.on('open',r));
      send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));});
      ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true});if(r.result&&r.result.exceptionDetails)return 'EXC:'+((r.result.exceptionDetails.exception||{}).description||'');return r.result&&r.result.result?r.result.result.value:null;};
      break;}}catch(e){}await new Promise(r=>setTimeout(r,300));}
  if(!ws){console.log('NO PAGE');ch.kill();process.exit(1);}
  await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await new Promise(r=>setTimeout(r,9000));
  await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='hzdiag';window.__kioskAfterQrClosed(0);return 1;})()`);
  await new Promise(r=>setTimeout(r,3500));
  await ev(`(function(){document.getElementById('d3Frame').contentWindow.document.getElementById('cardL').click();return 1;})()`);
  await new Promise(r=>setTimeout(r,4500));
  // 探测内层游戏 iframe（d3Frame 里的 gameFrame → index.html）
  const probe=await ev(`(function(){
    var D3=document.getElementById('d3Frame').contentWindow;
    var G=D3.document.getElementById('gameFrame').contentWindow;
    var gdoc=G.document, c=gdoc.getElementById('gameCanvas');
    var cs=c?G.getComputedStyle(c):null, r=c?c.getBoundingClientRect():null;
    return JSON.stringify({
      outer:{w:innerWidth,h:innerHeight},
      d3:{w:D3.innerWidth,h:D3.innerHeight},
      game:{w:G.innerWidth,h:G.innerHeight},
      canvas:c?{attrW:c.width,attrH:c.height,cssW:cs.width,cssH:cs.height,rectW:Math.round(r.width),rectH:Math.round(r.height),left:Math.round(r.left),top:Math.round(r.top)}:null,
      sxw:gdoc.documentElement.style.getPropertyValue('--sx-w'),
      rootCls:gdoc.documentElement.className,
      sxSide:G.__sxSide?G.__sxSide.state():null,
      fitMode:G.__kioskFitMode,
      big:G.__kioskBigScreen,
      gameState:(function(){try{return G.__kioskGameState()}catch(e){return String(e)}})(),
      guideHidden:(function(){var x=gdoc.getElementById('guideWrap');return x?x.hidden:'no'})(),
      tfHidden:(function(){var x=gdoc.getElementById('tfWrap');return x?x.hidden:'no'})(),
      bgvHidden:(function(){var x=gdoc.getElementById('bgVideos');return x?x.hidden:'no'})(),
      sxSrcHas1707:(function(){try{return Object.keys(G.__SX_SRC||{}).length}catch(e){return -1}})(),
      coreVW:(function(){var m=String((G.__SX_SRC||{})['runtime/core_runtime.js']||'');var i=m.indexOf('var VIEW_W');return m.slice(i,i+30);})(),
      renderVW:(function(){var m=String((G.__SX_SRC||{})['runtime/render_runtime.js']||'');var i=m.indexOf('cfg.VIEW_W');return m.slice(i,i+30);})(),
      canvasScan:(function(){try{
        var cx=c.getContext('2d'); var y=Math.round(c.height*0.62);
        var d=cx.getImageData(0,y,c.width,1).data; var out=[]; var prev=null;
        for(var x=0;x<c.width;x+=1){var i=x*4;var rgb=[d[i],d[i+1],d[i+2]];
          if(prev){var diff=Math.abs(rgb[0]-prev[0])+Math.abs(rgb[1]-prev[1])+Math.abs(rgb[2]-prev[2]);
            if(diff>60) out.push({x:x,from:prev.join(','),to:rgb.join(','),d:diff});}
          prev=rgb;}
        out.sort(function(a,b){return b.d-a.d});
        return {y:y,topJumps:out.slice(0,12),samples:[0,100,300,340,400,600,740,800,1000,1200,1500,1800,1919].map(function(x){var i=x*4;return x+':'+(d[i]+','+d[i+1]+','+d[i+2]);})};
      }catch(e){return String(e)}})(),


      probePts:[[200,540],[960,540],[1750,540],[960,100]].map(function(pt){
        var e=gdoc.elementFromPoint(pt[0],pt[1]);
        var chain=[];while(e&&chain.length<5){chain.push((e.id?'#'+e.id:'')+(e.className&&typeof e.className==='string'?'.'+e.className.split(' ')[0]:'')+':'+getComputedStyle(e).zIndex);e=e.parentElement;}
        return pt.join(',')+' => '+chain.join(' < ');
      }),
      coreVW:(function(){var m=String((G.__SX_SRC||{})['runtime/core_runtime.js']||'');var i=m.indexOf('var VIEW_W');return m.slice(i,i+30);})(),
      renderVW:(function(){var m=String((G.__SX_SRC||{})['runtime/render_runtime.js']||'');var i=m.indexOf('cfg.VIEW_W');return m.slice(i,i+30);})(),
      canvasScan:(function(){try{
        var cx=c.getContext('2d'); var ys=[300,540,700,900]; var out={};
        ys.forEach(function(y){
          var row={}; [100,300,400,500,700,900,1200,1500,1800].forEach(function(x){
            var d=cx.getImageData(x,y,1,1).data; row[x]=d[0]+','+d[1]+','+d[2]+','+d[3];
          }); out['y'+y]=row;
        });
        return out;
      }catch(e){return String(e)}})(),
      probePts:[[200,540],[960,540],[1750,540],[960,100]].map(function(pt){
        var e=gdoc.elementFromPoint(pt[0],pt[1]);
        var chain=[];while(e&&chain.length<5){chain.push((e.id?'#'+e.id:'')+(e.className&&typeof e.className==='string'?'.'+e.className.split(' ')[0]:'')+':'+getComputedStyle(e).zIndex);e=e.parentElement;}
        return pt.join(',')+' => '+chain.join(' < ');
      })
    });
  })()`);
  console.log(probe);
  ch.kill();try{SRV.close();}catch(e){}
  process.exit(0);
})().catch(e=>{console.log('FATAL',e);process.exit(1);});
