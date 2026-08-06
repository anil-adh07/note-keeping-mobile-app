# Note Keeping App 📝

A feature-rich note-taking Android application built with React Native and Expo. This is my first React Native project created for learning purpose.

## Features

### 📱 Core Functionality
- **Grid-based Notes View** — Display all saved notes in a responsive 2-column grid layout
- **Quick Note Creation** — "Blank Note" button for instantly creating new notes
- **Note Persistence** — All notes are automatically saved to device storage (AsyncStorage)
- **Note Editing** — Full-featured text editor with rich formatting options

### ✏️ Rich Text Formatting
- **Bold, Italic, Strikethrough, Underline** — Format text with formatting buttons
- **Font Sizes** — Choose from 4 font sizes (S, M, L, XL) with visual dropdown
- **Text Colors** — Apply colors from a palette of 6 predefined colors
- **Numbered Lists** — Insert ordered lists with proper indentation

### 🛠️ Editor Features
- **Undo/Redo** — Full undo/redo support for all editing actions
- **Format Highlighting** — Active formatting buttons highlight when cursor is in formatted text
- **Selection Support** — Apply formatting to previously typed text (not just new text)
- **Keyboard Tracking** — Toolbar stays visible above the on-screen keyboard
- **Live Format State** — Toolbar shows which formats are active at current cursor position

### 💾 Save & Navigation
- **Explicit Save** — Click the save icon in the top-right to save notes
- **Unsaved Changes Indicator** — Save icon turns blue when there are unsaved changes
- **Save Prompt** — Confirmation dialog when navigating away with unsaved changes
- **Delete Note** — Trash icon in header to permanently delete a note with confirmation
- **Auto-delete Blank Notes** — Empty notes are automatically deleted instead of saved

### 🔐 Security & Password Protection
- **Lock Individual Notes** — Click the lock icon to password-protect any note
- **Password Prompt** — Locked notes require password entry before opening
- **Lock Status Indicator** — Lock icon in header shows current lock state (amber when locked)
- **Lock Badge** — Locked notes show a lock icon badge in the notes grid
- **Password Setup** — Simple password dialog to set or remove note protection

### 🌓 User Experience
- **Dark/Light Mode** — Full dark mode support following system settings
- **Status Bar Awareness** — Adapts colors for readability in both themes
- **Responsive Design** — Works seamlessly on different screen sizes
- **Note Titles** — Each note can have a title and rich content
- **Note Preview** — Grid shows note title and preview of content
- **Timestamp Tracking** — Notes sorted by most recent first

## Tech Stack

- **React Native** — Cross-platform mobile development
- **Expo SDK 54** — Managed Expo runtime
- **TypeScript** — Type-safe development
- **React Router (Expo Router)** — File-based routing and navigation
- **AsyncStorage** — Local data persistence
- **NativeWind** — Tailwind CSS for React Native
- **react-native-pell-rich-editor** — Rich text editing
- **Reanimated** — Smooth keyboard animations
- **@expo/vector-icons** — Material Design icons

## Getting Started

### Prerequisites
- Node.js (v18+)
- Android emulator or physical Android device
- Expo Go app (for testing on device)

### Installation

1. Clone or download the project
2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the development server:
   ```bash
   npx expo start
   ```

4. Run on Android:
   - Press `a` to open in Android emulator, or
   - Scan QR code with Expo Go app on your device

## Project Structure

```
src/
├── app/
│   ├── index.tsx           # Home screen with notes grid
│   ├── note/[id].tsx       # Note editor screen
│   └── _layout.tsx         # Root navigation layout
├── lib/
│   └── notes-storage.ts    # AsyncStorage utilities
└── types/
    └── note.ts             # TypeScript types
```

## Key Learnings

This project taught me about:
- Building mobile UIs with React Native
- Managing state and side effects in React
- Working with native WebView for rich text editing
- Handling keyboard interactions on Android
- Dark mode implementation
- File-based routing with Expo Router
- TypeScript in React Native projects
- Local data persistence strategies

## Development Notes

- Uses Tailwind CSS via NativeWind for styling
- Custom toolbar buttons for rich text formatting
- Selection range tracking for applying styles to existing text
- Keyboard animations with Reanimated for smooth UX
- Navigation listeners for unsaved-changes prompts

## Future Enhancements

Potential features for future versions:
- Export/import notes
- Search functionality
- Note categories/tags
- Cloud sync
- Share notes
- Note images/attachments
