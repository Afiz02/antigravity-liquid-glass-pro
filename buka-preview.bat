@echo off
title Antigravity Liquid Glass Pro — Live Preview
echo Membuka pratinjau langsung di http://127.0.0.1:4210/preview.html ...
echo Tekan Ctrl+C di jendela ini untuk menutup server preview.
echo.
start "" "http://127.0.0.1:4210/preview.html"
node -e "const http=require('http'),fs=require('fs'),path=require('path');const root=path.resolve(process.cwd());const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml'};http.createServer((req,res)=>{const u=(req.url||'/').split('?')[0];const f=path.resolve(root,u==='/'?'preview.html':u.replace(/^\/+/, ''));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end('Not found');}res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});fs.createReadStream(f).pipe(res);}).listen(4210,'127.0.0.1',()=>console.log('Preview aktif di http://127.0.0.1:4210/preview.html'));"
pause
