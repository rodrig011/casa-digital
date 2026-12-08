# Posters con composiciones distintas, reusando el iPhone de celular-1.html
import re
src=open('celular-1.html').read()
css=src[src.index('<style>')+7:src.rindex('</style>')]
phone=src[src.index('<div class="ip">'):src.index('<div class="bot">')]
WA='<svg width="34" height="34" viewBox="0 0 24 24" fill="#fff"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.5 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1.1.1-1.7-.1-1.6-.5-3.5-1.5-5.3-4.2-1.3-1.9-1.3-3.3-.4-4.3.3-.4.7-.5 1-.5h.7c.2 0 .5 0 .7.6l.9 2.2c.1.2.1.4 0 .6l-.8 1c.7 1.3 1.8 2.3 3.2 2.9l.9-1.1c.2-.3.4-.3.7-.2l2.1 1c.3.1.4.3.4.4 0 .2 0 .4-.1.5z"/></svg>'
def pill(bg,fg): return f'<div class="pill" style="background:{bg};color:{fg}"><span class="w">{WA}</span>+1 765 543 4251</div>'
def logos(dark=True):
    c='#F5F5F7' if dark else '#0A0A0A'; inv='invert(1)' if dark else 'none'
    return f'<div class="lgs"><span class="l1"><img src="img/logo-sabor.svg"></span><span class="xx" style="color:{c}">×</span><span class="l2" style="background:{c}"><img src="img/clientia.svg" style="filter:{inv}"></span></div>'
BASE='''
.pill{display:inline-flex;align-items:center;gap:16px;border-radius:999px;padding:12px 34px 12px 12px;font:700 40px/1 "Jakarta";letter-spacing:-.01em}
.pill .w{width:60px;height:60px;border-radius:50%;background:#25D366;display:grid;place-items:center}
.lgs{display:flex;align-items:center;gap:18px}.lgs .l1,.lgs .l2{width:84px;height:84px;border-radius:50%;overflow:hidden;display:grid;place-items:center}
.lgs .l1 img{width:100%;height:100%}.lgs .l2 img{width:38px}.lgs .xx{font-size:36px;font-weight:300}
.ft{font:600 25px/1 "Figtree"}
.ip .ant{display:none}
'''
def page(extra,body,bg):
    return f'<!doctype html><html lang="es"><head><meta charset="utf-8"><link rel="stylesheet" href="opciones.css"><style>{css}{BASE}body{{background:{bg}}}{extra}</style></head><body>{body}</body></html>'

# A: amarillo, texto a la izquierda, iPhone inclinado que se sale por abajo a la derecha
A=page('''
.ip{left:440px;top:880px;transform:rotate(-14deg) scale(1.5);transform-origin:50% 0}
.floor{display:none}
.a-h{position:absolute;left:80px;top:250px;font:800 146px/1 "Jakarta";letter-spacing:-.05em;color:#0A0A0A}
.a-s{position:absolute;left:84px;top:720px;width:520px;font:500 36px/1.3 "Figtree";color:#3B2A05}
.a-l{position:absolute;left:80px;top:90px}.a-p{position:absolute;left:80px;top:1730px;z-index:9}
.ip{box-shadow:inset 0 0 0 1px rgba(255,255,255,.45),inset 0 3px 3px rgba(255,255,255,.35),0 40px 60px rgba(90,50,0,.35)}
''',f'<div class="a-l">{logos(False)}</div><div class="a-h">Tu negocio<br>atiende<br>solo.</div><div class="a-s">El chat de WhatsApp contesta y toma pedidos por vos.</div>{phone}<div class="a-p">{pill("#0A0A0A","#fff")}</div>','#FEBE29')

# B: foto real de comida arriba, iPhone delante
B=page('''
.ph{position:absolute;left:0;top:0;width:1080px;height:1080px;background:url(img/foto-chicharron.jpg) center/cover}
.ph::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.75) 0%,rgba(0,0,0,.15) 35%,rgba(0,0,0,.2) 70%,#000 100%)}
.b-h{position:absolute;left:0;right:0;top:120px;text-align:center;font:800 112px/.98 "Jakarta";letter-spacing:-.045em;color:#fff;text-shadow:0 4px 30px rgba(0,0,0,.5)}
.b-h span{color:#FEBE29}
.b-l{position:absolute;left:0;right:0;top:40px;display:none}
.ip{top:520px;transform:scale(1.22);transform-origin:50% 0}
.floor{top:1630px}
.b-b{position:absolute;left:0;right:0;top:1715px;display:flex;flex-direction:column;align-items:center;gap:22px}
''',f'<div class="ph"></div><div class="b-h">Vos cociná.<br><span>El chat atiende.</span></div>{phone}<div class="b-b">{pill("#F5F5F7","#000")}<div class="ft" style="color:#A1A1A6">Con Sabor a Pueblo × Clientia Tech</div></div>','#000')

# C: blanco tipo Apple, iPhone completo arriba y texto abajo (12-08: cortado se veía raro)
C=page('''
body{background:linear-gradient(180deg,#FFFFFF 0%,#F5F5F7 55%,#ECECEF 100%)}
.ip{top:60px;transform:scale(1.13);transform-origin:50% 0;height:932px;border-radius:75px;padding:5px;
 background:linear-gradient(90deg,#9f9b95 0%,#d6d2cc 5%,#bebab3 12%,#a9a59f 50%,#bebab3 88%,#d6d2cc 95%,#9f9b95 100%);
 box-shadow:inset 0 0 0 .5px rgba(255,255,255,.7),inset 0 1px 1px rgba(255,255,255,.6),0 2px 4px rgba(0,0,0,.08),0 40px 80px -20px rgba(0,0,0,.28),0 90px 140px -60px rgba(0,0,0,.22)}
.ip .bz{border-radius:70px;padding:12px}
.ip .sc{border-radius:58px;background:#0B141A}
.ip .gl{display:none}
.ip .btn{width:5px;border-radius:2px;background:linear-gradient(90deg,#8e8b86,#d0ccc6,#8e8b86)}
.ip .l1{top:170px;height:44px}.ip .l2{top:285px;height:64px}.ip .l3{top:365px;height:64px}.ip .r1{top:285px;height:105px}
.ip .di{width:133px;height:39px;top:12px;border-radius:20px}.ip .di::after{right:14px;top:13px;width:12px;height:12px}
.ip .sb{background:#121212;height:57px;font-size:18px}
.ip .hd{background:#121212;border-bottom:.5px solid rgba(255,255,255,.08)}.ip .hd b{font-size:18px}.ip .hd small{font-size:13px}.ip .hd .av{width:38px;height:38px}
.ip .in{background:#121212;border-top:.5px solid rgba(255,255,255,.08)}
.ip .ch{background-image:radial-gradient(rgba(255,255,255,.025) 1.2px,transparent 1.3px)}
.ip .bb{font-size:18px;line-height:1.3;border-radius:9px!important;margin:0 8px}
.ip .bb .t{font-size:11.5px}
.ip .bb::after{content:"";position:absolute;bottom:0;width:11px;height:15px;background:inherit;-webkit-mask-size:100% 100%}
.ip .me::after{right:-10px;-webkit-mask-image:url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 16'><path d='M0 0C0 8 4 13 12 16H0Z'/></svg>\")}
.ip .yo::after{left:-10px;-webkit-mask-image:url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 16'><path d='M12 0C12 8 8 13 0 16H12Z'/></svg>\")}
.ip .me{border-bottom-right-radius:0!important}.ip .yo{border-bottom-left-radius:0!important}
.floor{display:none}
.c-sh{position:absolute;left:290px;right:290px;top:1120px;height:40px;border-radius:50%;background:radial-gradient(closest-side,rgba(0,0,0,.16),transparent)}
.c-h{position:absolute;left:0;right:0;top:1190px;text-align:center;font:800 122px/1.08 "Jakarta";letter-spacing:-.05em;color:#1D1D1F}
.c-h span{color:#E5A600}
.c-s{position:absolute;left:0;right:0;top:1468px;text-align:center;font:500 36px/1.3 "Figtree";color:#6E6E73}
.c-b{position:absolute;left:0;right:0;top:1585px;flex-direction:column;align-items:center;gap:14px;display:flex;justify-content:center}
.c-f{position:absolute;left:0;right:0;top:1790px;display:flex;justify-content:center;align-items:center;gap:16px;font:600 26px/1 "Figtree";color:#1D1D1F}
.c-f .lgs .l1,.c-f .lgs .l2{width:56px;height:56px}.c-f .lgs .l2 img{width:26px}.c-f .lgs .xx{font-size:26px}
.c-lb{font:600 24px/1 "Figtree";color:#6E6E73;letter-spacing:.01em}
.c-f .sep{width:1px;height:34px;background:#C7C7CC;margin:0 6px}
''',f'{phone}<div class="c-sh"></div><div class="c-h">Tu WhatsApp,<br><span>en automático.</span></div><div class="c-s">Contesta y toma pedidos por vos, día y noche.</div><div class="c-b"><div class="c-lb">WhatsApp de Clientia Tech · empresa hondureña</div>{pill("#1D1D1F","#fff")}</div><div class="c-f">{logos(False)}<span class="sep"></span>Con Sabor a Pueblo × Clientia Tech</div>','#F5F5F7')

# D: lista de chats, todos contestados
rows=[('MJ','#E57373','María José','Listo, ya anoté su pedido 🙌','12:41'),('CA','#64B5F6','Carlos A.','Se lo enviamos a la colonia Kennedy','12:38'),
('DR','#81C784','Doña Rosa','¡Con gusto! ¿Para recoger o a domicilio?','12:35'),('KL','#BA68C8','Kevin López','Perfecto, va a nombre de Kevin','12:30'),
('AF','#FFB74D','Andrea F.','Le paso el menú de hoy 👇','12:22'),('JP','#4DB6AC','José Pablo','¡Buenas! Sí hay chicharrón hoy','12:15'),('SM','#F06292','Sofía M.','Gracias a usted, ¡buen provecho!','12:02'),('LR','#7986CB','Luis R.','Claro, ¿me comparte su ubicación?','11:54'),('VH','#A1887F','Valeria H.','Ya va en camino su pedido 🛵','11:47')]
TK='<svg width="16" height="11" viewBox="0 0 16 11"><path d="M1 6l3 3 6-7M6 9l1 1 6-8" stroke="#53BDEB" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>'
lst=''.join(f'<div class="row"><div class="av2" style="background:{c}">{i}</div><div class="rt"><div class="n1"><b>{n}</b><span>{t}</span></div><div class="n2">{TK} {m}</div></div></div>' for i,c,n,m,t in rows)
sb=phone[phone.index('<div class="sb">'):phone.index('<div class="hd">')]
scr=f'''<div class="ip"><span class="btn l1"></span><span class="btn l2"></span><span class="btn l3"></span><span class="btn r1"></span><div class="bz"><div class="sc" style="background:#0B141A"><div class="di"></div>{sb.replace('background:#1F2C34','')}
<div class="cl"><div class="ct1">Chats</div><div class="srch">Preguntar a Meta AI o buscar</div><div class="flt"><span class="on">Todos</span><span>No leídos</span><span>Favoritos</span><span>Grupos</span></div>{lst}</div>
<div class="tb"><span class="on">Chats</span><span>Novedades</span><span>Comunidades</span><span>Llamadas</span></div><div class="hi"></div><div class="gl"></div></div></div></div>'''
D=page('''
.ip .sb{background:#0B141A}
.cl{flex:1;padding:4px 0 0;overflow:hidden}
.ct1{font:700 34px/1 "SF Pro Display","SF Pro";color:#E9EDEF;padding:10px 18px 12px}
.srch{margin:0 16px 12px;height:36px;border-radius:18px;background:#202C33;color:#8696A0;font-size:15px;display:flex;align-items:center;padding:0 16px}
.flt{display:flex;gap:8px;padding:0 16px 10px}.flt span{font-size:13px;color:#8696A0;background:#202C33;border-radius:14px;padding:6px 11px}.flt .on{background:#103529;color:#D9FDD3}
.row{display:flex;gap:12px;align-items:center;padding:9px 16px}
.av2{width:50px;height:50px;border-radius:50%;flex:none;display:grid;place-items:center;color:#fff;font-weight:600;font-size:18px}
.rt{flex:1;min-width:0;border-bottom:1px solid #1F2C34;padding-bottom:10px}
.n1{display:flex;justify-content:space-between;align-items:baseline}.n1 b{font-size:17px;color:#E9EDEF;font-weight:600}.n1 span{font-size:12px;color:#8696A0}
.n2{font-size:15px;color:#8696A0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:3px}
.tb{display:flex;justify-content:space-around;background:#0B141A;border-top:1px solid #1F2C34;padding:12px 6px 34px;font-size:12px;color:#8696A0}.tb .on{color:#E9EDEF;font-weight:600}
.ip{top:560px;transform:scale(1.22);transform-origin:50% 0}
.floor{display:none}
.d-l{position:absolute;left:0;right:0;top:80px;display:flex;justify-content:center}
.d-h{position:absolute;left:0;right:0;top:215px;text-align:center;font:800 118px/.96 "Jakarta";letter-spacing:-.05em;color:#F5F5F7}
.d-h span{color:#FEBE29}
.d-s{position:absolute;left:0;right:0;top:470px;text-align:center;font:500 34px/1.3 "Figtree";color:#A1A1A6}
.glow2{position:absolute;left:-200px;right:-200px;top:700px;height:1100px;background:radial-gradient(closest-side,rgba(254,190,41,.55),transparent)}
.d-b{position:absolute;left:0;right:0;top:1712px;display:flex;justify-content:center}
''',f'<div class="glow2"></div><div class="d-l">{logos(True)}</div><div class="d-h">Todos los chats,<br><span>contestados.</span></div><div class="d-s">Mientras vos atendés el negocio.</div>{scr}<div class="d-b">{pill("#F5F5F7","#000")}</div>','#000')
for n,h in zip('abcd',[A,B,C,D]): open(f'cel-poster-{n}.html','w').write(h)
# C: "Hoy" va antes del aviso de cifrado, como en WhatsApp iOS
_f='cel-poster-c.html';_s=open(_f).read()
_e='<div class="e2e">🔒 Los mensajes y las llamadas están cifrados de extremo a extremo.</div><span class="dt">Hoy</span>'
open(_f,'w').write(_s.replace(_e,'<span class="dt">Hoy</span><div class="e2e">🔒 Los mensajes y las llamadas están cifrados de extremo a extremo.</div>'))
