# Arreglos del consejo (12-08) para celular-1 (negro) y celular-2 (amarillo)
FIX='''
/* consejo 12-08: iPhone 15 Pro real + WhatsApp iOS */
.ip{top:530px;transform:scale(1.22);height:932px;border-radius:75px;padding:5px;background:FRAME;
 box-shadow:inset 0 0 0 .5px rgba(255,255,255,.55),inset 0 1px 1px rgba(255,255,255,.45),0 2px 4px rgba(0,0,0,.25),0 40px 80px -20px SH,0 90px 140px -60px SH}
.ip .bz{border-radius:70px;padding:12px}
.ip .sc{border-radius:58px;background:#0B141A}
.ip .gl{display:none}.ip .ant{display:none}
.ip .btn{width:5px;border-radius:2px;background:BTN}
.ip .l1{top:170px;height:44px}.ip .l2{top:285px;height:64px}.ip .l3{top:365px;height:64px}.ip .r1{top:285px;height:105px}
.ip .di{width:133px;height:39px;top:12px;border-radius:20px}.ip .di::after{right:14px;top:13px;width:12px;height:12px}
.ip .sb{background:#121212;height:57px;font-size:18px}
.ip .hd{background:#121212;border-bottom:.5px solid rgba(255,255,255,.08)}.ip .hd b{font-size:18px}.ip .hd small{font-size:13px}.ip .hd .av{width:38px;height:38px}
.ip .in{background:#121212;border-top:.5px solid rgba(255,255,255,.08)}
.ip .ch{background-image:radial-gradient(rgba(255,255,255,.025) 1.2px,transparent 1.3px)}
.ip .bb{font-size:18px;line-height:1.3;border-radius:9px!important;margin:0 8px}
.ip .bb .t{font-size:11.5px}
.ip .bb::after{content:"";position:absolute;bottom:0;width:11px;height:15px;background:inherit;-webkit-mask-size:100% 100%}
.ip .me::after{right:-10px;-webkit-mask-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 16'><path d='M0 0C0 8 4 13 12 16H0Z'/></svg>")}
.ip .yo::after{left:-10px;-webkit-mask-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 16'><path d='M12 0C12 8 8 13 0 16H12Z'/></svg>")}
.ip .me{border-bottom-right-radius:0!important}.ip .yo{border-bottom-left-radius:0!important}
.floor{top:1690px}
.bot{top:1722px;gap:12px}.lb{font:600 24px/1 "Figtree";color:LB}
'''
E='<div class="e2e">🔒 Los mensajes y las llamadas están cifrados de extremo a extremo.</div><span class="dt">Hoy</span>'
for f,frame,sh,btn,lb in [
 ('celular-1.html','linear-gradient(90deg,#8a867f 0%,#c9c5be 5%,#a8a49d 12%,#8f8b85 50%,#a8a49d 88%,#c9c5be 95%,#8a867f 100%)','rgba(0,0,0,.7)','linear-gradient(90deg,#7c7973,#c2beb7,#7c7973)','#A1A1A6'),
 ('celular-2.html','linear-gradient(90deg,#2a2a2c 0%,#5b5b5f 5%,#3a3a3d 12%,#2b2b2d 50%,#3a3a3d 88%,#5b5b5f 95%,#2a2a2c 100%)','rgba(90,50,0,.45)','linear-gradient(90deg,#1e1e20,#5a5a5e,#1e1e20)','#3B2A05')]:
    s=open(f).read()
    if '/* consejo 12-08' not in s:
        fx=FIX.replace('FRAME',frame).replace('SH',sh).replace('BTN',btn).replace('LB',lb)
        i=s.rindex('</style>'); s=s[:i]+fx+s[i:]
        s=s.replace(E,'<span class="dt">Hoy</span><div class="e2e">🔒 Los mensajes y las llamadas están cifrados de extremo a extremo.</div>')
        s=s.replace('<div class="bot"><div class="num">','<div class="bot"><div class="lb">WhatsApp de Clientia Tech · empresa hondureña</div><div class="num">')
    open(f,'w').write(s)
