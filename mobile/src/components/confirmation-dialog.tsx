import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, spacing } from '@/constants/theme';

interface Props {
  busy?: boolean;
  confirmLabel: string;
  error?: string | null;
  message: string;
  onCancel(): void;
  onConfirm(): void;
  title: string;
  visible: boolean;
}

export function ConfirmationDialog({ busy, confirmLabel, error, message, onCancel, onConfirm, title, visible }: Props) {
  return (
    <Modal animationType="fade" onRequestClose={() => { if (!busy) onCancel(); }} transparent visible={visible}>
      <View style={styles.backdrop}>
        <View accessibilityViewIsModal style={styles.dialog}>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          <Text style={styles.body}>{message}</Text>
          {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" disabled={busy} onPress={onCancel} style={styles.button}><Text style={styles.cancel}>취소</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={onConfirm} style={styles.button}>
              {busy ? <ActivityIndicator color={colors.danger} /> : <Text style={styles.confirm}>{confirmLabel}</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,0.72)', flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  dialog: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, width: '100%', maxWidth: 380, paddingTop: spacing.lg },
  title: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 19, paddingHorizontal: spacing.lg },
  body: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 14, lineHeight: 21, paddingHorizontal: spacing.lg, marginVertical: 14 },
  error: { color: colors.danger, fontFamily: 'FCOAllSans-Regular', fontSize: 13, paddingHorizontal: spacing.lg, marginBottom: 14 },
  actions: { flexDirection: 'row', borderTopColor: colors.border, borderTopWidth: 1 },
  button: { flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  cancel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 14 },
  confirm: { color: colors.danger, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
});
