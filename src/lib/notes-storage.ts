import AsyncStorage from '@react-native-async-storage/async-storage';

import { Note } from '@/types/note';

const NOTES_STORAGE_KEY = 'notes';

export const loadNotes = async (): Promise<Note[]> => {
  const raw = await AsyncStorage.getItem(NOTES_STORAGE_KEY);
  if (!raw) return [];
  return JSON.parse(raw) as Note[];
};

const saveNotes = async (notes: Note[]) => {
  await AsyncStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
};

export const loadNoteById = async (id: string): Promise<Note | undefined> => {
  const notes = await loadNotes();
  return notes.find((note) => note.id === id);
};

export const upsertNote = async (note: Note): Promise<void> => {
  const notes = await loadNotes();
  const existingIndex = notes.findIndex((existing) => existing.id === note.id);
  if (existingIndex === -1) {
    notes.push(note);
  } else {
    notes[existingIndex] = note;
  }
  await saveNotes(notes);
};

export const deleteNote = async (id: string): Promise<void> => {
  const notes = await loadNotes();
  await saveNotes(notes.filter((note) => note.id !== id));
};
