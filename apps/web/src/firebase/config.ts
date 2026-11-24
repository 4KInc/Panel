/**
 * Firebase web config — public by design (identifies the project; it is not a secret).
 * This is the ONLY place it lives. There is deliberately no measurement ID: Second Look uses no
 * analytics of any kind.
 */
export const firebaseConfig = {
  apiKey: "AIzaSyD0J-qnODNGCu-oSi5D9aa2qacCGC014jg",
  authDomain: "second-look-3ed8c.firebaseapp.com",
  projectId: "second-look-3ed8c",
  storageBucket: "second-look-3ed8c.firebasestorage.app",
  messagingSenderId: "470074965309",
  appId: "1:470074965309:web:04e767a6e99fb1c6181954",
} as const;
