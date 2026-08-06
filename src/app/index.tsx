import { MaterialIcons } from '@expo/vector-icons';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import { loadNotes } from '@/lib/notes-storage';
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
  const [notes, setNotes] = useState<Note[]>([]);

  useFocusEffect(
    useCallback(() => {
      loadNotes().then((loadedNotes) => {
        setNotes(loadedNotes.sort((a, b) => b.updatedAt - a.updatedAt));
      });
    }, [])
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
                  <Text numberOfLines={2} className="font-semibold text-gray-800 dark:text-neutral-100">
                    {item.note.title || 'Untitled'}
                  </Text>
                  <Text numberOfLines={4} className="mt-1 text-sm text-gray-600 dark:text-neutral-400">
                    {!item.note.isLocked?stripHtml(item.note.contentHtml):"****"}
                  </Text>
                </View>
                {item.note.isLocked && (
                  <MaterialIcons name="lock" size={20} color="#F59E0B" />
                )}
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
};

export default HomeScreen;
