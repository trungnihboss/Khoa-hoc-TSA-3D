(function(g){
'use strict';
// [key id, printed key, SHIFT label, ALPHA label, Base-N alternate]
const key=(id,label=id,shift='',alpha='',base='')=>({id,label,shift,alpha,base});
const keys=[
  key('SHIFT'),key('ALPHA'),key('UP','▲'),key('LEFT','◀'),key('RIGHT','▶'),key('DOWN','▼'),key('MENU','MENU','SETUP'),key('ON'),
  key('OPTN'),key('CALC','CALC','SOLVE','='),key('∫','∫ₐᵇ','d/dx',':'),key('x','x','Σ','Π'),
  key('frac','▢/▢','a b/c','÷R'),key('√','√▢','³√','(▢)'),key('x²','x²','x³','','DEC'),key('x^□','x□','ⁿ√','','HEX'),key('log','logₐ▢','10ˣ','','BIN'),key('ln','ln','eˣ','','OCT'),
  key('(-)','(−)','log','A'),key('DMS','° ′ ″','FACT','B'),key('inv','x⁻¹','x!','C'),key('sin','sin','sin⁻¹','D'),key('cos','cos','cos⁻¹','E'),key('tan','tan','tan⁻¹','F'),
  key('STO','STO','RECALL'),key('ENG','ENG','∠ ←','i'),key('(','(','Abs','x'),key(')',')',',','y'),key('S⇔D','S⇔D','a⇔d','z'),key('M+','M+','M−','M'),
  key('7','7','CONST'),key('8','8','CONV'),key('9','9','RESET'),key('DEL','DEL','INS','UNDO'),key('AC','AC','OFF'),
  key('4'),key('5'),key('6'),key('×','×','nPr','GCD'),key('÷','÷','nCr','LCM'),
  key('1'),key('2'),key('3'),key('+','+','Pol','Int'),key('−','−','Rec','Intg'),
  key('0','0','Rnd'),key('.','.','Ran#','RanInt'),key('EXP','×10ˣ','π','e'),key('Ans','Ans','%','PreAns'),key('=','=','≈')
];
const kById=Object.fromEntries(keys.map(k=>[k.id,k]));
const modes=[
  ['calc','Tính thường','＋−'],['complex','Số phức','a+bi'],['base','Cơ số N','₂10'],['matrix','Ma trận','[▦]'],
  ['vector','Vectơ','a⃗'],['stats','Thống kê','σₓ'],['dist','Phân phối','∩'],['table','Bảng giá trị','f(x)'],
  ['equation','PT / Hệ PT','x²'],['inequality','Bất PT','x>'],['verify','Kiểm tra','≟'],['ratio','Tỉ lệ','a:b']
].map(([id,name,icon],i)=>({id,name,icon,code:(i+1).toString(16).toUpperCase()}));
// CODATA 2014 values, matching the version identified in Casio's manual.
const constants={
  'Phổ quát':{h:6.626070040e-34,'ℏ':1.0545718e-34,'c₀':299792458,'ε₀':8.854187817e-12,'μ₀':1.2566370614e-6,'Z₀':376.730313461,G:6.67408e-11,'ℓₚ':1.616229e-35,'tₚ':5.39116e-44},
  'Điện từ':{'μN':5.050783699e-27,'μB':9.274009994e-24,e:1.6021766208e-19,'Φ₀':2.067833831e-15,'G₀':7.748091731e-5,'KJ':483597.8525e9,'RK':25812.8074555},
  'Nguyên tử':{'mₚ':1.672621898e-27,'mₙ':1.674927471e-27,'mₑ':9.10938356e-31,'mμ':1.883531594e-28,'a₀':.52917721067e-10,α:7.2973525664e-3,'rₑ':2.8179403227e-15,'λc':2.4263102367e-12,'γₚ':2.675221900e8,'λcₚ':1.32140985396e-15,'λcₙ':1.31959090481e-15,'R∞':10973731.568508,'μₚ':1.4106067873e-26,'μₑ':-928.476462e-26,'μₙ':-.9662365e-26,'μμ':-4.49044826e-26,'mτ':3.16747e-27},
  'Lý hóa':{u:1.66053904e-27,F:96485.33289,'Nᴀ':6.022140857e23,k:1.38064852e-23,Vm:22.710947e-3,R:8.3144598,c1:3.74177179e-16,c2:1.43877736e-2,σ:5.670367e-8},
  'Quy ước':{g:9.80665,atm:101325,'RK-90':25812.807,'KJ-90':483597.9e9},'Khác':{t:273.15}
};
const conversions={
  'Chiều dài':[['in','cm',2.54],['ft','m',.3048],['yd','m',.9144],['mi','km',1.609344],['nmi','m',1852],['pc','km',3.085678e13]],
  'Diện tích':[['acre','m²',4046.856]],'Thể tích':[['gal US','L',3.785412],['gal UK','L',4.54609]],
  'Khối lượng':[['oz','g',28.34952],['lb','kg',.4535924]],'Vận tốc':[['km/h','m/s',1/3.6]],
  'Áp suất':[['atm','Pa',101325],['mmHg','Pa',133.3224],['kgf/cm²','Pa',98066.5],['psi','kPa',6.894757]],
  'Năng lượng':[['kgf·m','J',9.80665],['J','cal',1/4.1858]],'Công suất':[['hp','kW',.7457]],'Nhiệt độ':[['°F','°C',5/9,-32]]
};
const aliases={'*':'×','/':'÷','-':'−','^':'x^□','sqrt':'√','x^2':'x²','RCL':'RECALL','SD':'S⇔D','S-D':'S⇔D',
  ArrowUp:'UP',ArrowDown:'DOWN',ArrowRight:'RIGHT',ArrowLeft:'LEFT',Enter:'=',Backspace:'DEL',Escape:'AC',Delete:'DEL',F2:'MENU'};
const variables=['A','B','C','D','E','F','x','y','z','M'];
const eng={'f':-15,'p':-12,'n':-9,'μ':-6,'m':-3,'k':3,'M':6,'G':9,'T':12,'P':15,'E':18};
g.TSAKeys={keys,kById,modes,constants,conversions,aliases,variables,eng};
})(globalThis);
