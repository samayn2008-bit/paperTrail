import {setTimeout as delay} from 'node:timers/promises';

// The operator chooses the exact endpoint. No model-generated URLs are accepted.
export function providerConfig(env) {
  const protocol=env.RESEARCH_PROTOCOL || 'chat';
  if (!env.RESEARCH_ENDPOINT || !env.RESEARCH_MODEL || !['chat','messages'].includes(protocol)) return null;
  try {
    const url=new URL(env.RESEARCH_ENDPOINT);
    const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash ||
        (url.protocol!=='https:' && !(local && url.protocol==='http:')) ||
        (!local && !env.RESEARCH_API_KEY)) return null;
    return {url,model:env.RESEARCH_MODEL,key:env.RESEARCH_API_KEY,protocol};
  } catch { return null; }
}

export async function readBounded(response,max) {
  const chunks=[];
  let n=0;
  for await (const chunk of response.body) {
    n+=chunk.length;
    if (n>max) throw Error('Response too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function fetchBounded(fetchImpl,url,options,signal,max,timeout,charge) {
  for (let attempt=0;attempt<2;attempt++) {
    signal.throwIfAborted();
    charge();
    try {
      const res=await fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(timeout)])});
      if (res.ok) return await readBounded(res,max);
      await res.body?.cancel();
      const retry=Number(res.headers.get('retry-after'));
      if (attempt || (res.status!==429 && res.status<500) || !Number.isFinite(retry) || retry>3)
        throw Object.assign(Error('Upstream unavailable'),{status:res.status});
      await delay(Math.max(500,retry*1000),undefined,{signal});
    } catch(e) {
      if (e.status || attempt || options.method==='POST' || !(e instanceof TypeError)) throw e;
      await delay(450,undefined,{signal});
    }
  }
  throw Error('Upstream unavailable');
}

// One JSON decision per turn. Only the orchestrator can dispatch a tool.
export function createModel(config,fetchImpl=fetch) {
  return async function complete(system,data,limit,signal,usage) {
    const messagesApi=config.protocol==='messages';
    const content=JSON.stringify(data);
    const headers={'Content-Type':'application/json'};
    const payload={model:config.model,max_tokens:limit,messages:[{role:'user',content}]};
    if (messagesApi) {
      headers['anthropic-version']='2023-06-01';
      if (config.key) headers['x-api-key']=config.key;
      payload.system=system;
    } else {
      if (config.key) headers.Authorization='Bearer '+config.key;
      payload.messages.unshift({role:'system',content:system});
    }
    const reserve=Buffer.byteLength(system)+Buffer.byteLength(content)+limit+128;
    const raw=await fetchBounded(fetchImpl,config.url,{method:'POST',headers,body:JSON.stringify(payload)},signal,256000,30000,()=>{
      // Reserve against the budget before sending, including retries.
      if (usage.remaining<reserve) throw Error('Token budget exhausted');
      usage.remaining-=reserve;
      usage.modelCalls++;
    });
    const response=JSON.parse(raw);
    const tokens=response.usage?.total_tokens ?? (response.usage?.input_tokens+response.usage?.output_tokens);
    if (Number.isSafeInteger(tokens) && tokens>0) {
      usage.reportedTokens+=tokens;
      usage.remaining+=reserve-tokens;
    }
    else usage.missingUsage=true;
    const text=messagesApi?response.content?.find(c=>c.type==='text')?.text:response.choices?.[0]?.message?.content;
    if (typeof text!=='string') throw Error('Missing model response');
    return JSON.parse(text.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\x60{3}$/,''));
  };
}
