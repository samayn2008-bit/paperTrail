import {randomUUID} from 'node:crypto';
import {limits,investigate} from './research.mjs';
import {providerConfig,createModel} from './provider.mjs';
import {academicClient} from './literature.mjs';

export function researchEndpoint(apiKey,env=process.env,fetchImpl=fetch) {
  const config=providerConfig(env);
  const model=config && createModel(config,fetchImpl);
  const client=academicClient(apiKey,fetchImpl);
  const sessions=new Map();
  let busy=false,started=0,count=0;
  return async function handle(req,res,send) {
    if (req.method==='GET') return send(res,200,{enabled:!!model});
    if (!model) return send(res,503,{error:'Research model unavailable. Use Quick Search.'});
    const h=req.headers;
    if (req.method!=='POST'||h['content-type']!=='application/json'||h['x-papertrail']!=='research'||
        !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(h.host||'')||
        (h.origin && h.origin!=='http://'+h.host)) return send(res,403,{error:'Local requests only.'});
    let body;
    try {
      let size=0;
      const chunks=[];
      for await (const chunk of req) {
        size+=chunk.length;
        if (size>8000) throw Error();
        chunks.push(chunk);
      }
      body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (typeof body.question!=='string'||!body.question.trim()||body.question.length>1200||
        !['analysis','deep'].includes(body.mode)||typeof body.anchor!=='string'||!/^W\d{1,16}$/.test(body.anchor)||
        Object.keys(body).some(k=>!['question','mode','anchor','session'].includes(k))) throw Error();
    } catch {return send(res,400,{error:'Invalid research request.'});}
    const now=Date.now();
    for (const [id,item] of sessions) if (item.expires<now) sessions.delete(id);
    const previous=sessions.get(body.session);
    if (body.session && (!previous||previous.anchor!==body.anchor)) return send(res,409,{error:'Conversation expired. Start a new investigation.'});
    if (now-started>=60000) {count=0;started=now;}
    if (busy||count>=5) return send(res,429,{error:'Research is busy. Try again shortly.'});
    count++;busy=true;
    const controller=new AbortController();
    const budget=limits(body.mode,env);
    const timer=setTimeout(()=>controller.abort(),budget.seconds*1000);
    res.on('close',()=>controller.abort());
    res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    const emit=event=>{if(!res.destroyed)res.write(JSON.stringify(event)+'\n');};
    try {
      const result=await investigate({...body,previous,model,client,signal:controller.signal,budget,emit});
      controller.signal.throwIfAborted();
      const id=randomUUID();
      if (sessions.size>=8) sessions.delete(sessions.keys().next().value);
      if (body.session) sessions.delete(body.session);
      sessions.set(id,{...result.session,expires:Date.now()+1800000});
      emit({type:'report',session:id,report:result.report});
    } catch {
      emit({type:'error',message:controller.signal.aborted?'Research stopped or time limit reached.':'Could not complete this investigation.'});
    } finally {
      clearTimeout(timer);
      busy=false;
      res.end();
    }
  };
}
