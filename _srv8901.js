const http=require('http'),fs=require('fs'),path=require('path');
const DIR=__dirname;
const MIME={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.mp4':'video/mp4','.json':'application/json','.woff2':'font/woff2','.wav':'audio/wav','.mp3':'audio/mpeg','.webp':'image/webp'};
http.createServer((req,res)=>{try{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(DIR,p);
if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);res.end('404');return;}
const st=fs.statSync(f);const range=req.headers.range;
res.writeHead(200,{'Content-Type':MIME[path.extname(f).toLowerCase()]||'application/octet-stream','Accept-Ranges':'bytes','Content-Length':st.size});
fs.createReadStream(f).pipe(res);}catch(e){res.writeHead(500);res.end(String(e));}}).listen(8901,'127.0.0.1',()=>console.log('srv 8901 up'));
