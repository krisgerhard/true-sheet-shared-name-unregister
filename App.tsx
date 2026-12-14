import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { TrueSheet } from '@lodev09/react-native-true-sheet';

const SHARED = 'shared-sheet';
const APP = 'app-sheet';

// The log lives outside React state: a re-render of a mounted sheet registers it again and hides the bug.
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

function Toggle({ id, label }: { id: string; label: string }) {
  const [mounted, setMounted] = useState(false);
  return (
    <View style={styles.row}>
      <Text>{label}</Text>
      <Switch testID={`mount-${id}`} value={mounted} onValueChange={setMounted} />
      {mounted && <NamedSheet name={SHARED} label={label} />}
    </View>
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

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.title}>Sheets with the same name</Text>
      <Text testID="copy" style={styles.status}>
        App copy #{copy}
      </Text>

      <Text style={styles.heading}>Same order in one root: switch A on, then B, then A off</Text>
      <Toggle id="a" label="Sheet A" />
      <Toggle id="b" label="Sheet B" />
      <Button testID="present-shared" title={`present('${SHARED}')`} onPress={() => present(SHARED)} />

      <Text style={styles.heading}>Android task relaunch (one named sheet per root), then present</Text>
      <Button testID="present-app" title={`present('${APP}')`} onPress={() => present(APP)} />

      <Log />
      <NamedSheet name={APP} label={`App copy #${copy}'s sheet`} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 16, paddingTop: 72, gap: 8, backgroundColor: '#fff' },
  title: { fontSize: 17, fontWeight: '600' },
  heading: { fontSize: 15, fontWeight: '600', marginTop: 12 },
  status: { fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  log: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 12 },
  sheet: { padding: 24, gap: 12 },
  sheetText: { fontSize: 16 },
});
