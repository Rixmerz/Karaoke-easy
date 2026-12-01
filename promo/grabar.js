const { chromium } = require('playwright');
const [url, out] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+out+'/mic.wav'] });
  const c = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: out + '/vid', size: { width: 1280, height: 720 } }, permissions:['microphone'] });
  const p = await c.newPage(); const errs=[]; p.on('pageerror', e => errs.push(String(e)));
  const w = ms => p.waitForTimeout(ms);
  const cap = (t, sub='') => p.evaluate(([t,sub]) => {
    let d = document.getElementById('__cap');
    if (!d) { d = document.createElement('div'); d.id='__cap';
      d.style.cssText='position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:99999;background:rgba(10,10,18,.82);backdrop-filter:blur(8px);border:1px solid #ff4d6d88;border-radius:18px;padding:14px 30px;text-align:center;font-family:system-ui;color:#fff;transition:opacity .4s;box-shadow:0 10px 40px #0008;pointer-events:none';
      document.body.appendChild(d); }
    d.style.opacity = t ? 1 : 0;
    if (t) d.innerHTML = `<div style="font-size:30px;font-weight:800">${t}</div>${sub?`<div style="font-size:18px;color:#bbb;margin-top:4px">${sub}</div>`:''}`;
  }, [t,sub]);
const big = (on) => p.evaluate(on => { let d=document.getElementById('__big'); if(!d){d=document.createElement('div');d.id='__big';
 d.style.cssText='position:fixed;inset:0;z-index:100001;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(circle at 30% 30%,#ff4d6d40,transparent 55%),radial-gradient(circle at 75% 70%,#7b5cff40,transparent 55%),#0b0b12;font-family:system-ui;color:#fff;transition:opacity .7s';
 d.innerHTML='<img src="/icon.png" onerror="this.style.display=\'none\'" style="width:150px;border-radius:34px;box-shadow:0 0 80px #ff4d6d88;margin-bottom:22px"><div style="font-size:80px;font-weight:900;letter-spacing:-2px">Karaoke <span style="color:#ff4d6d">Easy</span></div><div id="__bs" style="font-size:28px;color:#aab;margin-top:10px"></div>';document.body.appendChild(d)}
 d.style.opacity=on?1:0; if(on) d.querySelector('#__bs').textContent=on; }, on);
  const cursor = () => p.evaluate(() => { const c=document.createElement('div'); c.id='__cur';
    c.style.cssText='position:fixed;width:22px;height:22px;border-radius:50%;background:#ff4d6daa;border:2px solid #fff;z-index:100000;pointer-events:none;transform:translate(-50%,-50%);transition:left .5s,top .5s;left:640px;top:360px';
    document.body.appendChild(c); document.addEventListener('mousemove',e=>{c.style.left=e.clientX+'px';c.style.top=e.clientY+'px'},true); });
  const click = async sel => { const bb = await p.locator(sel).first().boundingBox(); await p.mouse.move(bb.x+bb.width/2, bb.y+bb.height/2, {steps:15}); await w(250); await p.mouse.click(bb.x+bb.width/2, bb.y+bb.height/2); };
  await p.goto(url); await p.waitForSelector('.card'); await p.evaluate(()=>{const h=()=>document.querySelectorAll('.card').forEach(c=>{if(/Prueba|Cerati|Demo/.test(c.textContent))c.remove()});h();new MutationObserver(h).observe(document.body,{childList:true,subtree:true});const n=document.getElementById('libCount');if(n&&/\d/.test(n.textContent))n.textContent='6 canciones'}); await cursor(); await big('Cualquier canción. Tu karaoke en minutos.'); await w(3200); await big(''); await w(800);
  // 1 biblioteca
  await cap('Tu biblioteca de karaoke','Todas tus canciones listas para cantar'); await w(3000);
  await p.mouse.move(400,250,{steps:20}); await w(600); await p.mouse.move(700,250,{steps:20}); await w(800);
  await click('#libSearch'); await p.keyboard.type('luces',{delay:120}); await w(1200);
  await p.fill('#libSearch',''); await p.evaluate(()=>document.getElementById('libSearch').dispatchEvent(new Event('input'))); await w(600);
  // 2 nueva canción
  await cap('Pega un enlace o suelta un archivo','YouTube, MP3, video… la IA hace el resto'); await click('#importBtn').catch(()=>{});
  await click('.nav >> text=Nueva canción').catch(async()=>{ await click('text=Nueva canción'); }); await w(1200);
  await click('#links').catch(()=>{}); await p.keyboard.type('https://youtube.com/watch?v=tu-cancion-favorita',{delay:35}); await w(2200);
  await p.fill('#links','').catch(()=>{});
  await click('text=Biblioteca'); await w(900);
  // 3 reproducir
  await cap('Letras sincronizadas palabra por palabra','Separación de voz con IA y búsqueda automática de la letra');
  await click('.card:has-text("Luces de Neón")'); await p.waitForFunction(() => typeof song!=='undefined' && song && getComputedStyle(document.getElementById('player')).display!=='none'); await w(800); await p.evaluate(()=>{if(inst.paused)play()}); await w(9000); await p.screenshot({path:out+'/s3.png'});
  // 4 tono
  await cap('Cambia el tono sin cortar la música','±2 semitonos preparados de antemano'); await click('#pUp'); await w(2200); await click('#pUp'); await w(2200); await click('#pDown'); await click('#pDown'); await w(1500);
  // 5 solo voz
  await cap('Modo solo voz','Escucha cómo va la melodía (tecla I)'); await click('#soloBtn'); await w(3500); await click('#soloBtn'); await w(800);
  // 6 micro y puntaje
  await cap('Puntaje en tiempo real','Canta con tu micrófono y compara tu afinación');
  await click('#micBtn').catch(()=>{}); await w(500); await click('#scoreBtn').catch(()=>{}); await p.evaluate(()=>{seekTo(1.5);if(inst.paused)play()}); await w(11000); await p.screenshot({path:out+'/s6.png'});
  // 7 editor
  await cap('Editor de sincronía visual','Arrastra frases y palabras · se ajustan al beat'); await click('#editBtn'); await w(2500); await p.screenshot({path:out+'/s7.png'});
  const wd = p.locator('#tl .w, #tl [data-w], #tl .word').first();
  if (await wd.count()) { const bb = await wd.boundingBox(); await p.mouse.move(bb.x+bb.width/2,bb.y+bb.height/2,{steps:15}); await p.mouse.down(); await p.mouse.move(bb.x+bb.width/2+80,bb.y+bb.height/2,{steps:30}); await p.mouse.up(); }
  await w(3000); await click('#editClose').catch(()=>{}); await w(800);
  // 8 estilos
  await cap('Personaliza la letra','Tamaño, fuente y colores'); await click('#styleBtn'); await w(3500); await p.keyboard.press('Escape'); await w(600);
  await cap('Y mucho más','Modo fiesta · Duelo · Micrófono del teléfono · Grabación · NVIDIA'); await w(1200);
  await click('#back').catch(()=>{}); await w(1200); await click('#duelBtn').catch(()=>{}); await w(3500); await p.keyboard.press('Escape'); await w(600);
  await cap(''); await big('Descárgalo para Windows'); await w(4000);
  console.log(JSON.stringify(errs));
  await p.screenshot({path:out+'/end.png'}); await c.close(); await b.close();
})();
