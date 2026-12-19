/**
 * Crea (o promueve) un Súper-Admin en Hispanesa.
 *
 * Uso (con el entorno aislado cargado):
 *   npx tsx scripts/hispanesa/crear-superadmin.ts --email=tu@correo.com
 *
 * - Crea el usuario de inicio de sesión si no existe (podrá entrar con «Entrar con Google»).
 * - Escribe users/{uid} con role 'admin' en la base hispanesabd.
 * Candado: solo funciona contra el proyecto «hispanesa» y la base «hispanesabd».
 */
import admin from 'firebase-admin';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { comprobarEntornoHispanesa, PROYECTO_HISPANESA, BASE_DATOS_HISPANESA } from '../../src/config/entornoHispanesa';

async function main() {
  const emailArg = process.argv.find((a) => a.startsWith('--email='));
  const email = (emailArg?.slice('--email='.length) || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Indica --email=correo@dominio');

  if (!(process.env.CLOUDSDK_CONFIG || '').includes('hispanesa-config')) {
    throw new Error('Carga antes el entorno aislado (tools\\hispanesa-entorno.ps1).');
  }
  comprobarEntornoHispanesa({ proyecto: PROYECTO_HISPANESA, baseDatos: BASE_DATOS_HISPANESA });

  admin.initializeApp({ projectId: PROYECTO_HISPANESA });
  const auth = admin.auth();

  let usuario: admin.auth.UserRecord;
  try {
    usuario = await auth.getUserByEmail(email);
    console.log(`Usuario de inicio de sesión ya existente (uid ${usuario.uid}).`);
  } catch (err: any) {
    if (err?.code !== 'auth/user-not-found') throw err;
    usuario = await auth.createUser({ email, emailVerified: true });
    console.log(`Usuario de inicio de sesión creado (uid ${usuario.uid}).`);
  }

  const db = getFirestore(admin.app(), BASE_DATOS_HISPANESA);
  const ref = db.collection('users').doc(usuario.uid);
  const previo = await ref.get();
  await ref.set(
    {
      email,
      username: previo.get('username') || usuario.displayName || email.split('@')[0],
      role: 'admin',
      ...(previo.exists ? { updated_at: FieldValue.serverTimestamp() } : { created_at: FieldValue.serverTimestamp() }),
    },
    { merge: true }
  );
  console.log(`Súper-Admin listo en ${PROYECTO_HISPANESA}/${BASE_DATOS_HISPANESA}: users/${usuario.uid}`);
}

main().then(() => process.exit(0)).catch((err) => {
  console.error('[ERROR]', err?.message || err);
  process.exit(1);
});
