import { Plugin, Notice } from "obsidian";
import {
  TimeboxerSyncSettings,
  DEFAULT_SETTINGS,
  TimeboxerSyncSettingTab,
} from "./settings";
import { initializeFirebase } from "./firebase/config";
import { authenticateUser, getCurrentUser, onAuthChange } from "./firebase/auth";
import { SyncManager, SyncStatus } from "./sync/sync-manager";

export default class TimeboxerSyncPlugin extends Plugin {
  settings: TimeboxerSyncSettings = DEFAULT_SETTINGS;
  syncManager: SyncManager | null = null;
  statusBarItem: HTMLElement | null = null;
  private authUnsubscribe: (() => void) | null = null;

  async onload() {
    await this.loadSettings();

    // Initialize Firebase
    initializeFirebase();

    // Add settings tab
    this.addSettingTab(new TimeboxerSyncSettingTab(this.app, this));

    // Add status bar item
    this.statusBarItem = this.addStatusBarItem();
    this.updateStatusBar("idle");

    // Listen for auth state changes
    this.authUnsubscribe = onAuthChange((user) => {
      if (!user && this.settings.syncEnabled) {
        this.stopSync();
        new Notice("Timeboxer: Logged out, sync stopped");
      }
    });

    // Start sync if enabled and credentials exist
    if (
      this.settings.syncEnabled &&
      this.settings.firebaseEmail &&
      this.settings.firebasePassword
    ) {
      // Small delay to let Obsidian fully initialize
      setTimeout(() => {
        this.startSync();
      }, 1000);
    }

    // Add commands
    this.addCommand({
      id: "toggle-sync",
      name: "Toggle Sync",
      callback: async () => {
        this.settings.syncEnabled = !this.settings.syncEnabled;
        await this.saveSettings();

        if (this.settings.syncEnabled) {
          await this.startSync();
          new Notice("Timeboxer sync enabled");
        } else {
          this.stopSync();
          new Notice("Timeboxer sync disabled");
        }
      },
    });

    this.addCommand({
      id: "force-sync-now",
      name: "Force Sync Now",
      callback: async () => {
        if (this.syncManager) {
          await this.syncManager.forceSyncNow();
        } else {
          new Notice("Sync not active. Enable sync first.");
        }
      },
    });

    this.addCommand({
      id: "open-settings",
      name: "Open Settings",
      callback: () => {
        // Open plugin settings
        (this.app as any).setting.open();
        (this.app as any).setting.openTabById("timeboxer-sync");
      },
    });
  }

  onunload() {
    this.stopSync();
    if (this.authUnsubscribe) {
      this.authUnsubscribe();
    }
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  async startSync(): Promise<boolean> {
    // First authenticate
    if (!getCurrentUser()) {
      if (!this.settings.firebaseEmail || !this.settings.firebasePassword) {
        new Notice("Timeboxer: Please configure credentials in settings");
        this.updateStatusBar("error");
        return false;
      }

      const authResult = await authenticateUser(
        this.settings.firebaseEmail,
        this.settings.firebasePassword
      );

      if (!authResult.success) {
        new Notice("Timeboxer: Authentication failed - " + authResult.error);
        this.updateStatusBar("error");
        return false;
      }
    }

    // Create and start sync manager
    this.syncManager = new SyncManager(
      this.app,
      this.settings.targetNotePath,
      {
        onStatusChange: (status) => {
          this.updateStatusBar(status);
          if (status === "synced") {
            this.settings.lastSyncTimestamp = Date.now();
            this.saveSettings();
          }
        },
        onError: (message) => {
          new Notice("Timeboxer: " + message);
        },
      }
    );

    const success = await this.syncManager.start();

    if (success) {
      new Notice("Timeboxer sync started");
    }

    return success;
  }

  stopSync(): void {
    if (this.syncManager) {
      this.syncManager.stop();
      this.syncManager = null;
    }
    this.updateStatusBar("idle");
  }

  private updateStatusBar(status: SyncStatus): void {
    if (!this.statusBarItem) return;

    const statusConfig: Record<SyncStatus, { icon: string; text: string }> = {
      idle: { icon: "⏸", text: "Timeboxer: Off" },
      syncing: { icon: "🔄", text: "Timeboxer: Syncing..." },
      synced: { icon: "✓", text: "Timeboxer: Synced" },
      offline: { icon: "⚠", text: "Timeboxer: Offline" },
      error: { icon: "✗", text: "Timeboxer: Error" },
    };

    const config = statusConfig[status];
    this.statusBarItem.setText(`${config.icon} ${config.text}`);
    this.statusBarItem.setAttribute("aria-label", config.text);
  }
}
