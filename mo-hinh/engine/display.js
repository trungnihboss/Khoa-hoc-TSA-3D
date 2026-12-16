(function(g){
'use strict';
const {modes,kById}=g.TSAKeys;
const escape=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
const math=body=>'<math xmlns="http://www.w3.org/1998/Math/MathML" display="inline"><mstyle displaystyle="true">'+body+'</mstyle></math>';
const row=s=>'<mrow>'+s+'</mrow>';
const txt=(s,i=null,tag='mtext')=>'<'+tag+(i!=null?' data-at="'+i+'"':'')+'>'+escape(s)+'</'+tag+'>';
const symbol=(s,i)=>txt(s,i,'mo');
const placeholder=i=>'<mtext class="hole" data-at="'+i+'">□</mtext>';
const caret='<mspace class="caret" width="0.09em" height="0.83em" depth="0.16em"></mspace>';
const fraction=(a,b)=>'<mfrac>'+row(a)+row(b)+'</mfrac>';
const pow=(a,b)=>'<msup>'+row(a)+row(b)+'</msup>';
function natural(source,pos=-1,line=false){
  const text=String(source),blocks=g.TSAEditor.blocks(text);
  const byIndex=new Map(blocks.filter(b=>!line&&b.close<text.length).map(b=>[b.from,b]));
  let did=false;
  function cursor(i){if(i===pos&&!did){did=true;return caret}return ''}
  function render(a,b,depth){
    if(depth>40)return txt(text.slice(a,b),b);
    const parts=[];
    for(let i=a;i<b;){
      const f=byIndex.get(i);
      const cp=cursor(i);
      if(f&&f.close<=b){
        const args=f.points.slice(1).map((end,j)=>render(f.points[j]+1,end,depth+1));
        const [x='',y='',z='']=args;
        const fn=f.name,delim=(l,r)=>symbol(l,i)+args.join(symbol(','))+symbol(r,f.close+1);
        let body;
        if(fn==='frac')body=fraction(x,y);
        else if(fn==='mixed')body=x+fraction(y,z);
        else if(fn==='sqrt')body='<msqrt>'+x+'</msqrt>';
        else if(fn==='root'||fn==='cbrt')body='<mroot>'+row(fn==='root'?y:x)+row(fn==='root'?x:txt('3'))+'</mroot>';
        else if(fn==='^'){body=pow((parts.pop()||'')+cp,x)}
        else if(fn==='abs')body=delim('|','|');
        else if(fn==='log'&&y)body='<msub>'+txt('log',i+4)+row(x)+'</msub>'+symbol('(')+y+symbol(')');
        else if(fn==='sum'||fn==='prod'||fn==='integral'){
          const op=fn==='sum'?'∑':fn==='prod'?'∏':'∫',tag=fn==='integral'?'msubsup':'munderover';
          body='<'+tag+'>'+symbol(op,f.open+1)+row((op==='∫'?'':txt('x='))+y)+row(z)+'</'+tag+'>'+row(x)+(op==='∫'?txt(' dx'):'');
        }else if(fn==='diff')body=fraction(txt('d'),txt('dx'))+symbol('(')+x+symbol(')')+'<msub>'+symbol('|')+row(txt('x=')+y)+'</msub>';
        else if(fn==='repeat')body='<mover accent="true">'+row(x)+symbol('¯')+'</mover>';
        else body=(fn?(/^a(sin|cos|tan)h?$/.test(fn)?pow(txt(fn.slice(1),f.open+1),txt('−1')):txt(fn,f.open+1)):'')+delim('(',')');
        parts.push((fn==='^'?'':cp)+'<mrow data-at="'+(f.open+1)+'">'+body+'</mrow>');
        i=f.close+1;
      }else{
        let token=text[i],size=1,part;
        if(!line&&token==='^'&&/[\d]/.test(text[i+1]||'')){
          const n=text.slice(i+1,b).match(/^\d+/)[0];size=n.length+1;
          part=pow((parts.pop()||'')+cp,txt(n,i+size,'mn'));
          parts.push(part);i+=size;continue;
        }
        if(!line&&token==='√'&&/\d/.test(text[i+1]||'')){
          const num=text.slice(i+1,b).match(/^\d+/)[0];size=1+num.length;part='<msqrt>'+txt(num,i+size,'mn')+'</msqrt>';
        }
        if(!part){
          const special=text.slice(i,b).match(/^(?:PreAns|Ans|nPr|nCr|÷R|pi)/);
          if(special&&!(pos>i&&pos<i+special[0].length)){token=special[0];size=token.length}
          const mapped=({'-':'−','*':'×','pi':'π'})[token]||token;
          part=txt(mapped,i+size,/[+*/÷×=−∠<>−]/.test(mapped)?'mo':/^\d+$/.test(mapped)?'mn':/^[xyzi]$/.test(mapped)?'mi':'mtext');
        }
        parts.push(cp+part);i+=size;
      }
    }
    const tail=cursor(b);
    return parts.join('')+tail+(a===b&&depth>0?placeholder(a):'');
  }
  return math(row(render(0,text.length,0)));
}
function answer(value,line=false){
  const s=String(value);
  if(!line){
    const m=s.match(/^(-?)(?:(\d+) )?([\d√π]+)\/(\d+)$/);
    if(m)return math((m[1]?symbol('−'):'')+(m[2]?txt(m[2]):'')+fraction(m[3].split(/(√\d+)/).filter(Boolean).map(v=>v.startsWith('√')?'<msqrt>'+txt(v.slice(1))+'</msqrt>':txt(v)).join(''),txt(m[4])));
    const ex=s.match(/^(-?[\d.,]+)e([+\-]?\d+)$/i);
    if(ex)return math(txt(ex[1])+symbol('×')+pow(txt('10'),txt(String(Number(ex[2])))));
  }
  return natural(s,-1,line);
}
function keyHTML(k){
  const name=k.id,kind=['SHIFT','ALPHA','MENU','ON'].includes(name)?'round':/^(LEFT|RIGHT|UP|DOWN)$/.test(name)?'arrow':name==='AC'||name==='DEL'?'clear':name==='='?'equal':'';
  const label=name==='frac'?'<span class="fracIcon">▭<b></b>▭</span>':name==='x^□'?'x<sup>□</sup>':name==='∫'?'∫<small>ₐᵇ</small>':name==='log'?'log<sub>□</sub>':escape(k.label);
  const desc=[k.label,k.shift?'SHIFT '+k.shift:'',k.alpha?'ALPHA '+k.alpha:'',k.base].filter(Boolean).join(' · ');
    const top=kind==='round'?'<strong>'+escape(name)+'</strong><span>'+escape(k.shift)+'</span>':'<span>'+escape(k.shift)+'</span><em>'+escape(k.alpha)+'</em><i>'+escape(k.base)+'</i>';
    return '<button type="button" data-key="'+escape(name)+'" class="key '+kind+'" aria-label="'+escape(k.label)+'" title="'+escape(desc)+'"><span class="legends">'+top+'</span><span class="cap">'+(kind==='round'?'':label)+'</span></button>';
}
function buildKeys(){
  const keys=g.TSAKeys.keys,slice=(a,b)=>keys.slice(a,b).map(keyHTML).join('');
  return '<div class="headKeys">'+slice(0,2)+slice(8,10)+'<div class="dpad">'+slice(2,6)+'</div>'+slice(6,8)+slice(10,12)+'</div>'+
    '<div class="sciences">'+slice(12,30)+'</div><div class="numbers">'+slice(30)+'</div>';
}
function screen(m){
  const s=m.s,t=s.settings;
  if(!s.power)return {status:'',expr:'',result:'',label:'Tắt'};
  const mode=modes.find(x=>x.id===s.mode);
  const names=['Calculate','Complex','Base-N','Matrix','Vector','Statistics','Distribution','Table','Equation','Inequality','Verify','Ratio'];
  const modeName=mode?(t.language==='EN'?names[modes.indexOf(mode)]:mode.name):'Bảng tính';
  const status='<span class="smallMode">'+escape(modeName)+'</span><span class="flags">'+[
    s.modifier,g.TSAMemory.raw(s.memory.M)?'M':'',s.editor.overwrite?'OVR':'',s.editor.wrapNext?'INS':'',t.io.startsWith('Math')?'▤':'L',s.mode==='complex'?t.polar?'∠':'i':'',
    s.mode==='base'?({2:'BIN',8:'OCT',10:'DEC',16:'HEX'})[s.base]:t.angle,t.format.startsWith('NORM')?'':t.format,t.eng?'E':'',s.statements.length?'▸':s.history.length?'▴':''].filter(Boolean).map(escape).join('  ')+'</span>';
  let expr='',result='',type='',label='';
  const line=t.io.startsWith('Line'),p=s.prompt;
  if(s.menu){
    const menu=s.menu,start=g.TSAMenu.offset(menu),visible=menu.items.slice(start,start+menu.per);
    type='menu';
    const items=visible.map((it,j)=>{
      const i=start+j,text=menu.main?modes[i].icon:it.label;
      return '<button class="'+(i===menu.index?'selected':'')+'" data-menu="'+i+'"><small>'+escape(g.TSAMenu.code(menu,i))+'</small> '+escape(text)+'</button>';
    });
    expr='<div class="lcd-menu '+(menu.main?'mainmenu':'')+'" style="--cols:'+menu.cols+'">'+items.join('')+'</div>';
    result=escape(menu.main?g.TSAMenu.code(menu,menu.index)+' · '+(t.language==='EN'?names[menu.index]:menu.items[menu.index].label):menu.title)+(menu.items.length>menu.per?'   ↕':'');
    label=menu.title+' '+menu.items[menu.index].label;
  }else if(s.error){
    type='error';expr='<span>'+escape(s.error.split(' — ')[0])+'</span>';result='◀ ▶ sửa   ·   AC xóa';label=s.error;
  }else if(p){
    type='prompt';
    const k=p.free[p.index],prompt=p.type==='solve'&&p.target===k?'Giá trị đầu '+k:k;
    expr='<span class="prompt-expr">'+natural(p.expr,-1,line)+'</span>';
    result=escape(prompt)+' = '+(s.editor.text?natural(s.editor.text,s.editor.pos,line):'<span class="chosen">'+escape(g.TSAMemory.exact(s.memory[k]))+'</span>');
    label=prompt+' '+(s.editor.text||g.TSAMemory.exact(s.memory[k]));
  }else if(s.form){
    const f=s.form,field=f.fields[f.index];type='form';
    if(s.finished){
      const lines=s.result.text.split('\n');
      expr=escape((g.TSAForms.choices[s.mode]?.[f.op]||modeName)+'  '+(lines.length>1?(f.display+1)+'/'+lines.length+' ↕':''));
      result=escape(lines[f.display]||'');label=lines[f.display];
    }else{
      expr=escape(field.name)+'   '+(f.index+1)+'/'+f.fields.length;
      result=natural(s.editor.text,s.editor.pos,line);label=field.name+' '+s.editor.text;
    }
  }else{
    expr=natural(s.editor.text,s.finished?-1:s.editor.pos,line);
    if(s.finished){
      const ans=m.display();
      if(ans.includes('\n')){type='two';result=ans.split('\n').map(escape).join('<br>')}
      else result=answer(ans,line);
    }
    label=s.editor.text+(s.finished?' = '+m.display():'');
  }
  return {status,expr,result,type,label};
}
g.TSADisplay={escape,natural,answer,buildKeys,screen};
})(globalThis);
