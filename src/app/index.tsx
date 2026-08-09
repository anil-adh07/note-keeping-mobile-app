import { MaterialIcons } from '@expo/vector-icons';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, Text, useColorScheme, View } from 'react-native';

import { PasswordDialog } from '@/components/password-dialog';
import { deleteNote, loadNotes } from '@/lib/notes-storage';
import { verifyPassword } from '@/lib/password-utils';
import { Note } from '@/types/note';

const GRID_COLUMNS = 2;

type GridItem = { kind: 'note'; key: string; note: Note } | { kind: 'filler'; key: string };

const stripHtml = (html: string) => html.replace(/<[^>]*>/g, ' ').trim();

// An empty cell pads the last row so a lone card keeps the same width as the
// others instead of stretching across the grid.
const buildGridItems = (notes: Note[]): GridItem[] => {
  const items: GridItem[] = notes.map((note) => ({ kind: 'note' as const, key: note.id, note }));
  if (items.length % GRID_COLUMNS !== 0) {
    items.push({ kind: 'filler', key: 'filler' });
  }
  return items;
};

const HomeScreen = () => {
  const router = useRouter();
  const isDark = useColorScheme() === 'dark';
  const [notes, setNotes] = useState<Note[]>([]);
  // The locked note awaiting a password before its delete can be confirmed.
  const [noteAwaitingPassword, setNoteAwaitingPassword] = useState<Note | null>(null);

  const refreshNotes = useCallback(async () => {
    const loadedNotes = await loadNotes();
    setNotes(loadedNotes.sort((a, b) => b.updatedAt - a.updatedAt));
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshNotes();
    }, [refreshNotes])
  );

  const confirmDelete = useCallback(
    (note: Note) => {
      Alert.alert(
        '⚠️ Delete Note Permanently?',
        `"${note.title || 'Untitled'}" will be permanently deleted and cannot be recovered. This action cannot be undone.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              await deleteNote(note.id);
              await refreshNotes();
            },
          },
        ],
        { cancelable: false }
      );
    },
    [refreshNotes]
  );

  // A locked note proves ownership first, then still has to clear the warning.
  const requestDelete = useCallback(
    (note: Note) => {
      if (note.isLocked && note.passwordHash) {
        setNoteAwaitingPassword(note);
        return;
      }
      confirmDelete(note);
    },
    [confirmDelete]
  );

  const handlePasswordSubmit = useCallback(
    (password: string) => {
      if (!noteAwaitingPassword) return;
      if (!verifyPassword(password, noteAwaitingPassword.passwordHash ?? '')) {
        Alert.alert('Error', 'Incorrect password. This note was not deleted.');
        return;
      }
      const note = noteAwaitingPassword;
      setNoteAwaitingPassword(null);
      confirmDelete(note);
    },
    [confirmDelete, noteAwaitingPassword]
  );

  return (
    <View className="flex-1 bg-white px-3 pt-4 dark:bg-neutral-900">
      <Stack.Screen options={{ title: 'Note Keeping' }} />
      <FlatList
        data={buildGridItems(notes)}
        keyExtractor={(item) => item.key}
        numColumns={GRID_COLUMNS}
        columnWrapperStyle={{ gap: 12 }}
        contentContainerStyle={{ gap: 12, paddingBottom: 24 }}
        ListHeaderComponent={
          <Pressable
            onPress={() => router.push('/note/new')}
            className="mb-3 h-20 flex-row items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-blue-400 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/40">
            <Text className="text-3xl text-blue-500 dark:text-blue-300">+</Text>
            <Text className="text-base font-medium text-blue-500 dark:text-blue-300">
              Blank Note
            </Text>
          </Pressable>
        }
        renderItem={({ item }) => {
          if (item.kind === 'filler') return <View className="h-36 flex-1" />;

          return (
            <Pressable
              onPress={() => router.push(`/note/${item.note.id}`)}
              className="h-36 flex-1 rounded-2xl bg-yellow-50 p-3 dark:bg-neutral-800">
              <View className="flex-row items-start justify-between">
                <View className="flex-1 pr-2">
                  <Text
                    numberOfLines={2}
                    className="font-semibold text-gray-800 dark:text-neutral-100">
                    {item.note.title || 'Untitled'}
                  </Text>
                  <Text
                    numberOfLines={3}
                    className={`mt-1 text-sm ${
                      item.note.isLocked
                        ? 'tracking-widest text-gray-400 dark:text-neutral-500'
                        : 'text-gray-600 dark:text-neutral-400'
                    }`}>
                    {item.note.isLocked ? '••••••••' : stripHtml(item.note.contentHtml)}
                  </Text>
                </View>
                {item.note.isLocked && <MaterialIcons name="lock" size={20} color="#F59E0B" />}
              </View>

              <Pressable
                onPress={() => requestDelete(item.note)}
                hitSlop={10}
                className="absolute bottom-2 right-2 h-8 w-8 items-center justify-center rounded-full">
                <MaterialIcons
                  name="delete-outline"
                  size={19}
                  color={isDark ? '#A3A3A3' : '#9CA3AF'}
                />
              </Pressable>
            </Pressable>
          );
        }}
      />

      <PasswordDialog
        visible={noteAwaitingPassword !== null}
        title="🔐 Password Required"
        message={`"${noteAwaitingPassword?.title || 'Untitled'}" is locked. Enter its password to delete it.`}
        submitLabel="Continue"
        onSubmit={handlePasswordSubmit}
        onCancel={() => setNoteAwaitingPassword(null)}
      />
    </View>
  );
};

export default HomeScreen;
