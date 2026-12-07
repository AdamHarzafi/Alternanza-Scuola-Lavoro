import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { passkeyService } from './service.mjs';

const origin = new URL(process.env.FSL_ORIGIN || 'https://adamharzafi.github.io').origin;
const database = process.env.PASSKEYS_DATABASE;
if (!database) throw new Error('Imposta PASSKEYS_DATABASE su un file SQLite persistente fuori dalla directory pubblica.');
const admin = initializeApp({ projectId: 'harzafi---fsl', credential: applicationDefault() });
const app = passkeyService({ origin, database, identity:getAuth(admin) });
app.listen(Number(process.env.PORT || 8787), process.env.HOST || '127.0.0.1');
