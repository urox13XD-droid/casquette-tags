// Chiffrement hybride : le 3MF est chiffré en AES-256-GCM, la clé AES est chiffrée avec la clé publique RSA du propriétaire.
// Seul le détenteur du fichier de clé privée peut le rouvrir (page /dechiffrer.html, tout se passe dans le navigateur).
import { PUBLIC_JWK } from './pubkey.js';

export async function lock(bytes) {
  const s = crypto.subtle;
  const pub = await s.importKey('jwk', PUBLIC_JWK, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const aes = await s.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await s.encrypt({ name: 'AES-GCM', iv }, aes, bytes));
  const wrapped = new Uint8Array(await s.encrypt({ name: 'RSA-OAEP' }, pub, await s.exportKey('raw', aes)));
  const head = new Uint8Array([67, 84, 65, 71, 49, wrapped.length >> 8, wrapped.length & 255]); // « CTAG1 » + longueur de la clé chiffrée
  const out = new Uint8Array(head.length + wrapped.length + 12 + body.length);
  out.set(head, 0); out.set(wrapped, 7); out.set(iv, 7 + wrapped.length); out.set(body, 19 + wrapped.length);
  return out;
}
