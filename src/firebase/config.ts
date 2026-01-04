import { initializeApp, FirebaseApp } from "firebase/app";
import { getAuth, Auth } from "firebase/auth";
import { getFirestore, Firestore } from "firebase/firestore";

// Timeboxer Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyAhAt1LQc_xisMG8FPmFa2ayF0Hz1ZGbho",
  authDomain: "timeboxer-f4ed4.firebaseapp.com",
  projectId: "timeboxer-f4ed4",
  storageBucket: "timeboxer-f4ed4.firebasestorage.app",
  messagingSenderId: "849466293074",
  appId: "1:849466293074:web:44a75c3956e37666be588b",
};

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

export function initializeFirebase(): { app: FirebaseApp; auth: Auth; db: Firestore } {
  if (!app) {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
  }
  return { app, auth: auth!, db: db! };
}

export function getFirebaseAuth(): Auth | null {
  return auth;
}

export function getFirebaseDb(): Firestore | null {
  return db;
}
