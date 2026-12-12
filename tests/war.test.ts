import {describe,expect,it} from 'vitest'
import {Entity, Point, World, dist, live, spawn} from '../src/model'
import {command,createWorld,step} from '../src/sim'
import {altar,fall,forecast,inherit,offer,survivors} from '../src/ritual'
import {costOfReturn,finishes} from '../src/military'
import {cmdWar,tickWar} from '../src/war'
import {companies,order,recruit,train} from '../src/companies'
import {encodeSnapshot,decodeSnapshot} from '../src/snapshot'
import {count} from '../src/stock'

function fixture(n=3,s=0){
  const w=createWorld({seed:'return-720'});w.routes=[]
  const f=w.factions.p,t=w.entities[f.temple],g=w.entities[f.god]
  const dots=Array.from({length:n+s},(_,i)=>spawn(w,{kind:'dot',name:'Citizen '+i,x:0,y:0,owner:'p',home:t.id,role:i<n?'auto':'soldier',maxHp:i<n?12:24}))
  return {w,t,f,g,dots}
}
function pass(w:World,n:number){while(n-->0){w.tick++;altar(w,w.factions.p)}}
describe('Ritual',()=>{
  it('uses exact integer quota and single-file time, including population pressure',()=>{
    expect(costOfReturn(60,160)).toMatchObject({q:24,d:1128})
    expect(costOfReturn(10,200)).toMatchObject({q:24,d:1128})
    expect(costOfReturn(0,0)).toMatchObject({q:1,d:507})
    expect(costOfReturn(6,20).q).toBe(3)
    expect(finishes(Array(24).fill(120)).at(-1)).toBe(528)
    expect(finishes([720,...Array(23).fill(0)]).at(-1)).toBe(1128)
  })
  it.each([720,721])('resolves last arrival at tick %i without a free service tick',time=>{
    const {w,f,dots,g}=fixture(60,100)
    dots[0].x=12+time*55/20
    fall(w,f)
    expect(f.ritual.remaining).toBe(1128)
    for(let i=0;i<24;i++)expect(command(w,'offer',{target:dots[i].id,death:0})).toBe('')
    pass(w,1127)
    expect(f.state).toBe('Fallen')
    expect(f.ritual.offered).toBe(23)
    pass(w,1)
    expect(f.state).toBe(time===720?'Reviving':'Extinct')
    if(time===720){
      pass(w,30)
      expect(f.state).toBe('Alive')
      expect(g.id).toBe(f.god)
      expect(g.hp).toBe(128)
      expect(forecast(w,f).c).toBe(36)
    }
  })
  it.each([[0,0],[10,190]])('ends immediately with %i civilians and %i troops', (c,s)=>{
    const {w,f}=fixture(c,s)
    fall(w,f);expect(f.state).toBe('Extinct')
    expect(f.ritual.cause).toBe('Too few civilians remain.')
    expect(f.ritual.remaining).toBe(costOfReturn(c,c+s).d)
    expect(live(w,'p').filter(e=>e.survivor)).toHaveLength(c+s)
  })
  it('isolates prayer from other commands, enforces identity, drops cargo and never substitutes',()=>{
    const {w,f,dots:[a,b,c]}=fixture(5,2)
    a.x=100;a.role='pray';a.inv=[{g:'A',n:1,origin:a.home,owner:'p'}]
    fall(w,f)
    expect(f.ritual.offered).toBe(0)
    expect(command(w,'move',{x:5,y:5})).toBeTruthy()
    expect(command(w,'offer',{target:a.id,death:-1})).toBeTruthy()
    expect(command(w,'offer',{target:a.id,death:0})).toBe('')
    expect(command(w,'offer',{target:a.id,death:0})).toBeTruthy()
    expect(a.inv).toEqual([])
    expect(live(w).find(e=>e.kind==='cache')?.inv[0].n).toBe(1)
    expect(command(w,'offer',{target:b.id,death:0})).toBe('')
    expect(command(w,'offer',{target:c.id,death:0})).toBeTruthy()
    pass(w,30);expect(b.dead).toBe(false)
    a.dead=true
    pass(w,17);expect(b.dead).toBe(false);pass(w,1)
    expect(b.offered).toBe(true)
    expect(f.ritual.queue).toHaveLength(0)
    expect(command(w,'offer',{target:c.id,death:0})).toBe('')
    pass(w,17)
    expect(f.state).toBe('Reviving')
    expect(f.ritual.offered).toBe(2)
    expect(f.ritual.lost).toEqual([a.id])
  })
  it('restores partial service and lets destruction beat a simultaneous last offering',()=>{
    const {w,f,t,dots:[a]}=fixture(1)
    fall(w,f);offer(w,f,a.id,0);pass(w,16)
    const loaded=decodeSnapshot(encodeSnapshot(w)).world
    t.hp=0;pass(w,1)
    expect(f.state).toBe('Extinct')
    expect(a.dead).toBe(false)
    pass(loaded,1)
    expect(loaded.factions.p.state).toBe('Reviving')
    expect(loaded.entities[a.id].offered).toBe(true)
  })
  it('continues a distant valid walk even if mathematical travel time exceeds deadline',()=>{
    const {w,f,dots:[a]}=fixture(1)
    a.x=4000
    expect(forecast(w,f).reach).toBe(0)
    fall(w,f);offer(w,f,a.id,0);pass(w,506)
    expect(f.state).toBe('Fallen')
    expect(f.ritual.queue.length).toBe(1)
    pass(w,1)
    expect(f.state).toBe('Extinct')
  })
  it('gives an AI one individual every 20 ticks using the same altar',()=>{
    const {w}=fixture()
    const f=w.factions.r1,t=w.entities[f.temple]
    for(let i=0;i<3;i++)spawn(w,{kind:'dot',owner:f.id,home:t.id,x:t.x,y:t.y})
    fall(w,f)
    for(let i=1;i<=57;i++){
      w.tick++;altar(w,f)
      if(i===19)expect(f.ritual.queue).toHaveLength(0)
      if(i===20)expect(f.ritual.queue).toHaveLength(1)
      if(i===37)expect(f.ritual.offered).toBe(1)
    }
    expect(f.state).toBe('Reviving')
  })
})
describe('Companies',()=>{
  it('uses delivered materials, respects a reserve, and preserves a veteran on demobilization',()=>{
    const {w,f,dots:[e]}=fixture(2)
    f.age=2
    const b=spawn(w,{kind:'building',type:'training',owner:f.id,home:f.temple,x:0,y:0,inv:[{g:'A',n:6,owner:f.id,origin:f.temple},{g:'B',n:3,owner:f.id,origin:f.temple},{g:'E',n:1,owner:f.id,origin:f.temple}]})
    const advance=(n:number)=>{while(n-->0){w.tick++;train(w,live(w))}}
    expect(recruit(w,f,b.id,[e.id],2)).toBeTruthy()
    expect(recruit(w,f,b.id,[e.id],1)).toBe('')
    advance(120);expect(e.role).toBe('training')
    b.powered=false;advance(240);expect(e.role).toBe('training')
    b.powered=true;advance(120);expect(e.role).toBe('soldier')
    expect(count(b.inv,'A')).toBe(4)
    expect(cmdWar(w,f,'refit',{target:e.id})).toBeTruthy()
    e.xp=100
    for(let i=1;i<=3;i++){
      expect(cmdWar(w,f,'refit',{target:e.id})).toBe('')
      advance(120);expect(e.rank).toBe(i)
    }
    expect(count(b.inv)).toBe(0)
    expect(cmdWar(w,f,'demobilize',{target:e.id})).toBe('')
    advance(120)
    expect(e.role).toBe('auto');expect(e.rank).toBe(3);expect(e.xp).toBe(100)
    expect(f.veteranReturned).toBe(w.tick)
  })
  it('replaces a fallen commander and withdraws at the stance limit',()=>{
    const {w,f,dots}=fixture(3)
    f.age=2
    const b=spawn(w,{kind:'building',type:'training',owner:f.id,home:f.temple,x:0,y:0,inv:[{g:'A',n:6,owner:f.id,origin:f.temple}]})
    expect(recruit(w,f,b.id,dots.map(e=>e.id),0)).toBe('')
    for(let i=0;i<=480;i++){w.tick++;tickWar(w)}
    const c=companies(f)[0]
    expect(c.members).toHaveLength(3)
    expect(order(w,f,c.id,'Secure','Cautious',{x:200,y:0})).toBe('')
    const old=c.commander!
    w.entities[old].dead=true
    w.tick++;tickWar(w)
    expect(c.commander).not.toBe(old)
    expect(c.order.objective).toBe('Rally')
    expect(c.report).toMatch(/1 lost/)
  })
  it('keeps an immune temple vulnerable only after the same-tick casualties have been counted',()=>{
    const {w,f,t,g,dots}=fixture(3)
    const other=w.entities[w.factions.r1.god]
    other.x=t.x;other.y=t.y;other.focus=t.id
    w.tick++;tickWar(w)
    expect(t.hp).toBe(1200)
    g.hp=0;dots[0].hp=0
    w.tick++;tickWar(w)
    expect(f.ritual.c).toBe(2)
    expect(f.ritual.remaining).toBe(f.ritual.d)
    other.nextShot=0;w.tick++;tickWar(w)
    expect(t.hp).toBe(1188)
  })
  it('leaves one relic and transfers a survivor only on physical arrival',()=>{
    const {w,f,g}=fixture(1),r=w.factions.r1,t=w.entities[r.temple]
    const e=spawn(w,{kind:'dot',x:t.x,y:t.y,home:t.id,owner:r.id,role:'soldier',xp:44})
    fall(w,r);expect(r.state).toBe('Extinct')
    g.x=t.x;g.y=t.y
    expect(inherit(w,f,t)).toBe('')
    expect(inherit(w,f,t)).toBeTruthy()
    expect(inherit(w,f,e)).toBe('')
    survivors(w,live(w))
    expect(e.owner).toBe(r.id)
    e.x=0;e.y=0;survivors(w,live(w))
    expect(e.owner).toBe(f.id)
    expect(e.role).toBe('auto');expect(e.xp).toBe(44)
  })
  it('restores control only after full resurrection in an ordinary simulation',()=>{
    const {w,f,g,dots:[a]}=fixture(1)
    g.hp=0;step(w)
    expect(f.state).toBe('Fallen')
    expect(command(w,'offer',{target:a.id,death:w.tick})).toBe('')
    for(let n=0;n<16;n++)step(w)
    expect(f.state).toBe('Fallen')
    step(w)
    expect(f.state).toBe('Reviving')
    for(let n=0;n<30;n++)step(w)
    expect(f.state).toBe('Alive')
    expect(command(w,'move',{x:300,y:0})).toBe('')
  })
})
