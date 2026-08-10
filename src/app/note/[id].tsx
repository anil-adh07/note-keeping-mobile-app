import { MaterialIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, useColorScheme, View } from 'react-native';
import { actions, FONT_SIZE, RichEditor } from 'react-native-pell-rich-editor';
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PasswordDialog } from '@/components/password-dialog';
import { deleteNote, loadNoteById, upsertNote } from '@/lib/notes-storage';
import { createPasswordHash, verifyPassword } from '@/lib/password-utils';

const TEXT_COLORS = ['#000000', '#EF4444', '#F59E0B', '#22C55E', '#3B82F6', '#A855F7'];
type RichEditorHandle = RichEditor & { showAndroidKeyboard: () => void };

const FONT_SIZES: { label: string; value: FONT_SIZE; px: string }[] = [
  { label: 'S', value: 2, px: '13px' },
  { label: 'M', value: 3, px: '16px' },
  { label: 'L', value: 5, px: '24px' },
  { label: 'XL', value: 7, px: '32px' },
];

export default function NoteEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNewNote = id === 'new';
  const navigation = useNavigation();
  const keyboard = useAnimatedKeyboard();
  const insets = useSafeAreaInsets();
  const isDark = useColorScheme() === 'dark';
  const iconColor = isDark ? '#E5E5E5' : '#374151';

  // Measured rather than hard-coded so the reserved space below tracks the real
  // toolbar (it grows with font scaling). The default matches its resting height.
  const [toolbarHeight, setToolbarHeight] = useState(52);

  const toolbarAnimatedStyle = useAnimatedStyle(() => {
    const keyboardHeight = Math.max(keyboard.height.value, 0);
    const bottomInsetOffset = keyboardHeight > 0 ? insets.bottom : 0;
    return {
      transform: [{ translateY: -keyboardHeight + bottomInsetOffset }],
    };
  });

  // The toolbar floats above the editor, so without this the WebView viewport runs
  // on underneath it (and under the keyboard). The caret then only scrolls into
  // view once it passes the hidden bottom edge, a couple of lines too late.
  const editorAreaAnimatedStyle = useAnimatedStyle(() => {
    const keyboardHeight = Math.max(keyboard.height.value, 0);
    return {
      marginBottom: Math.max(keyboardHeight, insets.bottom) + toolbarHeight,
    };
  });

  const editorRef = useRef<RichEditor>(null);
  const editorScrollRef = useRef<ScrollView>(null);
  const isToolbarRegistered = useRef(false);

  // Must keep a stable identity: RichEditor compares editorStyle by reference and
  // pushes it across the bridge whenever it changes, which with an inline object
  // meant a message on every keystroke.
  const editorStyle = useMemo(
    () => ({
      backgroundColor: isDark ? '#171717' : '#FFFFFF',
      color: isDark ? '#F5F5F5' : '#111827',
      placeholderColor: isDark ? '#737373' : '#9CA3AF',
      contentCSSText: 'font-size: 16px; padding: 12px; padding-bottom: 24px;',
      cssText:
        '.pell-content ol, .pell-content ul { padding-left: 14px; margin-left: 0; margin-top: 4px; margin-bottom: 4px; }',
    }),
    [isDark]
  );

  // Surfaces why a style silently failed to apply to a selection.
  const handleEditorMessage = useCallback((message: { type?: string; data?: unknown }) => {
    if (message?.type !== 'STYLE_DIAG') return;
    const diagnostic = message.data as Record<string, unknown>;
    Alert.alert(
      'Formatting did not apply',
      `tracker installed: ${diagnostic.tracker}\n` +
        `saved selection: ${diagnostic.saved}\n` +
        `live ranges: ${diagnostic.liveRanges}\n` +
        `live collapsed: ${diagnostic.liveCollapsed}`
    );
  }, []);
  // Kept in a ref so scroll bookkeeping never triggers a re-render while typing.
  const editorViewport = useRef({ height: 0, offset: 0 });

  // The editor reports the caret line's offset from the top of its content. Only
  // scroll when that line is actually outside the viewport, otherwise every
  // keystroke would yank the view and fight manual scrolling.
  const handleCursorPosition = useCallback((offsetY: number) => {
    const { height, offset } = editorViewport.current;
    if (height === 0) return;

    const margin = 40;
    const lineHeight = 28;
    const caretTop = offsetY;
    const caretBottom = offsetY + lineHeight;

    if (caretBottom > offset + height - margin) {
      editorScrollRef.current?.scrollTo({ y: caretBottom - height + margin, animated: true });
    } else if (caretTop < offset + margin) {
      editorScrollRef.current?.scrollTo({ y: Math.max(caretTop - margin, 0), animated: true });
    }
  }, []);
  const [noteId] = useState(() => (isNewNote ? Date.now().toString() : id));
  const [title, setTitle] = useState('');
  const [contentHtml, setContentHtml] = useState('');
  const [isLoaded, setIsLoaded] = useState(isNewNote);
  const [selectedColor, setSelectedColor] = useState(TEXT_COLORS[0]);
  const [selectedFontSize, setSelectedFontSize] = useState<FONT_SIZE>(3);
  const [isColorPickerOpen, setIsColorPickerOpen] = useState(false);
  const [isFontSizePickerOpen, setIsFontSizePickerOpen] = useState(false);
  const [activeActions, setActiveActions] = useState<string[]>([]);
  // What is currently on disk, so edits can be compared against it. Kept in state
  // (not a ref) so saving re-renders and the save button reflects the new state.
  const [savedSnapshot, setSavedSnapshot] = useState({ title: '', contentHtml: '' });
  const [isLocked, setIsLocked] = useState(false);
  const [passwordHash, setPasswordHash] = useState<string | null>(null);
  // Starts unlocked: a new note is always accessible, and an existing locked note
  // flips this to false once it loads (the screen renders blank until then).
  const [isUnlocked, setIsUnlocked] = useState(true);
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);
  const [dialogMode, setDialogMode] = useState<'lock' | 'unlock' | 'verify'>('lock');

  // Content stays hidden until a locked note is unlocked for this visit.
  const isContentHidden = isLocked && !isUnlocked;

  const isBlankNote = !title.trim() && !contentHtml.replace(/<[^>]*>/g, '').trim();

  // A brand-new, still-empty note has nothing worth warning about on the way out.
  const hasUnsavedChanges =
    !(isNewNote && isBlankNote) &&
    (title !== savedSnapshot.title || contentHtml !== savedSnapshot.contentHtml);

  useEffect(() => {
    if (isNewNote) return;
    loadNoteById(id).then((note) => {
      if (note) {
        setTitle(note.title);
        setContentHtml(note.contentHtml);
        setSavedSnapshot({ title: note.title, contentHtml: note.contentHtml });
        setIsLocked(note.isLocked ?? false);
        setPasswordHash(note.passwordHash ?? null);
        // A locked note stays hidden until the password is verified this visit.
        if (note.isLocked && note.passwordHash) {
          setIsUnlocked(false);
          setDialogMode('verify');
          setShowPasswordDialog(true);
        }
      }
      setIsLoaded(true);
    });
  }, [id, isNewNote]);

  const saveNote = useCallback(async () => {
    const isBlank = !title.trim() && !contentHtml.replace(/<[^>]*>/g, '').trim();
    if (isBlank) {
      await deleteNote(noteId);
    } else {
      await upsertNote({
        id: noteId,
        title,
        contentHtml,
        updatedAt: Date.now(),
        isLocked,
        passwordHash: isLocked ? passwordHash : undefined,
      });
    }
    setSavedSnapshot({ title, contentHtml });
  }, [contentHtml, isLocked, noteId, passwordHash, title]);

  const handleDeleteNote = useCallback(() => {
    Alert.alert(
      '⚠️ Delete Note Permanently?',
      'This note will be permanently deleted and cannot be recovered. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deleteNote(noteId);
            navigation.goBack();
          },
        },
      ],
      { cancelable: false }
    );
  }, [noteId, navigation]);

  const handleToggleLock = useCallback(() => {
    if (!isLocked && isBlankNote) {
      Alert.alert('Nothing to lock', 'Add a title or some content before locking this note.');
      return;
    }
    setDialogMode(isLocked ? 'unlock' : 'lock');
    setShowPasswordDialog(true);
  }, [isBlankNote, isLocked]);

  const handlePasswordSubmit = useCallback(
    async (password: string) => {
      if (!password.trim()) {
        Alert.alert('Error', 'Password cannot be empty');
        return;
      }

      if (dialogMode === 'lock') {
        const hash = createPasswordHash(password);
        setPasswordHash(hash);
        setIsLocked(true);
        setShowPasswordDialog(false);
        // Locking persists the note too, so the snapshot has to move with it or the
        // screen would still claim there are unsaved changes.
        await upsertNote({
          id: noteId,
          title,
          contentHtml,
          updatedAt: Date.now(),
          isLocked: true,
          passwordHash: hash,
        });
        setSavedSnapshot({ title, contentHtml });
        Alert.alert('Locked', 'This note now requires a password to open.');
        return;
      }

      if (dialogMode === 'unlock') {
        if (!verifyPassword(password, passwordHash ?? '')) {
          Alert.alert('Error', 'Incorrect password');
          return;
        }
        setIsLocked(false);
        setPasswordHash(null);
        setShowPasswordDialog(false);
        await upsertNote({
          id: noteId,
          title,
          contentHtml,
          updatedAt: Date.now(),
          isLocked: false,
        });
        setSavedSnapshot({ title, contentHtml });
        Alert.alert('Unlocked', 'This note no longer requires a password.');
        return;
      }

      if (!verifyPassword(password, passwordHash ?? '')) {
        Alert.alert('Error', 'Incorrect password. Access denied.');
        return;
      }
      setIsUnlocked(true);
      setShowPasswordDialog(false);
    },
    [dialogMode, passwordHash, noteId, title, contentHtml]
  );

  // Closing the verify prompt without the password means leaving the note.
  const handlePasswordCancel = useCallback(() => {
    setShowPasswordDialog(false);
    if (dialogMode === 'verify') {
      navigation.goBack();
    }
  }, [dialogMode, navigation]);

  // Set via setOptions rather than an inline <Stack.Screen options> object: a new
  // options object on every render re-triggers navigation state updates and loops.
  useLayoutEffect(() => {
    navigation.setOptions({
      // A locked note exposes no actions until it is unlocked.
      headerRight: isContentHidden
        ? undefined
        : () => (
            <View className="flex-row items-center pr-2">
              <Pressable
                onPress={saveNote}
                disabled={!hasUnsavedChanges}
                hitSlop={12}
                className="h-10 w-10 items-center justify-center">
                <MaterialIcons
                  name="save"
                  size={24}
                  color={hasUnsavedChanges ? '#3B82F6' : isDark ? '#525252' : '#D1D5DB'}
                />
              </Pressable>
              <View className="w-2" />
              <Pressable
                onPress={handleToggleLock}
                hitSlop={12}
                className="h-10 w-10 items-center justify-center">
                <MaterialIcons
                  name={isLocked ? 'lock' : 'lock-open'}
                  size={24}
                  color={isLocked ? '#F59E0B' : isDark ? '#9CA3AF' : '#D1D5DB'}
                />
              </Pressable>
              <View className="w-2" />
              <Pressable
                onPress={handleDeleteNote}
                hitSlop={12}
                className="h-10 w-10 items-center justify-center">
                <MaterialIcons name="delete" size={24} color={isDark ? '#EF4444' : '#DC2626'} />
              </Pressable>
            </View>
          ),
    });
  }, [
    hasUnsavedChanges,
    isContentHidden,
    isDark,
    isLocked,
    navigation,
    saveNote,
    handleDeleteNote,
    handleToggleLock,
  ]);

  // Intercept both the header back button and the Android hardware back.
  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (!hasUnsavedChanges) return;
      event.preventDefault();
      Alert.alert('Unsaved changes', 'Do you want to save your changes before leaving?', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => navigation.dispatch(event.data.action),
        },
        {
          text: 'Save',
          onPress: async () => {
            await saveNote();
            navigation.dispatch(event.data.action);
          },
        },
      ]);
    });
    return unsubscribe;
  }, [hasUnsavedChanges, navigation, saveNote]);

  const runEditorAction = (action: () => void) => {
    (editorRef.current as RichEditorHandle | null)?.showAndroidKeyboard();
    action();
  };

  // The editor only restores a collapsed caret after losing focus, so a highlighted
  // range is gone by the time a command runs. Save the range on user interaction
  // events (which, unlike selectionchange, never fire when the WebView blurs and
  // Android collapses the selection) and restore it before running a command.
  const installSelectionTracker = () => {
    // registerToolbar appends to an array, and this runs on every focus, so guard
    // it or the listener list grows for the life of the screen.
    if (!isToolbarRegistered.current) {
      isToolbarRegistered.current = true;
      editorRef.current?.registerToolbar((items) => {
        setActiveActions(items.map((item) => (typeof item === 'string' ? item : item.type)));
      });
    }
    // Idempotent, and safe to call from several lifecycle hooks: the flag is only
    // latched once the listeners are actually attached, and it retries until the
    // editor element exists rather than giving up on the first miss.
    editorRef.current?.injectJavascript(`
      (function () {
        if (window.__selectionTrackerInstalled) return;

        var attach = function () {
          var content = document.querySelector('.pell-content');
          if (!content) return false;

          var saveFromUser = function () {
            var selection = window.getSelection();
            if (!selection || selection.rangeCount === 0) return;
            if (!content.contains(selection.anchorNode)) return;
            window.__savedRange = selection.getRangeAt(0).cloneRange();
          };

          // Real interaction inside the editor: trust whatever it leaves behind,
          // including a collapsed caret (that is the user moving the cursor).
          ['touchend', 'mouseup', 'keyup'].forEach(function (eventName) {
            content.addEventListener(eventName, function () {
              setTimeout(saveFromUser, 0);
            });
          });

          // Note: the editor never scrolls internally (the WebView is created with
          // scrollEnabled={false} and grows to fit its content), so keeping the
          // caret visible is the parent ScrollView's job via onCursorPosition.

          // Safety net for selections made via the native text handles, which do
          // not always emit the events above. Collapsed ranges are ignored here so
          // that the blur-time collapse cannot wipe a real selection.
          document.addEventListener('selectionchange', function () {
            var selection = window.getSelection();
            if (!selection || selection.rangeCount === 0) return;
            var range = selection.getRangeAt(0);
            if (range.collapsed) return;
            if (!content.contains(selection.anchorNode)) return;
            window.__savedRange = range.cloneRange();
          });

          window.__selectionTrackerInstalled = true;
          return true;
        };

        if (!attach()) {
          var attempts = 0;
          var timer = setInterval(function () {
            if (attach() || ++attempts > 40) clearInterval(timer);
          }, 100);
        }
      })();
      true;
    `);
  };

  // Restoring the selection before execCommand proved unreliable on Android, so when
  // a range was saved we wrap its contents in a styled span directly — that needs
  // neither focus nor a live selection. A collapsed caret falls back to execCommand,
  // which correctly styles whatever the user types next.
  const applyTextStyle = ({
    cssProperty,
    cssValue,
    execCommand,
    execValue,
  }: {
    cssProperty: string;
    cssValue: string;
    execCommand: string;
    execValue: string;
  }) => {
    editorRef.current?.injectJavascript(`
      (function () {
        var content = document.querySelector('.pell-content');
        if (!content) return;

        // Prefer the tracked range, but fall back to a live selection if one exists.
        var range = window.__savedRange;
        if (!range || range.collapsed) {
          var live = window.getSelection();
          if (live && live.rangeCount > 0 && !live.getRangeAt(0).collapsed) {
            range = live.getRangeAt(0);
          }
        }

        if (range && !range.collapsed && content.contains(range.commonAncestorContainer)) {
          try {
            var holder = document.createElement('div');
            holder.appendChild(range.extractContents());

            // An inner span carrying the same property would win over the new
            // wrapper, so re-applying would silently do nothing. Strip those first.
            var descendants = holder.querySelectorAll('*');
            Array.prototype.forEach.call(descendants, function (element) {
              if (element.style) element.style.removeProperty('${cssProperty}');
              if ('${cssProperty}' === 'color') element.removeAttribute('color');
              if ('${cssProperty}' === 'font-size') element.removeAttribute('size');
            });

            var span = document.createElement('span');
            span.style.setProperty('${cssProperty}', '${cssValue}');
            while (holder.firstChild) span.appendChild(holder.firstChild);
            range.insertNode(span);

            var restored = document.createRange();
            restored.selectNodeContents(span);
            window.__savedRange = restored.cloneRange();
            var selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(restored);
          } catch (error) {}
        } else {
          // No usable saved selection: report why, so a silent no-op on selected
          // text is diagnosable instead of just "nothing happened".
          var live = window.getSelection();
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'STYLE_DIAG',
              data: {
                tracker: !!window.__selectionTrackerInstalled,
                saved: window.__savedRange
                  ? (window.__savedRange.collapsed ? 'collapsed' : 'present')
                  : 'null',
                liveRanges: live ? live.rangeCount : -1,
                liveCollapsed: live && live.rangeCount ? live.getRangeAt(0).collapsed : null
              }
            }));
          }
          content.focus();
          document.execCommand('styleWithCSS', false, true);
          document.execCommand('${execCommand}', false, '${execValue}');
        }
        content.dispatchEvent(new Event('input', { bubbles: true }));
      })();
      true;
    `);
  };

  if (!isLoaded) return <View className="flex-1 bg-white dark:bg-neutral-900" />;

  return (
    <View className="flex-1 bg-white dark:bg-neutral-900">
      <Stack.Screen
        options={{
          title: isNewNote ? 'New Note' : 'Edit Note',
          headerBackTitle: 'Notes',
        }}
      />
      <TextInput
        value={title}
        onChangeText={setTitle}
        editable={!isContentHidden}
        placeholder="Title"
        placeholderTextColor={isDark ? '#737373' : '#9CA3AF'}
        className="border-b border-gray-200 px-4 py-3 text-lg font-semibold text-black dark:border-neutral-700 dark:text-white"
      />

      {isContentHidden ? (
        // While the prompt is up the placeholder would just be noise behind it.
        <View className="flex-1 items-center justify-center bg-gray-50 px-6 dark:bg-neutral-800">
          {!showPasswordDialog && (
            <>
              <MaterialIcons name="lock" size={56} color={isDark ? '#525252' : '#D1D5DB'} />
              <Text className="mt-4 text-center text-gray-600 dark:text-neutral-400">
                This note is locked. Enter your password to view the content.
              </Text>
              <Pressable
                onPress={() => {
                  setDialogMode('verify');
                  setShowPasswordDialog(true);
                }}
                className="mt-6 rounded-lg bg-blue-500 px-6 py-3">
                <Text className="font-semibold text-white">Enter Password</Text>
              </Pressable>
            </>
          )}
        </View>
      ) : (
        // The editor grows to fit its content and cannot scroll itself, so it has
        // to sit in a ScrollView. flexGrow keeps it filling a short screen.
        <Animated.View style={[{ flex: 1 }, editorAreaAnimatedStyle]}>
          <ScrollView
            ref={editorScrollRef}
            keyboardShouldPersistTaps="always"
            scrollEventThrottle={16}
            onLayout={(event) => {
              editorViewport.current.height = event.nativeEvent.layout.height;
            }}
            onScroll={(event) => {
              editorViewport.current.offset = event.nativeEvent.contentOffset.y;
            }}
            contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 }}>
            <RichEditor
              ref={editorRef}
              initialContentHTML={contentHtml}
              placeholder="Start typing your note..."
              initialHeight={320}
              editorStyle={editorStyle}
              editorInitializedCallback={installSelectionTracker}
              onFocus={installSelectionTracker}
              onChange={setContentHtml}
              onCursorPosition={handleCursorPosition}
              onMessage={handleEditorMessage}
            />
          </ScrollView>
        </Animated.View>
      )}

      {!isContentHidden && (
      <Animated.View
        onLayout={(event) => setToolbarHeight(event.nativeEvent.layout.height)}
        className="absolute left-0 right-0 border-t border-gray-100 bg-white dark:border-neutral-700 dark:bg-neutral-900"
        style={[{ bottom: insets.bottom }, toolbarAnimatedStyle]}>
        {isFontSizePickerOpen && (
          <View className="absolute bottom-full left-3 mb-2 flex-row gap-2 rounded-2xl border border-gray-200 bg-white p-3 shadow-lg dark:border-neutral-700 dark:bg-neutral-800">
            {FONT_SIZES.map((fontSize) => {
              const isSelected = fontSize.value === selectedFontSize;
              return (
                <Pressable
                  key={fontSize.label}
                  onPress={() => {
                    setSelectedFontSize(fontSize.value);
                    applyTextStyle({
                      cssProperty: 'font-size',
                      cssValue: fontSize.px,
                      execCommand: 'fontSize',
                      execValue: String(fontSize.value),
                    });
                    setIsFontSizePickerOpen(false);
                  }}
                  className={`h-9 w-9 items-center justify-center rounded-lg ${
                    isSelected ? 'bg-blue-500' : 'bg-gray-100 dark:bg-neutral-700'
                  }`}>
                  <Text
                    className={`text-sm font-semibold ${
                      isSelected ? 'text-white' : 'text-gray-700 dark:text-neutral-200'
                    }`}>
                    {fontSize.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {isColorPickerOpen && (
          <View className="absolute bottom-full left-3 mb-2 flex-row gap-2 rounded-2xl border border-gray-200 bg-white p-3 shadow-lg dark:border-neutral-700 dark:bg-neutral-800">
            {TEXT_COLORS.map((color) => (
              <Pressable
                key={color}
                onPress={() => {
                  setSelectedColor(color);
                  applyTextStyle({
                    cssProperty: 'color',
                    cssValue: color,
                    execCommand: 'foreColor',
                    execValue: color,
                  });
                  setIsColorPickerOpen(false);
                }}
                style={{ backgroundColor: color }}
                className={`h-7 w-7 rounded-full ${
                  color === selectedColor ? 'border-2 border-blue-500' : 'border border-gray-200'
                }`}
              />
            ))}
          </View>
        )}

        <ScrollView
          horizontal
          keyboardShouldPersistTaps="always"
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="flex-row items-center gap-2 px-3 py-2">
          <ToolbarButton
            isActive={activeActions.includes(actions.setBold)}
            onPress={() => runEditorAction(() => editorRef.current?.sendAction(actions.setBold, 'result'))}>
            <Text
              className={`text-base font-bold ${
                activeActions.includes(actions.setBold)
                  ? 'text-white'
                  : 'text-gray-700 dark:text-neutral-200'
              }`}>
              B
            </Text>
          </ToolbarButton>
          <ToolbarButton
            isActive={activeActions.includes(actions.setItalic)}
            onPress={() => runEditorAction(() => editorRef.current?.sendAction(actions.setItalic, 'result'))}>
            <Text
              className={`text-base italic ${
                activeActions.includes(actions.setItalic)
                  ? 'text-white'
                  : 'text-gray-700 dark:text-neutral-200'
              }`}>
              I
            </Text>
          </ToolbarButton>
          <ToolbarButton
            isActive={activeActions.includes(actions.setStrikethrough)}
            onPress={() =>
              runEditorAction(() => editorRef.current?.sendAction(actions.setStrikethrough, 'result'))
            }>
            <Text
              className={`text-base line-through ${
                activeActions.includes(actions.setStrikethrough)
                  ? 'text-white'
                  : 'text-gray-700 dark:text-neutral-200'
              }`}>
              S
            </Text>
          </ToolbarButton>
          <ToolbarButton
            isActive={activeActions.includes(actions.setUnderline)}
            onPress={() =>
              runEditorAction(() => editorRef.current?.sendAction(actions.setUnderline, 'result'))
            }>
            <Text
              className={`text-base underline ${
                activeActions.includes(actions.setUnderline)
                  ? 'text-white'
                  : 'text-gray-700 dark:text-neutral-200'
              }`}>
              U
            </Text>
          </ToolbarButton>
          <ToolbarButton
            onPress={() => runEditorAction(() => editorRef.current?.sendAction(actions.undo, 'result'))}>
            <MaterialIcons name="undo" size={20} color={iconColor} />
          </ToolbarButton>
          <ToolbarButton
            onPress={() => runEditorAction(() => editorRef.current?.sendAction(actions.redo, 'result'))}>
            <MaterialIcons name="redo" size={20} color={iconColor} />
          </ToolbarButton>
          <ToolbarButton
            isActive={activeActions.includes(actions.insertOrderedList)}
            onPress={() =>
              runEditorAction(() => editorRef.current?.sendAction(actions.insertOrderedList, 'result'))
            }>
            <MaterialIcons
              name="format-list-numbered"
              size={20}
              color={activeActions.includes(actions.insertOrderedList) ? '#FFFFFF' : iconColor}
            />
          </ToolbarButton>

          <ToolbarButton
            isActive={isFontSizePickerOpen}
            onPress={() => {
              setIsColorPickerOpen(false);
              setIsFontSizePickerOpen((open) => !open);
            }}>
            <Text
              className={`text-base font-bold ${
                isFontSizePickerOpen ? 'text-white' : 'text-gray-700 dark:text-neutral-200'
              }`}>
              Aa
            </Text>
          </ToolbarButton>

          <ToolbarButton
            isActive={isColorPickerOpen}
            onPress={() => {
              setIsFontSizePickerOpen(false);
              setIsColorPickerOpen((open) => !open);
            }}>
            <View style={{ backgroundColor: selectedColor }} className="h-5 w-5 rounded-full" />
          </ToolbarButton>
        </ScrollView>
      </Animated.View>
      )}

      <PasswordDialog
        visible={showPasswordDialog}
        title={
          dialogMode === 'lock'
            ? '🔒 Lock Note'
            : dialogMode === 'unlock'
              ? '🔓 Unlock Note'
              : '🔐 Enter Password'
        }
        message={
          dialogMode === 'lock'
            ? 'Set a password to protect this note.'
            : dialogMode === 'unlock'
              ? 'Enter your password to remove the lock.'
              : 'Enter your password to access this note.'
        }
        submitLabel={dialogMode === 'lock' ? 'Lock' : 'Confirm'}
        onSubmit={handlePasswordSubmit}
        onCancel={handlePasswordCancel}
      />
    </View>
  );
}

const ToolbarButton = ({
  onPress,
  isActive = false,
  children,
}: {
  onPress: () => void;
  isActive?: boolean;
  children: React.ReactNode;
}) => (
  <Pressable
    onPress={onPress}
    className={`h-9 w-9 items-center justify-center rounded-lg ${
      isActive ? 'bg-blue-500' : 'bg-gray-100 dark:bg-neutral-700'
    }`}>
    {children}
  </Pressable>
);
