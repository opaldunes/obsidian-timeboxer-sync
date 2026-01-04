import { App, PluginSettingTab, Setting, Notice, TFile } from "obsidian";
import type TimeboxerSyncPlugin from "./main";
import { authenticateUser, logoutUser, getCurrentUser } from "./firebase/auth";
import { initializeFirebase } from "./firebase/config";

export interface TimeboxerSyncSettings {
  firebaseEmail: string;
  firebasePassword: string;
  targetNotePath: string;
  syncEnabled: boolean;
  lastSyncTimestamp: number;
}

export const DEFAULT_SETTINGS: TimeboxerSyncSettings = {
  firebaseEmail: "",
  firebasePassword: "",
  targetNotePath: "Timeboxer.md",
  syncEnabled: false,
  lastSyncTimestamp: 0,
};

export class TimeboxerSyncSettingTab extends PluginSettingTab {
  plugin: TimeboxerSyncPlugin;

  constructor(app: App, plugin: TimeboxerSyncPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Timeboxer Sync Settings" });

    // Authentication Section
    containerEl.createEl("h3", { text: "Authentication" });

    new Setting(containerEl)
      .setName("Email")
      .setDesc("Your Timeboxer account email")
      .addText((text) =>
        text
          .setPlaceholder("email@example.com")
          .setValue(this.plugin.settings.firebaseEmail)
          .onChange(async (value) => {
            this.plugin.settings.firebaseEmail = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Password")
      .setDesc("Your Timeboxer account password")
      .addText((text) => {
        text.inputEl.type = "password";
        text
          .setPlaceholder("Enter password")
          .setValue(this.plugin.settings.firebasePassword)
          .onChange(async (value) => {
            this.plugin.settings.firebasePassword = value;
            await this.plugin.saveSettings();
          });
      });

    // Test connection button
    new Setting(containerEl)
      .setName("Test Connection")
      .setDesc("Verify your Timeboxer credentials")
      .addButton((button) =>
        button.setButtonText("Test Connection").onClick(async () => {
          button.setDisabled(true);
          button.setButtonText("Testing...");

          try {
            initializeFirebase();
            const result = await authenticateUser(
              this.plugin.settings.firebaseEmail,
              this.plugin.settings.firebasePassword
            );

            if (result.success) {
              new Notice("Connection successful! Logged in as: " + result.user?.email);
            } else {
              new Notice("Connection failed: " + result.error);
            }
          } catch (error) {
            new Notice("Connection error: " + String(error));
          } finally {
            button.setDisabled(false);
            button.setButtonText("Test Connection");
          }
        })
      );

    // Sync Configuration Section
    containerEl.createEl("h3", { text: "Sync Configuration" });

    new Setting(containerEl)
      .setName("Target Note")
      .setDesc("Path to the note file to sync (e.g., 'Timeboxer.md' or 'Notes/Timeboxer.md')")
      .addText((text) =>
        text
          .setPlaceholder("Timeboxer.md")
          .setValue(this.plugin.settings.targetNotePath)
          .onChange(async (value) => {
            this.plugin.settings.targetNotePath = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Enable Sync")
      .setDesc("Enable real-time bidirectional sync with Timeboxer")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.syncEnabled).onChange(async (value) => {
          this.plugin.settings.syncEnabled = value;
          await this.plugin.saveSettings();

          if (value) {
            await this.plugin.startSync();
          } else {
            this.plugin.stopSync();
          }
        })
      );

    // Status Section
    containerEl.createEl("h3", { text: "Status" });

    const statusContainer = containerEl.createDiv({ cls: "timeboxer-status-container" });

    const user = getCurrentUser();
    if (user) {
      statusContainer.createEl("p", {
        text: `Logged in as: ${user.email}`,
        cls: "timeboxer-status-text",
      });
    } else {
      statusContainer.createEl("p", {
        text: "Not logged in",
        cls: "timeboxer-status-text",
      });
    }

    const lastSync = this.plugin.settings.lastSyncTimestamp;
    if (lastSync > 0) {
      const date = new Date(lastSync);
      statusContainer.createEl("p", {
        text: `Last sync: ${date.toLocaleString()}`,
        cls: "timeboxer-status-text",
      });
    }

    // Logout button
    if (user) {
      new Setting(containerEl).setName("Logout").addButton((button) =>
        button
          .setButtonText("Logout")
          .setWarning()
          .onClick(async () => {
            await logoutUser();
            this.plugin.stopSync();
            new Notice("Logged out successfully");
            this.display(); // Refresh the settings view
          })
      );
    }
  }
}
