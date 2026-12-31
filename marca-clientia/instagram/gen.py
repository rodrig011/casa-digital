# 9 publicaciones de Instagram para Clientia Tech (1080x1350). Correr: python3 gen.py && node render.mjs
import re
S='../../con-sabor-a-pueblo/estado-clientia/'
src=open(S+'cel-poster-c.html').read()
css=src[src.index('<style>')+7:src.rindex('</style>')]
css=css.replace('url(img/','url(../../con-sabor-a-pueblo/estado-clientia/img/')
phone=src[src.index('<div class="ip">'):src.index('<div class="c-sh">')]
TK='<svg width="16" height="11" viewBox="0 0 16 11"><path d="M1 6l3 3 6-7M6 9l1 1 6-8" stroke="#53BDEB" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>'
LOGO_REST='<div style="width:100%;height:100%;background:#E8590C;display:grid;place-items:center;color:#fff;font:700 15px Figtree">FV</div>'
def tel(chat,hora='9:41',nombre='Fogón del Valle'):
    p=phone
    p=p.replace('<span>9:41</span>',f'<span>{hora}</span>')
    p=re.sub(r'<div class="av"><img[^>]*></div>',f'<div class="av">{LOGO_REST}</div>',p)
    p=re.sub(r'<div class="bl"><img[^>]*></div>',f'<div class="bl">{LOGO_REST.replace("15px","30px")}</div>',p)
    p=p.replace('Con Sabor a Pueblo',nombre)
    a=p.index('<div class="e2e">'); a=p.index('</div>',a)+6
    b=p.index('<div class="in">'); b=p.rindex('</div>',0,b)
    m=''.join(f'<div class="bb {w}">{t}<span class="t">{h}{(" "+TK) if w=="me" else ""}</span></div>' for w,t,h in chat)
    return p[:a]+m+p[b:]
WA='<svg width="34" height="34" viewBox="0 0 24 24" fill="#fff"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.5 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1.1.1-1.7-.1-1.6-.5-3.5-1.5-5.3-4.2-1.3-1.9-1.3-3.3-.4-4.3.3-.4.7-.5 1-.5h.7c.2 0 .5 0 .7.6l.9 2.2c.1.2.1.4 0 .6l-.8 1c.7 1.3 1.8 2.3 3.2 2.9l.9-1.1c.2-.3.4-.3.7-.2l2.1 1c.3.1.4.3.4.4 0 .2 0 .4-.1.5z"/></svg>'
NAVY='#0A1230'; BLUE='#1F5BFF'; LB='#7EA2FF'; LIGHT='#F5F5F7'
BASE=f'''
@font-face{{font-family:"Jakarta";src:url(fuentes/jakarta.woff2) format("woff2-variations");font-weight:200 800}}
@font-face{{font-family:"Figtree";src:url(fuentes/figtree.woff2) format("woff2-variations");font-weight:300 900}}
*{{box-sizing:border-box;margin:0;padding:0}}
html,body{{width:1080px!important;height:1350px!important;overflow:hidden;position:relative;-webkit-font-smoothing:antialiased;font-family:Figtree,sans-serif}}
.nv{{background:{NAVY};color:#fff}} .lt{{background:linear-gradient(180deg,#fff,{LIGHT} 60%,#ECECEF)}}
.h{{font:800 104px/1.02 Jakarta;letter-spacing:-.05em}} .h span{{color:var(--ac)}}
.nv{{--ac:{LB}}} .lt{{--ac:{BLUE};color:#1D1D1F}}
.s{{font:500 36px/1.32 Figtree}} .nv .s{{color:#AEB6CC}} .lt .s{{color:#6E6E73}}
.br{{position:absolute;left:72px;bottom:64px;display:flex;align-items:center;gap:14px;font:700 26px/1 Jakarta;letter-spacing:-.02em}}
.br i{{width:46px;height:46px;border-radius:50%;display:grid;place-items:center}} .br img{{width:22px}}
.nv .br i{{background:#fff}} .nv .br img{{filter:invert(1)}} .lt .br i{{background:#1D1D1F}}
.br em{{font:500 22px Figtree;opacity:.6;font-style:normal;margin-left:8px}}
.nt{{font:500 22px/1.3 Figtree;opacity:.55}}
.pill{{display:inline-flex;align-items:center;gap:16px;border-radius:999px;padding:12px 36px 12px 12px;font:700 44px/1 Jakarta;letter-spacing:-.01em}}
.pill .w{{width:64px;height:64px;border-radius:50%;background:#25D366;display:grid;place-items:center}}
'''
def br(extra='De hondureños, para hondureños'):
    return f'<div class="br"><i><img src="img/clientia.svg"></i>Clientia Tech<em>{extra}</em></div>'
def page(cls,body,extra='',phonecss=False):
    return f'<!doctype html><html lang="es"><head><meta charset="utf-8"><style>{css if phonecss else ""}{BASE}{extra}</style></head><body class="{cls}">{body}</body></html>'
P={}
# 1 Quiénes somos
P[1]=page('nv',f'''<div style="position:absolute;left:72px;top:72px;display:flex;align-items:center;gap:20px"><i style="width:96px;height:96px;border-radius:50%;background:#fff;display:grid;place-items:center"><img src="img/clientia.svg" style="width:46px;filter:invert(1)"></i><b style="font:800 40px Jakarta;letter-spacing:-.03em">Clientia Tech</b></div>
<div class="h" style="position:absolute;left:72px;right:60px;top:380px;font-size:118px">De hondureños,<br><span>para hondureños.</span></div>
<div class="s" style="position:absolute;left:72px;right:120px;top:880px">Automatizamos el WhatsApp de los restaurantes de Honduras: contesta a sus clientes, toma el pedido y lo pasa a la cocina.</div>
<div class="nt" style="position:absolute;left:72px;bottom:70px">clientiatech.com</div>''',
'.glow{position:absolute}')
# 2 Tu WhatsApp en automático (teléfono)
PH='''.ip{top:50px;transform:scale(.94);transform-origin:50% 0}
.c-sh2{position:absolute;left:330px;right:330px;top:935px;height:30px;border-radius:50%;background:radial-gradient(closest-side,rgba(0,0,0,.16),transparent)}'''
P[2]=page('lt',tel([('me','Buenas, ¿tienen carne asada hoy?','11:48'),('yo','¡Buenas! Sí hay. ¿La quiere para recoger o a domicilio?','11:48'),('me','A domicilio, dos platos','11:49'),('yo','Listo, ya anoté su pedido. ¿Me comparte su ubicación?','11:49')])+
 '''<div class="c-sh2"></div><div class="h" style="position:absolute;left:0;right:0;top:1000px;text-align:center;font-size:96px">Tu WhatsApp,<br><span>en automático.</span></div>
<div class="nt" style="position:absolute;right:56px;top:40px;color:#1D1D1F">Conversación de ejemplo</div>''',PH,True)
# 3 Así funciona
steps=[('El cliente escribe por WhatsApp.','A cualquier hora, como siempre lo ha hecho.'),('El pedido llega completo a la cocina.','Qué pidió, a dónde va y cómo paga.'),('Vos ves las ventas en el celular.','Lo vendido hoy, lo más pedido y cada sucursal.')]
rows=''.join(f'<div style="border-top:2px solid rgba(255,255,255,.16);padding:34px 0 36px"><b style="display:block;font:800 52px/1.1 Jakarta;letter-spacing:-.035em">{a}</b><span class="s" style="display:block;margin-top:10px;font-size:32px">{b}</span></div>' for a,b in steps)
P[3]=page('nv',f'<div class="h" style="position:absolute;left:72px;top:96px;font-size:110px">Así <span>funciona.</span></div><div style="position:absolute;left:72px;right:72px;top:330px">{rows}</div>{br()}')
# 4 Quién está detrás
P[4]=page('lt',f'''<div style="position:absolute;right:0;bottom:0;width:640px;height:800px;background:url(img/rodrigo.jpg) center top/cover"></div>
<div class="h" style="position:absolute;left:72px;right:60px;top:96px;font-size:100px">Quién está<br><span>detrás.</span></div>
<div class="s" style="position:absolute;left:72px;right:200px;top:340px"><b style="color:#1D1D1F">Soy Rodrigo Herrera.</b> Soy hondureño y estoy detrás de cada asistente que hacemos. Si me escribís, te contesto yo.</div>
<div class="br" style="color:#1D1D1F"><i><img src="img/clientia.svg"></i>Clientia Tech</div>''')
# 5 Resultado
P[5]=page('nv',f'''<div style="position:absolute;left:66px;top:150px;font:800 250px/1 Jakarta;letter-spacing:-.06em;color:{LB}">+6,000</div>
<div class="h" style="position:absolute;left:72px;right:80px;top:490px;font-size:84px">respuestas que el dueño no tuvo que escribir.</div>
<div class="s" style="position:absolute;left:72px;right:120px;top:800px">En menos de un mes, en un restaurante de Tegucigalpa que ya usa nuestro asistente.</div>
<div class="nt" style="position:absolute;left:72px;top:1010px">Datos de Meta, 18 de noviembre al 12 de diciembre de 2026.</div>{br()}''')
# 6 Las 2 de la mañana
P[6]=page('lt',tel([('me','Buenas noches, ¿a qué hora abren mañana?','2:17'),('yo','¡Buenas noches! Mañana abrimos de 10 de la mañana a 9 de la noche. ¿Le dejo anotado un pedido para cuando abramos?','2:17'),('me','Sí, por favor','2:18')],hora='2:17')+
 '''<div class="c-sh2"></div><div class="h" style="position:absolute;left:0;right:0;top:1000px;text-align:center;font-size:90px">Contesta aunque sean<br><span>las 2 de la mañana.</span></div>
<div class="nt" style="position:absolute;right:56px;top:40px;color:#1D1D1F">Conversación de ejemplo</div>''',PH,True)
# 7 No reemplaza
P[7]=page('nv',f'''<div class="h" style="position:absolute;left:72px;right:60px;top:200px;font-size:120px">No reemplaza<br>a tu gente.<br><span>Le quita lo<br>repetitivo.</span></div>
<div class="s" style="position:absolute;left:72px;right:110px;top:860px">Contesta lo que siempre preguntan: menú, horario y ubicación. Cuando alguien quiere hablar con una persona, te avisa.</div>{br()}''')
# 8 Pedido completo
P[8]=page('lt',f'''<div class="h" style="position:absolute;left:72px;top:96px">El pedido<br><span>llega completo.</span></div>
<div class="s" style="position:absolute;left:72px;width:440px;top:400px">Qué pidió, cómo paga y a qué sucursal va. Tu equipo solo lo prepara.</div>
<div style="position:absolute;left:560px;top:380px;width:440px;border-radius:30px;overflow:hidden;box-shadow:0 50px 90px -20px rgba(0,0,0,.45)"><img src="img/pedido.png" style="width:100%;display:block"></div>
<div class="nt" style="position:absolute;left:72px;bottom:56px;color:#1D1D1F">Panel de demostración · datos de ejemplo</div>''')
# 9 CTA
P[9]=page('nv',f'''<div class="h" style="position:absolute;left:72px;right:60px;top:220px;font-size:124px">¿Lo querés en<br><span>tu negocio?</span></div>
<div class="s" style="position:absolute;left:72px;right:110px;top:560px">Te lo enseñamos funcionando en una videollamada de 15 minutos.</div>
<div style="position:absolute;left:72px;top:780px"><div class="pill" style="background:#fff;color:{NAVY}"><span class="w">{WA}</span>+1 765 543 4251</div><div class="nt" style="margin-top:18px;opacity:.8;font-size:26px">WhatsApp de Clientia Tech · te contesta Rodrigo</div>
<div style="margin-top:34px;font:700 40px Jakarta;letter-spacing:-.02em">clientiatech.com</div></div>{br()}''')
# 10 (extra, para después) Panel finanzas
P[10]=page('lt',f'''<div class="h" style="position:absolute;left:72px;top:96px">Tus números,<br><span>en el celular.</span></div>
<div class="s" style="position:absolute;left:72px;right:100px;top:350px">Ventas, gastos y lo que te queda, sin hacer cuentas a mano.</div>
<div style="position:absolute;left:72px;top:540px;width:1240px;border-radius:22px;overflow:hidden;box-shadow:0 40px 80px -20px rgba(0,0,0,.35),0 0 0 1px rgba(0,0,0,.06)"><img src="img/panel-finanzas.png" style="width:100%;display:block"></div>
<div class="nt" style="position:absolute;left:72px;bottom:56px;color:#1D1D1F">Panel de demostración · datos de ejemplo</div>''')
for k,v in P.items(): open(f'post-{k}.html','w').write(v)
