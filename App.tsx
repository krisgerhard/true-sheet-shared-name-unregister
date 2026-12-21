import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TrueSheet } from '@lodev09/react-native-true-sheet';
import { useFonts } from 'expo-font';
import {
  Inter_100Thin,
  Inter_200ExtraLight,
  Inter_300Light,
  Inter_400Regular,
  Inter_400Regular_Italic,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_700Bold_Italic,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';

const APP = 'app-sheet';
const LOAD_FONTS = true;
const FONTS = {
  Inter_100Thin,
  Inter_200ExtraLight,
  Inter_300Light,
  Inter_400Regular,
  Inter_400Regular_Italic,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_700Bold_Italic,
  Inter_800ExtraBold,
};

// The log lives outside React state, so logging never re-renders a mounted sheet.
let copies = 0;
let state = { result: '-', lines: [] as string[] };
const listeners = new Set<() => void>();

function record(line: string, result?: string) {
  console.log(`[repro] ${line}`);
  state = { result: result ?? state.result, lines: [...state.lines.slice(-11), line] };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function present(name: string) {
  record(`present('${name}')`);
  TrueSheet.present(name).then(
    () => record('present() resolved', `OK: present('${name}') resolved`),
    (error: Error) => record(`present() rejected: ${error.message}`, `BUG: ${error.message}`)
  );
}

function NamedSheet({ name, label }: { name: string; label: string }) {
  const sheet = useRef<TrueSheet>(null);

  useEffect(() => {
    record(`${label} mounted`);
    return () => record(`${label} unmounted`);
  }, [label]);

  return (
    <TrueSheet ref={sheet} name={name} detents={[0.3]} onDidPresent={() => record(`${label} presented`)}>
      <View style={styles.sheet}>
        <Text testID="sheet-label" style={styles.sheetText}>
          {label}
        </Text>
        <Button testID="sheet-close" title="Close" onPress={() => sheet.current?.dismiss()} />
      </View>
    </TrueSheet>
  );
}

function Log() {
  const { result, lines } = useSyncExternalStore(subscribe, () => state);
  return (
    <>
      <Text testID="result" style={styles.status}>
        Result: {result}
      </Text>
      {lines.map((line, index) => (
        <Text key={index} style={styles.log}>
          {line}
        </Text>
      ))}
    </>
  );
}

export default function App() {
  const [copy] = useState(() => ++copies);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    record(`App copy #${copy} started`);
    const timer = setTimeout(() => {
      record(`App copy #${copy} timer fired`);
      setStarted(true);
    }, 0);
    return () => {
      clearTimeout(timer);
      record(`App copy #${copy} unmounted`);
    };
  }, [copy]);

  return started ? <Screen copy={copy} /> : null;
}

function Screen({ copy }: { copy: number }) {
  const [fontsLoaded] = useFonts(LOAD_FONTS ? FONTS : {});

  useEffect(() => {
    if (LOAD_FONTS && fontsLoaded) record(`App copy #${copy} fonts loaded`);
  }, [copy, fontsLoaded]);

  if (LOAD_FONTS && !fontsLoaded) return null;

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.title}>One named sheet per root</Text>
      <Text testID="copy" style={styles.status}>
        App copy #{copy}
      </Text>
      <Button testID="present-app" title={`present('${APP}')`} onPress={() => present(APP)} />
      <Log />
      <NamedSheet name={APP} label={`App copy #${copy}'s sheet`} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 16, paddingTop: 72, gap: 8, backgroundColor: '#fff' },
  title: { fontSize: 17, fontWeight: '600' },
  status: { fontSize: 16 },
  log: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 12 },
  sheet: { padding: 24, gap: 12 },
  sheetText: { fontSize: 16 },
});
