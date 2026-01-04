# Timeboxer Sync Plugin for Obsidian

Sync your Obsidian notes with the Timeboxer app in real-time via Firebase.

## Features

- **Bidirectional sync**: Changes in Obsidian sync to Timeboxer, and vice versa
- **Real-time updates**: Uses Firebase listeners for instant sync
- **Conflict resolution**: "Last edit wins" based on timestamps
- **Offline support**: Queues changes when offline and syncs when back online
- **Status indicator**: See sync status in the status bar

## Installation

### Manual Installation

1. Copy these files to your Obsidian vault:
   ```
   <your-vault>/.obsidian/plugins/timeboxer-sync/
   ├── main.js
   ├── manifest.json
   └── styles.css
   ```

2. Reload Obsidian (Ctrl/Cmd + R) or restart it

3. Go to Settings → Community Plugins → Enable "Timeboxer Sync"

### Quick Copy Command

```bash
# Replace YOUR_VAULT_PATH with your actual Obsidian vault path
mkdir -p "YOUR_VAULT_PATH/.obsidian/plugins/timeboxer-sync"
cp main.js manifest.json styles.css "YOUR_VAULT_PATH/.obsidian/plugins/timeboxer-sync/"
```

## Configuration

1. Open Obsidian Settings
2. Go to "Timeboxer Sync" under Community Plugins
3. Enter your Timeboxer account email and password
4. Click "Test Connection" to verify credentials
5. Set the "Target Note" path (default: `Timeboxer.md`)
6. Enable "Enable Sync"

## Usage

### Commands

Open the command palette (Ctrl/Cmd + P) and search for:

- **Timeboxer Sync: Toggle Sync** - Enable/disable sync
- **Timeboxer Sync: Force Sync Now** - Force an immediate sync
- **Timeboxer Sync: Open Settings** - Open plugin settings

### Status Bar

The status bar shows the current sync state:
- ⏸ **Off** - Sync is disabled
- 🔄 **Syncing...** - Currently syncing
- ✓ **Synced** - Successfully synced
- ⚠ **Offline** - No network connection
- ✗ **Error** - Sync error occurred

## How It Works

1. The plugin authenticates with your Timeboxer Firebase account
2. It listens for changes to `users/{userId}/content/markdown` in Firestore
3. When you edit the target note in Obsidian, changes are pushed to Firebase (with 2-second debounce)
4. When changes occur in Timeboxer, they're pulled to Obsidian automatically
5. Conflicts are resolved using "last edit wins" based on timestamps

## Development

```bash
# Install dependencies
npm install

# Build for production
npm run build

# Watch mode for development
npm run dev
```

## Troubleshooting

### "Permission denied" error
- Verify your email and password are correct
- Make sure you have an active Timeboxer account

### Sync not working
- Check the status bar for errors
- Try "Force Sync Now" command
- Verify the target note path is correct

### Note not created
- The plugin will create the target note if it doesn't exist
- Ensure you have write permissions in that folder

## License

MIT
