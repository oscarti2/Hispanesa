// Copia todas las colecciones raíz de producción (baffer-main) a hispanesabd con el Admin SDK.
// Respeta las exenciones de índice (a diferencia de la importación gestionada) y permite campos grandes.
// Solo lectura sobre producción; escribe únicamente en hispanesabd.
const admin = require('firebase-admin');
const { getFirestore } = require('firebase-admin/firestore');
const prodApp = admin.initializeApp({ projectId: 'ai-studio-applet-webapp-cdd3a' }, 'prod');
const hisApp = admin.initializeApp({ projectId: 'hispanesa' }, 'his');
const prod = getFirestore(prodApp, 'baffer-main');
const his = getFirestore(hisApp, 'hispanesabd');

async function copiarColeccion(ref, destPath) {
  const snap = await ref.get();
  let n = 0, subs = 0;
  const writer = his.bulkWriter();
  writer.onWriteError((err) => { if (err.failedAttempts < 5) return true; console.error('  write err', err.documentRef.path, err.message.slice(0,80)); return false; });
  for (const d of snap.docs) {
    const dest = his.doc(`${destPath}/${d.id}`);
    writer.set(dest, d.data());
    n++;
  }
  await writer.close();
  return n + subs;
}

(async () => {
  const roots = await prod.listCollections();
  let total = 0;
  for (const c of roots) {
    const n = await copiarColeccion(c, c.id);
    total += n;
    console.log(`  ${c.id}: ${n} docs`);
  }
  console.log('TOTAL COPIADO: ' + total + ' documentos');
  process.exit(0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
