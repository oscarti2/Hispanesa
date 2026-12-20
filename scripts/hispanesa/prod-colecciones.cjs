// Imprime las colecciones raíz de producción (una por línea). Solo lectura.
const admin = require('firebase-admin');
const { getFirestore } = require('firebase-admin/firestore');
const db = getFirestore(admin.initializeApp({ projectId: 'ai-studio-applet-webapp-cdd3a' }), 'baffer-main');
(async () => {
  const roots = await db.listCollections();
  console.log(roots.map(c => c.id).join('\n'));
  process.exit(0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
