import { App, TFile, Notice, debounce } from "obsidian";
import {
  doc,
  onSnapshot,
  setDoc,
  getDoc,
  Timestamp,
  Unsubscribe,
  Firestore,
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase/config";
import { getCurrentUser } from "../firebase/auth";

export type SyncStatus = "idle" | "syncing" | "synced" | "offline" | "error";

export interface SyncManagerCallbacks {
  onStatusChange: (status: SyncStatus) => void;
  onError: (message: string) => void;
}

interface FirestoreMarkdown {
  text: string;
  version: Timestamp;
  updatedAt: Timestamp;
}

export class SyncManager {
  private app: App;
  private targetNotePath: string;
  private callbacks: SyncManagerCallbacks;
  private firestoreUnsubscribe: Unsubscribe | null = null;
  private isLocalUpdate: boolean = false;
  private lastCloudTimestamp: number = 0;
  private retryCount: number = 0;
  private maxRetries: number = 3;
  private pendingContent: string | null = null;

  // Debounced sync to Firestore (2 seconds)
  private debouncedSyncToFirestore = debounce(
    async (content: string) => {
      await this.syncToFirestore(content);
    },
    2000,
    true
  );

  constructor(app: App, targetNotePath: string, callbacks: SyncManagerCallbacks) {
    this.app = app;
    this.targetNotePath = targetNotePath;
    this.callbacks = callbacks;
  }

  async start(): Promise<boolean> {
    const user = getCurrentUser();
    if (!user) {
      this.callbacks.onError("Not authenticated");
      return false;
    }

    const db = getFirebaseDb();
    if (!db) {
      this.callbacks.onError("Firebase not initialized");
      return false;
    }

    try {
      // Set up Firestore listener (cloud -> Obsidian)
      await this.setupFirestoreListener(db, user.uid);

      // Set up Obsidian file watcher (Obsidian -> cloud)
      this.setupObsidianWatcher();

      // Do initial sync
      await this.performInitialSync(db, user.uid);

      this.callbacks.onStatusChange("synced");
      return true;
    } catch (error) {
      this.callbacks.onError("Failed to start sync: " + String(error));
      this.callbacks.onStatusChange("error");
      return false;
    }
  }

  stop(): void {
    if (this.firestoreUnsubscribe) {
      this.firestoreUnsubscribe();
      this.firestoreUnsubscribe = null;
    }
    this.callbacks.onStatusChange("idle");
  }

  private async setupFirestoreListener(db: Firestore, userId: string): Promise<void> {
    const docRef = doc(db, "users", userId, "content", "markdown");

    this.firestoreUnsubscribe = onSnapshot(
      docRef,
      async (snapshot) => {
        // Skip if this is our own update
        if (this.isLocalUpdate) {
          return;
        }

        if (snapshot.exists()) {
          const data = snapshot.data() as FirestoreMarkdown;
          const cloudTimestamp = data.updatedAt?.toMillis() || 0;

          // Only update if cloud is newer than what we last saw
          if (cloudTimestamp > this.lastCloudTimestamp) {
            this.lastCloudTimestamp = cloudTimestamp;
            await this.updateObsidianNote(data.text, cloudTimestamp);
          }
        }
      },
      (error) => {
        console.error("Firestore listener error:", error);
        if (error.code === "unavailable" || error.code === "permission-denied") {
          this.callbacks.onStatusChange("offline");
        } else {
          this.callbacks.onStatusChange("error");
          this.callbacks.onError("Sync error: " + error.message);
        }
      }
    );
  }

  private setupObsidianWatcher(): void {
    this.app.vault.on("modify", (file) => {
      if (file instanceof TFile && file.path === this.targetNotePath) {
        // Skip if this modification was triggered by our cloud sync
        if (this.isLocalUpdate) {
          return;
        }

        this.callbacks.onStatusChange("syncing");
        this.app.vault.read(file).then((content) => {
          this.debouncedSyncToFirestore(content);
        });
      }
    });
  }

  private async performInitialSync(db: Firestore, userId: string): Promise<void> {
    const docRef = doc(db, "users", userId, "content", "markdown");

    try {
      const snapshot = await getDoc(docRef);
      const targetFile = this.app.vault.getAbstractFileByPath(this.targetNotePath);

      if (snapshot.exists()) {
        const cloudData = snapshot.data() as FirestoreMarkdown;
        const cloudTimestamp = cloudData.updatedAt?.toMillis() || 0;
        this.lastCloudTimestamp = cloudTimestamp;

        if (targetFile instanceof TFile) {
          // Both exist - check timestamps
          const localContent = await this.app.vault.read(targetFile);
          const localTimestamp = targetFile.stat.mtime;

          if (cloudTimestamp > localTimestamp) {
            // Cloud is newer - update local
            await this.updateObsidianNote(cloudData.text, cloudTimestamp);
            new Notice("Synced from Timeboxer (cloud is newer)");
          } else if (localTimestamp > cloudTimestamp) {
            // Local is newer - update cloud
            await this.syncToFirestore(localContent);
            new Notice("Synced to Timeboxer (local is newer)");
          }
          // If equal, no sync needed
        } else {
          // Local file doesn't exist - create from cloud
          await this.app.vault.create(this.targetNotePath, cloudData.text);
          new Notice("Created note from Timeboxer");
        }
      } else {
        // Cloud doesn't have data
        if (targetFile instanceof TFile) {
          // Local exists, push to cloud
          const localContent = await this.app.vault.read(targetFile);
          await this.syncToFirestore(localContent);
          new Notice("Synced local note to Timeboxer");
        } else {
          // Neither exists - create empty file
          await this.app.vault.create(this.targetNotePath, "");
          new Notice("Created empty Timeboxer note");
        }
      }
    } catch (error) {
      console.error("Initial sync failed:", error);
      throw error;
    }
  }

  private async updateObsidianNote(content: string, cloudTimestamp: number): Promise<void> {
    this.isLocalUpdate = true;
    this.callbacks.onStatusChange("syncing");

    try {
      const targetFile = this.app.vault.getAbstractFileByPath(this.targetNotePath);

      if (targetFile instanceof TFile) {
        await this.app.vault.modify(targetFile, content);
      } else {
        await this.app.vault.create(this.targetNotePath, content);
      }

      this.lastCloudTimestamp = cloudTimestamp;
      this.callbacks.onStatusChange("synced");
    } catch (error) {
      console.error("Failed to update Obsidian note:", error);
      this.callbacks.onError("Failed to update note: " + String(error));
      this.callbacks.onStatusChange("error");
    } finally {
      // Small delay before allowing local updates again
      setTimeout(() => {
        this.isLocalUpdate = false;
      }, 100);
    }
  }

  private async syncToFirestore(content: string): Promise<void> {
    const user = getCurrentUser();
    const db = getFirebaseDb();

    if (!user || !db) {
      this.pendingContent = content;
      this.callbacks.onStatusChange("offline");
      return;
    }

    this.isLocalUpdate = true;
    this.callbacks.onStatusChange("syncing");

    try {
      const docRef = doc(db, "users", user.uid, "content", "markdown");
      const now = Timestamp.now();

      await setDoc(
        docRef,
        {
          text: content,
          version: now,
          updatedAt: now,
        },
        { merge: true }
      );

      this.lastCloudTimestamp = now.toMillis();
      this.retryCount = 0;
      this.pendingContent = null;
      this.callbacks.onStatusChange("synced");
    } catch (error: unknown) {
      console.error("Firestore sync failed:", error);

      const errorCode = (error as { code?: string }).code;

      if (errorCode === "unavailable" || errorCode === "network-request-failed") {
        this.pendingContent = content;
        this.callbacks.onStatusChange("offline");
        this.scheduleRetry(content);
      } else if (errorCode === "permission-denied") {
        this.callbacks.onError("Permission denied. Please check your credentials.");
        this.callbacks.onStatusChange("error");
      } else {
        await this.retrySync(content);
      }
    } finally {
      setTimeout(() => {
        this.isLocalUpdate = false;
      }, 100);
    }
  }

  private async retrySync(content: string): Promise<void> {
    if (this.retryCount >= this.maxRetries) {
      this.pendingContent = content;
      this.callbacks.onError("Sync failed after " + this.maxRetries + " attempts");
      this.callbacks.onStatusChange("error");
      this.scheduleRetry(content);
      return;
    }

    this.retryCount++;
    const delay = Math.pow(2, this.retryCount) * 1000; // Exponential backoff

    setTimeout(async () => {
      await this.syncToFirestore(content);
    }, delay);
  }

  private scheduleRetry(content: string): void {
    // Retry every 30 seconds when offline
    setTimeout(async () => {
      if (this.pendingContent) {
        this.retryCount = 0;
        await this.syncToFirestore(this.pendingContent);
      }
    }, 30000);
  }

  async forceSyncNow(): Promise<void> {
    const targetFile = this.app.vault.getAbstractFileByPath(this.targetNotePath);

    if (targetFile instanceof TFile) {
      const content = await this.app.vault.read(targetFile);
      this.retryCount = 0;
      await this.syncToFirestore(content);
      new Notice("Force sync completed");
    } else {
      new Notice("Target note not found: " + this.targetNotePath);
    }
  }
}
