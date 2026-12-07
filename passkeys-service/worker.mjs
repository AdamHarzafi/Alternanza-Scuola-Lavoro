import { DurableObject } from 'cloudflare:workers';
import { schema, registerRoutes } from './routes.mjs';
import { firebaseIdentity } from './firebase-worker.mjs';

export class PasskeyRegistry extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
        this.routes = new Map();
        const sql = ctx.storage.sql;
        sql.exec(schema);
        const bindings = args => args.map(value => ArrayBuffer.isView(value)
            ? value.buffer.slice(value.byteOffset,value.byteOffset + value.byteLength) : value);
        const db = {
            transaction: fn => ctx.storage.transactionSync(fn),
            prepare: query => ({
                run: (...args) => ({changes:sql.exec(query,...bindings(args)).rowsWritten}),
                all: (...args) => sql.exec(query,...args).toArray(),
                get: (...args) => sql.exec(query,...args).toArray()[0]
            })
        };
        registerRoutes((path,handler)=>this.routes.set(path,handler), db, firebaseIdentity(env), env.FSL_ORIGIN);
    }
    async fetch(request) {
        const path = new URL(request.url).pathname;
        const handler = this.routes.get(path);
        if (!handler) return new Response(null,{status:404});
        try {
            const body = await request.json();
            if (!body || typeof body !== 'object') return new Response(null,{status:400});
            let result;
            await handler({body,get:name=>request.headers.get(name)}, {
                json:value=>{result=Response.json(value);},
                sendStatus:status=>{result=new Response(null,{status});}
            });
            return result;
        } catch(error) {
            return Response.json({error:'request_failed'},{status:error.status || 503});
        }
    }
}

export default {
    async fetch(request,env) {
        const path = new URL(request.url).pathname;
        if (path === '/health' && request.method === 'GET') return Response.json({ready:Boolean(env.FSL_SIGNING_KEY)}, {headers:{'Cache-Control':'no-store'}});
        if (request.headers.get('Origin') !== env.FSL_ORIGIN) return new Response(null,{status:403});
        const headers = {'Access-Control-Allow-Origin':env.FSL_ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS',
            'Access-Control-Allow-Headers':'Content-Type, Authorization','Cache-Control':'no-store',Vary:'Origin'};
        if(request.method === 'OPTIONS') return new Response(null,{status:204,headers});
        if (request.method !== 'POST' || !request.headers.get('Content-Type')?.startsWith('application/json')) return new Response(null,{status:415,headers});
        if (!env.FSL_SIGNING_KEY) return new Response(null,{status:503,headers});
        const key = request.headers.get('CF-Connecting-IP') || 'local';
        if (!(await env.REQUEST_LIMIT.limit({key})).success || (path.endsWith('/start') && !(await env.START_LIMIT.limit({key})).success)) return new Response(null,{status:429,headers});
        const length = Number(request.headers.get('Content-Length') || 0);
        if (!length || length>32768) return new Response(null,{status:413,headers});
        const registry = env.REGISTRY.get(env.REGISTRY.idFromName('harzafi-fsl-v1'));
        const response = await registry.fetch(request);
        return new Response(response.body,{status:response.status,headers:{...headers,'Content-Type':'application/json'}});
    }
};
