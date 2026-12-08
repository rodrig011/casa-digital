# Genera los anuncios "celular-N" desde celular-1.html (plantilla) / celular-2.html (amarilla)
import re
TICK='<svg width="16" height="11" viewBox="0 0 16 11"><path d="M1 6l3 3 6-7M6 9l1 1 6-8" stroke="#53BDEB" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>'
SF='''
/* letra oficial del iPhone (SF Pro), como se ve WhatsApp en iOS */
.ip,.ip *{font-family:"SF Pro Text","SF Pro",-apple-system,"Figtree",sans-serif!important;letter-spacing:-.01em}
.ip .bb{font-size:19.5px;line-height:1.28}.ip .hd b{font-weight:600}.ip .sb{font-weight:600}
</style>'''
def msgs(lst):
    out=[]
    for who,t,h in lst:
        if who=='me': out.append(f'<div class="bb me">{t}<span class="t">{h} {TICK}</span></div>')
        else: out.append(f'<div class="bb yo">{t}<span class="t">{h}</span></div>')
    return '\n'.join(out)+'\n'
def make(base,out,h1=None,sub=None,chat=None,who=None):
    s=open(base).read()
    if '/* letra oficial' not in s: s=s[:s.rindex('</style>')]+SF+s[s.rindex('</style>')+8:]
    if h1: s=re.sub(r'<h1 class="j">.*?</h1>',f'<h1 class="j">{h1}</h1>',s)
    if sub: s=re.sub(r'<p class="sub">.*?</p>',f'<p class="sub">{sub}</p>',s)
    if chat:
        a=s.index('<span class="dt">Hoy</span>')+len('<span class="dt">Hoy</span>\n'); b=s.index('</div>\n<div class="in">')
        s=s[:a]+msgs(chat)+s[b:]
    if who=='clientia':
        s=s.replace('<div class="av"><img src="img/logo-sabor.svg"></div><div class="nm"><b>Con Sabor a Pueblo</b>','<div class="av" style="background:#fff;display:grid;place-items:center"><img src="img/clientia.svg" style="width:24px;height:auto;filter:invert(1)"></div><div class="nm"><b>Clientia Tech</b>')
        s=s.replace('<div class="bl"><img src="img/logo-sabor.svg"></div><b>Con Sabor a Pueblo</b>','<div class="bl" style="background:#fff;display:grid;place-items:center"><img src="img/clientia.svg" style="width:52px;height:auto;filter:invert(1)"></div><b>Clientia Tech</b>')
    open(out,'w').write(s)

make('celular-1.html','celular-1.html'); make('celular-2.html','celular-2.html')
make('celular-1.html','celular-3.html','Vos cociná.<br><span class="y">El chat vende.</span>','Pedidos por WhatsApp, a cualquier hora.',[
 ('me','Buenas, ¿tienen chicharrón hoy?','11:48'),
 ('yo','¡Buenas! Sí hay. ¿Lo quiere para recoger o a domicilio?','11:48'),
 ('me','A domicilio, una libra con guacamole','11:49'),
 ('yo','Listo, ya anoté su pedido 🙌 Mándeme su ubicación y se lo enviamos.','11:49'),
 ('me','Va, ahí se la mando','11:50')])
make('celular-2.html','celular-4.html','Respondé al<br>instante.','Aunque estés ocupado, el chat atiende.',[
 ('me','Hola, ¿hacen envíos a la colonia Kennedy?','12:31'),
 ('yo','¡Hola! Hacemos envíos en Tegucigalpa. ¿Qué le gustaría pedir?','12:31'),
 ('me','Cerdito chuko para dos','12:32'),
 ('yo','Perfecto, ya lo anoté. ¿A nombre de quién va el pedido?','12:32')])
make('celular-1.html','celular-5.html','Hecho en Honduras.<br><span class="y">Para tu negocio.</span>','Clientia Tech: el chat que atiende por vos.',[
 ('me','Buenas, vi el chat de Con Sabor a Pueblo. ¿Me pueden hacer uno para mi negocio?','9:15'),
 ('yo','¡Claro que sí! Le armamos un chat que contesta a sus clientes y toma pedidos por WhatsApp.','9:15'),
 ('me','¿Y sirve para cualquier negocio?','9:16'),
 ('yo','Sí. Cuéntenos qué vende y le explicamos cómo funcionaría para usted.','9:16')],who='clientia')
