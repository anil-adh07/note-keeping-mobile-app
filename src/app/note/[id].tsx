import { MaterialIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useColorScheme,
  View,
  Modal,
} from 'react-native';
import { actions, FONT_SIZE, RichEditor } from 'react-native-pell-rich-editor';
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { deleteNote, loadNoteById, upsertNote } from '@/lib/notes-storage';
import { verifyPassword, createPasswordHash } from '@/lib/password-utils';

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

  const toolbarAnimatedStyle = useAnimatedStyle(() => {
    const keyboardHeight = Math.max(keyboard.height.value, 0);
    const bottomInsetOffset = keyboardHeight > 0 ? insets.bottom : 0;
    return {
      transform: [{ translateY: -keyboardHeight + bottomInsetOffset }],
    };
  });

  const editorRef = useRef<RichEditor>(null);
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
  const [isPasswordPrompted, setIsPasswordPrompted] = useState(false);
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [dialogMode, setDialogMode] = useState<'lock' | 'unlock' | 'verify'>('lock');

  const hasUnsavedChanges =
    title !== savedSnapshot.title || contentHtml !== savedSnapshot.contentHtml;

  useEffect(() => {
    if (isNewNote) return;
    loadNoteById(id).then((note) => {
      if (note) {
        setTitle(note.title);
        setContentHtml(note.contentHtml);
        setSavedSnapshot({ title: note.title, contentHtml: note.contentHtml });
        setIsLocked(note.isLocked ?? false);
        setPasswordHash(note.passwordHash ?? null);
        // If note is locked, show password prompt
        if (note.isLocked && note.passwordHash) {
          setDialogMode('verify');
          setShowPasswordDialog(true);
        } else {
          setIsPasswordPrompted(true);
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
    if (isLocked) {
      setDialogMode('unlock');
      setPasswordInput('');
      setShowPasswordDialog(true);
    } else {
      setDialogMode('lock');
      setPasswordInput('');
      setShowPasswordDialog(true);
    }
  }, [isLocked]);

  const handlePasswordSubmit = useCallback(async () => {
    if (!passwordInput.trim()) {
      Alert.alert('Error', 'Password cannot be empty');
      return;
    }

    if (dialogMode === 'lock') {
      const hash = createPasswordHash(passwordInput);
      setPasswordHash(hash);
      setIsLocked(true);
      setShowPasswordDialog(false);
      setPasswordInput('');
      // Save immediately after locking
      await upsertNote({
        id: noteId,
        title,
        contentHtml,
        updatedAt: Date.now(),
        isLocked: true,
        passwordHash: hash,
      });
      Alert.alert('Success', 'Note is now locked with a password');
    } else if (dialogMode === 'unlock') {
      if (verifyPassword(passwordInput, passwordHash || '')) {
        setIsLocked(false);
        setPasswordHash(null);
        setShowPasswordDialog(false);
        setPasswordInput('');
        // Save immediately after unlocking
        await upsertNote({
          id: noteId,
          title,
          contentHtml,
          updatedAt: Date.now(),
          isLocked: false,
        });
        Alert.alert('Success', 'Note is now unlocked');
      } else {
        Alert.alert('Error', 'Incorrect password');
      }
    } else if (dialogMode === 'verify') {
      if (verifyPassword(passwordInput, passwordHash || '')) {
        setIsPasswordPrompted(true);
        setShowPasswordDialog(false);
        setPasswordInput('');
      } else {
        Alert.alert('Error', 'Incorrect password. Access denied.');
      }
    }
  }, [dialogMode, passwordHash, passwordInput, noteId, title, contentHtml]);

  // Set via setOptions rather than an inline <Stack.Screen options> object: a new
  // options object on every render re-triggers navigation state updates and loops.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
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
  }, [hasUnsavedChanges, isDark, isLocked, navigation, saveNote, handleDeleteNote, handleToggleLock]);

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
    editorRef.current?.registerToolbar((items) => {
      setActiveActions(items.map((item) => (typeof item === 'string' ? item : item.type)));
    });
    editorRef.current?.injectJavascript(`
      (function () {
        if (window.__selectionTrackerInstalled) return;
        window.__selectionTrackerInstalled = true;
        var content = document.querySelector('.pell-content');
        if (!content) return;
        var saveRange = function () {
          var selection = window.getSelection();
          if (!selection || selection.rangeCount === 0) return;
          if (!content.contains(selection.anchorNode)) return;
          window.__savedRange = selection.getRangeAt(0).cloneRange();
        };
        ['touchend', 'mouseup', 'keyup'].forEach(function (eventName) {
          content.addEventListener(eventName, function () {
            // Let the browser settle the selection before reading it.
            setTimeout(saveRange, 0);
          });
        });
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
        var range = window.__savedRange;
        if (range && !range.collapsed && content.contains(range.commonAncestorContainer)) {
          try {
            var span = document.createElement('span');
            span.style.setProperty('${cssProperty}', '${cssValue}');
            span.appendChild(range.extractContents());
            range.insertNode(span);
            var restored = document.createRange();
            restored.selectNodeContents(span);
            window.__savedRange = restored.cloneRange();
            var selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(restored);
          } catch (error) {}
        } else {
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
    <View className="flex-1 bg-white dark:bg-neutral-900" pointerEvents={showPasswordDialog && dialogMode === 'verify' ? 'none' : 'auto'}>
      <Stack.Screen
        options={{
          title: isNewNote ? 'New Note' : 'Edit Note',
          headerBackTitle: 'Notes',
        }}
      />
      <TextInput
        value={title}
        onChangeText={isPasswordPrompted ? setTitle : () => {}}
        editable={isPasswordPrompted}
        placeholder="Title"
        placeholderTextColor={isDark ? '#737373' : '#9CA3AF'}
        className="border-b border-gray-200 px-4 py-3 text-lg font-semibold text-black dark:border-neutral-700 dark:text-white"
      />

      {isPasswordPrompted ? (
        <RichEditor
          ref={editorRef}
        initialContentHTML={contentHtml}
        placeholder="Start typing your note..."
        style={{ flex: 1 }}
        editorStyle={{
          backgroundColor: isDark ? '#171717' : '#FFFFFF',
          color: isDark ? '#F5F5F5' : '#111827',
          placeholderColor: isDark ? '#737373' : '#9CA3AF',
          contentCSSText: 'font-size: 16px; padding: 12px;',
          cssText:
            '.pell-content ol, .pell-content ul { padding-left: 14px; margin-left: 0; margin-top: 4px; margin-bottom: 4px; }',
        }}
        editorInitializedCallback={installSelectionTracker}
        onChange={setContentHtml}
        />
      ) : (
        <View className="flex-1 items-center justify-center bg-gray-50 dark:bg-neutral-800">
          <Text className="text-6xl text-gray-300 dark:text-neutral-600 mb-4">🔒</Text>
          <Text className="text-gray-600 dark:text-neutral-400 text-center px-6">
            This note is locked. Enter your password to view the content.
          </Text>
        </View>
      )}

      {isPasswordPrompted && (
      <Animated.View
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

      {!isPasswordPrompted && isLocked && (
        <View className="absolute inset-0 bg-black/50 items-center justify-center" />
      )}

      <Modal
        visible={showPasswordDialog}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!isPasswordPrompted && dialogMode !== 'verify') {
            setShowPasswordDialog(false);
          }
        }}>
        <View className="flex-1 bg-black/50 items-center justify-center px-6">
          <View
            className={`w-full rounded-2xl p-6 ${
              isDark ? 'bg-neutral-800' : 'bg-white'
            }`}
            pointerEvents="auto">
            <Text
              className={`text-xl font-bold mb-4 ${
                isDark ? 'text-white' : 'text-gray-800'
              }`}>
              {dialogMode === 'lock' ? '🔒 Lock Note' : dialogMode === 'unlock' ? '🔓 Unlock Note' : '🔐 Enter Password'}
            </Text>
            <Text
              className={`mb-4 ${
                isDark ? 'text-neutral-400' : 'text-gray-600'
              }`}>
              {dialogMode === 'lock'
                ? 'Set a password to protect this note'
                : dialogMode === 'unlock'
                ? 'Enter your password to unlock'
                : 'Enter your password to access this note'}
            </Text>

            <View
              className={`flex-row items-center border rounded-lg mb-6 ${
                isDark
                  ? 'bg-neutral-700 border-neutral-600'
                  : 'bg-gray-50 border-gray-200'
              }`}>
              <TextInput
                placeholder="Enter password"
                placeholderTextColor={isDark ? '#737373' : '#9CA3AF'}
                secureTextEntry={!showPassword}
                value={passwordInput}
                onChangeText={setPasswordInput}
                className={`flex-1 px-4 py-3 ${
                  isDark ? 'text-white' : 'text-gray-800'
                }`}
              />
              <Pressable
                onPress={() => setShowPassword(!showPassword)}
                className="px-3 py-3">
                <MaterialIcons
                  name={showPassword ? 'visibility' : 'visibility-off'}
                  size={20}
                  color={isDark ? '#9CA3AF' : '#6B7280'}
                />
              </Pressable>
            </View>

            <View className="flex-row gap-3">
              <Pressable
                onPress={() => {
                  setShowPasswordDialog(false);
                  setPasswordInput('');
                  setShowPassword(false);
                  if (dialogMode === 'verify' && isPasswordPrompted === false) {
                    navigation.goBack();
                  }
                }}
                className="flex-1 py-3 px-4 rounded-lg items-center justify-center bg-gray-300">
                <Text className="font-semibold text-gray-700">Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handlePasswordSubmit}
                className="flex-1 py-3 px-4 rounded-lg bg-blue-500 items-center justify-center">
                <Text className="font-semibold text-white">
                  {dialogMode === 'lock' ? 'Lock' : 'Confirm'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
