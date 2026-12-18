import '@testing-library/jest-dom';
import { vi } from 'vitest';

// Only define browser/JSDOM mocks if running in a browser-like environment
if (typeof window !== 'undefined') {
  // Mock window.matchMedia since some libraries (like framer-motion/motion) might use it
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(), // Deprecated
      removeListener: vi.fn(), // Deprecated
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });

  // Mock ResizeObserver
  global.ResizeObserver = vi.fn().mockImplementation(() => ({
    observe: vi.fn(),
    unobserve: vi.fn(),
    disconnect: vi.fn(),
  }));
}

// Mock Firebase App
vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({})),
  getApps: vi.fn(() => []),
  getApp: vi.fn(() => ({})),
  deleteApp: vi.fn().mockResolvedValue(undefined),
}));

// Mock Firebase Auth
vi.mock('firebase/auth', () => {
  return {
    getAuth: vi.fn(() => ({
      currentUser: {
        uid: 'test-uid',
        email: 'bernisotoraya@gmail.com',
        getIdToken: vi.fn().mockResolvedValue('test-token'),
      },
    })),
    onAuthStateChanged: vi.fn((auth, callback) => {
      // Trigger callback with null synchronously so App loads instantly
      callback(null);
      return vi.fn();
    }),
    signInWithEmailAndPassword: vi.fn().mockResolvedValue({
      user: {
        uid: 'test-uid',
        email: 'bernisotoraya@gmail.com',
        getIdToken: vi.fn().mockResolvedValue('test-token'),
      }
    }),
    createUserWithEmailAndPassword: vi.fn().mockResolvedValue({
      user: {
        uid: 'test-uid',
        email: 'test@example.com',
        getIdToken: vi.fn().mockResolvedValue('test-token'),
      }
    }),
    updatePassword: vi.fn().mockResolvedValue(undefined),
    deleteUser: vi.fn().mockResolvedValue(undefined),
    signInWithPopup: vi.fn(),
    GoogleAuthProvider: vi.fn(),
    signOut: vi.fn().mockResolvedValue(undefined),
  };
});

// Mock Firebase Firestore
vi.mock('firebase/firestore', () => {
  return {
    getFirestore: vi.fn(() => ({})),
    doc: vi.fn(() => ({})),
    getDoc: vi.fn().mockResolvedValue({
      exists: () => true,
      data: () => ({
        role: 'admin',
        email: 'bernisotoraya@gmail.com',
        name: 'Berni'
      })
    }),
    getDocs: vi.fn().mockResolvedValue({
      docs: [],
      empty: true
    }),
    setDoc: vi.fn().mockResolvedValue({}),
    updateDoc: vi.fn().mockResolvedValue({}),
    addDoc: vi.fn().mockResolvedValue({ id: 'new-doc-id' }),
    deleteDoc: vi.fn().mockResolvedValue({}),
    arrayUnion: vi.fn((...items: any[]) => ({ __arrayUnion: items })),
    onSnapshot: vi.fn((docRef, callback) => {
      if (callback) {
        callback({
          exists: () => false,
          data: () => ({})
        });
      }
      return () => {};
    }),
    collection: vi.fn(() => ({})),
    query: vi.fn(() => ({})),
    where: vi.fn(() => ({})),
    orderBy: vi.fn(() => ({})),
    limit: vi.fn(() => ({})),
    serverTimestamp: vi.fn(() => 'mock-timestamp'),
    getDocFromServer: vi.fn().mockResolvedValue({ exists: () => false }),
    Timestamp: {
      now: vi.fn(() => ({ toMillis: () => Date.now(), toDate: () => new Date() })),
      fromDate: vi.fn((d: Date) => ({ toMillis: () => d.getTime(), toDate: () => d })),
    },
  };
});

// Mock the local firebase.ts module directly to completely block real database calls at startup in jsdom tests
vi.mock('./lib/firebase', () => {
  return {
    auth: {
      currentUser: {
        uid: 'test-uid',
        email: 'bernisotoraya@gmail.com',
        getIdToken: vi.fn().mockResolvedValue('test-token'),
      },
    },
    db: {},
    databaseId: 'baffer-test',
    OperationType: {
      CREATE: 'create',
      UPDATE: 'update',
      DELETE: 'delete',
      LIST: 'list',
      GET: 'get',
      WRITE: 'write',
    },
    handleFirestoreError: vi.fn((error, op, path) => {
      throw error;
    }),
  };
});

vi.mock('../lib/firebase', () => {
  return {
    auth: {
      currentUser: {
        uid: 'test-uid',
        email: 'bernisotoraya@gmail.com',
        getIdToken: vi.fn().mockResolvedValue('test-token'),
      },
    },
    db: {},
    databaseId: 'baffer-test',
    OperationType: {
      CREATE: 'create',
      UPDATE: 'update',
      DELETE: 'delete',
      LIST: 'list',
      GET: 'get',
      WRITE: 'write',
    },
    handleFirestoreError: vi.fn((error, op, path) => {
      throw error;
    }),
  };
});
