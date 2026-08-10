import { MaterialIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, useColorScheme, View } from 'react-native';
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type PasswordDialogProps = {
  visible: boolean;
  title: string;
  message: string;
  submitLabel: string;
  onSubmit: (password: string) => void;
  onCancel: () => void;
};

// Shared by the editor and the home screen so both prompts behave identically.
// Verification stays with the caller, which owns the note and its error handling.
//
// Deliberately not a <Modal>: on Android a Modal is a separate window that does not
// inherit the activity's adjustResize, so the keyboard covers it and neither
// KeyboardAvoidingView nor a ScrollView can see the reduced space. Rendering the
// overlay inside the screen's own tree lets useAnimatedKeyboard drive it, the same
// mechanism the editor toolbar already uses successfully.
export const PasswordDialog = ({
  visible,
  title,
  message,
  submitLabel,
  onSubmit,
  onCancel,
}: PasswordDialogProps) => {
  const isDark = useColorScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const keyboard = useAnimatedKeyboard();
  const [password, setPassword] = useState('');
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  // Never carry a typed password across openings.
  useEffect(() => {
    if (!visible) {
      setPassword('');
      setIsPasswordVisible(false);
    }
  }, [visible]);

  // Shrink the centring area to whatever is left above the keyboard.
  const overlayAnimatedStyle = useAnimatedStyle(() => ({
    paddingBottom: Math.max(keyboard.height.value - insets.bottom, 0),
  }));

  if (!visible) return null;

  return (
    <Animated.View
      className="absolute bottom-0 left-0 right-0 top-0 bg-black/50"
      style={overlayAnimatedStyle}>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          paddingHorizontal: 24,
          paddingVertical: 24,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View className={`w-full rounded-2xl p-6 ${isDark ? 'bg-neutral-800' : 'bg-white'}`}>
          <Text className={`mb-4 text-xl font-bold ${isDark ? 'text-white' : 'text-gray-800'}`}>
            {title}
          </Text>
          <Text className={`mb-4 ${isDark ? 'text-neutral-400' : 'text-gray-600'}`}>{message}</Text>

          <View
            className={`mb-6 flex-row items-center rounded-lg border ${
              isDark ? 'border-neutral-600 bg-neutral-700' : 'border-gray-200 bg-gray-50'
            }`}>
            <TextInput
              placeholder="Enter password"
              placeholderTextColor={isDark ? '#737373' : '#9CA3AF'}
              secureTextEntry={!isPasswordVisible}
              value={password}
              onChangeText={setPassword}
              autoFocus
              onSubmitEditing={() => onSubmit(password)}
              className={`flex-1 px-4 py-3 ${isDark ? 'text-white' : 'text-gray-800'}`}
            />
            <Pressable
              onPress={() => setIsPasswordVisible((shown) => !shown)}
              hitSlop={8}
              className="px-3 py-3">
              <MaterialIcons
                name={isPasswordVisible ? 'visibility' : 'visibility-off'}
                size={20}
                color={isDark ? '#9CA3AF' : '#6B7280'}
              />
            </Pressable>
          </View>

          <View className="flex-row gap-3">
            <Pressable
              onPress={onCancel}
              className="flex-1 items-center justify-center rounded-lg bg-gray-300 px-4 py-3">
              <Text className="font-semibold text-gray-700">Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => onSubmit(password)}
              className="flex-1 items-center justify-center rounded-lg bg-blue-500 px-4 py-3">
              <Text className="font-semibold text-white">{submitLabel}</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </Animated.View>
  );
};
