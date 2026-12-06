import { initializeApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// Firebase Web App configuration. These values are public client identifiers,
// not service-account credentials. Protect access with Firestore Rules and Auth.
const firebaseConfig = {
  apiKey: "AIzaSyAKwDDY8goqv_ueIjCmtTum5f4mf10FZmU",
  authDomain: "secret-santa-2027-badf8.firebaseapp.com",
  projectId: "secret-santa-2027-badf8",
  messagingSenderId: "920130262305",
  appId: "1:920130262305:web:1c5b4b1b708a5e4fca9a60"
};

// Storage is intentionally not initialized under the strict no-billing policy.
export const firebaseApp = getApps()[0] ?? initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
export const isFirebaseConfigured = true;
