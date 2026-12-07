import { createRemoteJWKSet, jwtVerify, SignJWT, importPKCS8 } from 'jose';

const project = 'harzafi---fsl';
const signer = 'fsl-passkeys@harzafi---fsl.iam.gserviceaccount.com';
const oauth = 'https://oauth2.googleapis.com/token';
const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));

export function firebaseIdentity(env) {
    let privateKey, access;
    async function sign(claims, audience, lifetime) {
        privateKey ||= importPKCS8(env.FSL_SIGNING_KEY, 'RS256');
        return new SignJWT(claims).setProtectedHeader({alg:'RS256',typ:'JWT'}).setIssuer(signer)
            .setAudience(audience).setIssuedAt().setExpirationTime(lifetime).sign(await privateKey);
    }
    async function getUser(uid) {
        if (!access || access.until < Date.now()) {
            const assertion = await sign({scope:'https://www.googleapis.com/auth/cloud-platform'}, oauth, '5m');
            const r = await fetch(oauth, {method:'POST', body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion})});
            if (!r.ok) throw Error('OAuth unavailable');
            const body = await r.json();
            access = {token:body.access_token, until:Date.now()+(body.expires_in-60)*1000};
        }
        const r = await fetch('https://identitytoolkit.googleapis.com/v1/projects/'+project+'/accounts:lookup', {
            method:'POST', headers:{Authorization:'Bearer '+access.token, 'Content-Type':'application/json'},
            body:JSON.stringify({localId:[uid]})});
        if (!r.ok) throw Error('Account lookup unavailable');
        const user = (await r.json()).users?.[0];
        if (!user || user.localId !== uid || user.disabled) throw Object.assign(Error('Account unavailable'),{status:403});
        return {...user,uid};
    }
    return {
        getUser,
        async verifyIdToken(token) {
            const {payload} = await jwtVerify(token, keys, {algorithms:['RS256'], issuer:'https://securetoken.google.com/'+project, audience:project, requiredClaims:['exp','iat','auth_time','sub']});
            const user = await getUser(payload.sub);
            if (Number(user.validSince || 0)>payload.auth_time || user.email !== payload.email) throw Error('Revoked');
            return {...payload,uid:user.uid};
        },
        createCustomToken(uid) {
            return sign({uid,sub:signer},'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit','3m');
        }
    };
}
